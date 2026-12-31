import { markReport, saveReport } from "@/lib/server/reports";
import { fail, guard } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

/** POST { text, page, view, slips } keeps a problem the student reports. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (typeof b?.text !== "string" || !b.text.trim()) return fail(tr("Say what went wrong first."));
  return guard(() => ({ id: saveReport(b, req.headers.get("user-agent") || "") }));
}

/** PATCH { id, done } marks one dealt with, or not. */
export async function PATCH(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { id?: number; done?: boolean };
  return guard(() => {
    markReport(Number(b?.id), b?.done === true);
    return { ok: true };
  });
}
