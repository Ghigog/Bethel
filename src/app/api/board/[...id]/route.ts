import { NextResponse } from "next/server";
import path from "node:path";
import { getLesson } from "@/lib/server/vault";
import { boardPath, emptyBoard, readBoard, readMarks, writeBoard, writePicture } from "@/lib/server/board";
import { openingSpec } from "@/lib/server/dossier";
import { fail } from "@/lib/server/http";
import { getJob } from "@/lib/server/jobs";
import { readLecture } from "@/lib/server/lecture";
import { tr } from "@/lib/i18n";

/* GET /api/board/<course>/<module>/<n>             { spec, scene, marks, lecture, lecturing }: the Lab's sections, the saved board, the Examiner's marks on it and the teacher's lecture (each null if none yet)
   GET /api/board/<course>/<module>/<n>?marks=1     { marks }: the Examiner's marks alone
   GET /api/board/<course>/<module>/<n>?download=1  the same, as a .excalidraw file to keep
   PUT /api/board/<course>/<module>/<n>             save the whole scene
   PUT /api/board/<course>/<module>/<n>?picture=1   keep a PNG of the board, for the Examiner (&section=s3: of one section) */

async function find(params: Promise<{ id: string[] }>) {
  const found = getLesson((await params).id.map(decodeURIComponent).join("/"));
  return found && found.lesson.board ? found.lesson : null;
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string[] }> }) {
  const lesson = await find(params);
  if (!lesson) return fail(tr("This lesson has no board."), 404);
  const headers: Record<string, string> = { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" };
  if (new URL(req.url).searchParams.get("download")) headers["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(path.basename(boardPath(lesson)))}`;
  // the Examiner's marks alone, as they stand now (after an examination is abandoned, the ones before it are back)
  if (new URL(req.url).searchParams.get("marks")) return new Response(JSON.stringify({ marks: readMarks(lesson) }), { headers });
  const scene = readBoard(lesson);
  if (headers["Content-Disposition"]) return new Response(scene ?? emptyBoard(), { headers });
  // the plan as it opens today: with what the Dossier and the Examiner's record now hold
  const job = getJob(`lecture:${lesson.id}`);
  return new Response(`{"spec":${JSON.stringify(openingSpec(lesson.id))},"scene":${scene ?? "null"},"marks":${JSON.stringify(readMarks(lesson))},"lecture":${JSON.stringify(readLecture(lesson))},"lecturing":${job?.status === "running"},"lectureFailed":${JSON.stringify(job?.error ?? null)}}`, { headers });
}

export async function PUT(req: Request, { params }: { params: Promise<{ id: string[] }> }) {
  const lesson = await find(params);
  if (!lesson) return fail(tr("This lesson has no board."), 404);
  try {
    const q = new URL(req.url).searchParams;
    if (q.get("picture")) writePicture(lesson, Buffer.from(await req.arrayBuffer()), q.get("section") || "");
    else writeBoard(lesson, await req.text());
  } catch (e) {
    return fail((e as Error).message);
  }
  return NextResponse.json({ ok: true });
}
