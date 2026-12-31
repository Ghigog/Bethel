import { answerViva, getViva, publicState } from "@/lib/server/viva";
import { profile } from "@/lib/server/events";
import { getSettings } from "@/lib/server/settings";
import { fail, ndjson } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const id = (await params).id;
  const open = getViva(id);
  if (!open) return fail(tr("This Viva Voce has expired. Start it again."), 404);
  const { answer } = (await req.json().catch(() => ({}))) as { answer?: string };
  const text = String(answer || "").slice(0, 20000);
  // with every answer in, only the verdict is left to ask for
  if (!text.trim() && open.state.current < open.state.questions.length) return fail(tr("Type an answer first."));
  return ndjson(async (send) => {
    const before = profile(getSettings().studyDays);
    const row = await answerViva(id, text, (graded) => send({ type: "graded", viva: publicState(graded) }));
    const after = profile(getSettings().studyDays);
    const newSeals = [...after.seals].filter((s) => !before.seals.has(s));
    const newRank = after.rank.index > before.rank.index ? after.rank.rank : null;
    return { viva: publicState(row), newSeals, newRank, streak: after.streak.days };
  });
}
