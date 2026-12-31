import { NextResponse } from "next/server";
import { record, hasEvent } from "@/lib/server/events";
import { getLesson } from "@/lib/server/vault";
import { fail } from "@/lib/server/http";
import { addReflection } from "@/lib/server/reflections";
import { tr } from "@/lib/i18n";

/* POST /api/lessons/<course>/<module>/<n>          { step: "read" | "exercise" }  marks progress
   POST /api/lessons/<course>/<module>/<n>          { step: "reflect", after, text } keeps a closing reflection */

export async function POST(req: Request, { params }: { params: Promise<{ id: string[] }> }) {
  const found = getLesson((await params).id.join("/"));
  if (!found) return fail(tr("Lesson not found."), 404);
  const body = (await req.json().catch(() => ({}))) as { step?: string; after?: string; text?: string };

  if (body.step === "reflect") {
    // kept in the vault beside the lesson; it is not a study event and earns nothing
    try {
      return NextResponse.json({ reflection: addReflection(found.lesson, body.after === "exercise" ? "exercise" : "read", String(body.text || "")) });
    } catch (e) {
      return fail((e as Error).message);
    }
  }
  const step = body.step === "exercise" ? "exercise" : body.step === "read" ? "read" : null;
  if (!step) return fail(tr("Unknown step."));
  const { lesson, course } = found;
  // the exercise can be repeated after a Re-examine; reading is credited once
  if (step === "read" && hasEvent("read", lesson.id)) return NextResponse.json({ already: true });
  record(step, { course: course.name, lesson: lesson.id });
  return NextResponse.json({ ok: true });
}
