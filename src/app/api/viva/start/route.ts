import { publicState, saveEvidence, startViva, vivaSubject } from "@/lib/server/viva";
import { fail, ndjson } from "@/lib/server/http";
import { boardComplete } from "@/lib/server/board";
import { tr } from "@/lib/i18n";

const MAX_FILE = 20 * 1024 * 1024;

export async function POST(req: Request) {
  const form = await req.formData();
  const lessonId = String(form.get("lesson") || "");
  const evidence = String(form.get("evidence") || "").slice(0, 60000);
  const found = vivaSubject(lessonId);
  if (!found) return fail(tr("Lesson not found."), 404);
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);
  // work done on the lesson's Lab board is evidence in itself
  const onBoard = found.kind !== "capstone" && found.lesson.board;
  // the student may choose to hand the board in as it is: unfinished=1
  const unfinished = !!onBoard && form.get("unfinished") === "1";
  if (onBoard && !unfinished && !boardComplete(found.lesson)) return fail(tr("The board isn't finished yet. The Viva Voce opens when everything on it is done."));
  if (!evidence.trim() && !files.length && !onBoard) return fail(tr("Bring some evidence: your work, notes or a photo of the exercise."));
  if (files.some((f) => f.size > MAX_FILE)) return fail(tr("Each file must be under 20 MB."));
  const saved = saveEvidence(found.course.name, await Promise.all(files.map(async (f) => ({ name: f.name, type: f.type || "application/octet-stream", data: Buffer.from(await f.arrayBuffer()) }))));
  return ndjson(async (send) => {
    // each mark goes to the board as the Examiner writes it, ahead of his opening words
    const row = await startViva(lessonId, evidence, saved, { unfinished, onMark: (index, mark) => send({ type: "mark", index, mark }) });
    return { viva: publicState(row) };
  });
}
