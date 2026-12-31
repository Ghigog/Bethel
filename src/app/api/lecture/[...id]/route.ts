import { NextResponse } from "next/server";
import { claudeReady, NoKeyError } from "@/lib/server/claude";
import { fail, guard } from "@/lib/server/http";
import { clearJob, getJob, startJob, watchJob } from "@/lib/server/jobs";
import { prepareLecture, readLecture, voiceFor } from "@/lib/server/lecture";
import { modelName } from "@/lib/server/models";
import { provider } from "@/lib/server/settings";
import { getLesson } from "@/lib/server/vault";
import { tr } from "@/lib/i18n";

/* GET  /api/lecture/<course>/<module>/<n>          { lecture, writing, by, language }: what the teacher says and draws (null if none yet), and who
                                                    gives it in what language
   GET  /api/lecture/<course>/<module>/<n>?follow=1 follow it being planned
   POST /api/lecture/<course>/<module>/<n>          have Claude plan it, in the background (or join the planning under way) */

type Ctx = { params: Promise<{ id: string[] }> };
const find = async ({ params }: Ctx) => {
  const found = getLesson((await params).id.map(decodeURIComponent).join("/"));
  return found && found.lesson.board ? found.lesson : null;
};
const keyOf = (id: string) => `lecture:${id}`;

export async function GET(req: Request, ctx: Ctx) {
  const lesson = await find(ctx);
  if (!lesson) return fail(tr("Lesson not found."), 404);
  if (new URL(req.url).searchParams.get("follow")) return watchJob(keyOf(lesson.id));
  return NextResponse.json({ lecture: readLecture(lesson), writing: getJob(keyOf(lesson.id))?.status === "running", ...voiceFor(lesson) }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(_req: Request, ctx: Ctx) {
  return guard(async () => {
    const lesson = await find(ctx);
    if (!lesson) return fail(tr("Lesson not found."), 404);
    if (!claudeReady()) throw new NoKeyError();
    const key = keyOf(lesson.id);
    // one that is there is never planned again over it
    if (readLecture(lesson)) return fail(tr("This lesson already has its lecture. Reload the page to see it."), 409);
    if (getJob(key)?.status !== "running") {
      clearJob(key);
      startJob(key, async (send) => {
        let chars = 0;
        send({ type: "stage", label: tr("Planning the lecture"), step: 0, steps: 1, model: modelName("lecture", provider()) });
        await prepareLecture(lesson, { onProgress: () => send({ type: "progress", chars: ++chars }), onModel: (model) => send({ type: "model", model }) });
      });
    }
    return watchJob(key);
  });
}
