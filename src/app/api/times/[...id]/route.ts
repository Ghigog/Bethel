import { NextResponse } from "next/server";
import { fail } from "@/lib/server/http";
import { addTimes } from "@/lib/server/meter";
import { tr } from "@/lib/i18n";

/* POST /api/times/<lesson or capstone id>   { parts: { "s1": 12.5 }, whole }   seconds of active time, by part */
export async function POST(req: Request, { params }: { params: Promise<{ id: string[] }> }) {
  const body = (await req.json().catch(() => null)) as { parts?: unknown; whole?: unknown } | null;
  if (!body?.parts || typeof body.parts !== "object") return fail(tr("Nothing was counted."));
  const ok = addTimes((await params).id.join("/"), body.parts as Record<string, unknown>, body.whole === true);
  return ok ? NextResponse.json({ ok }) : fail(tr("Lesson not found."), 404);
}
