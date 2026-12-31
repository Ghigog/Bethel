import { NextResponse } from "next/server";
import { setSecret } from "@/lib/server/settings";
import { testKey } from "@/lib/server/claude";
import { fail } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

export async function POST(req: Request) {
  const { key } = (await req.json().catch(() => ({}))) as { key?: string };
  const k = String(key || "").trim();
  if (!/^sk-ant-/.test(k)) return fail(tr("That doesn't look like a Claude API key. It starts with sk-ant-."));
  const t = await testKey(k);
  if (!t.ok) return fail(t.message);
  setSecret("anthropic_api_key", k);
  return NextResponse.json({ ok: true, hint: `${k.slice(0, 10)}…${k.slice(-4)}` });
}

export async function DELETE() {
  setSecret("anthropic_api_key", null);
  return NextResponse.json({ ok: true });
}
