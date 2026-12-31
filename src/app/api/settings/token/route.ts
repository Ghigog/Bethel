import { NextResponse } from "next/server";
import { setSecret } from "@/lib/server/settings";
import { forgetCliStatus, testPlanToken } from "@/lib/server/cli";
import { connectProps } from "@/lib/server/connect";
import { fail } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

/** Save a Claude plan token for Claude Code to sign in with, once it has answered a tiny request. */
export async function POST(req: Request) {
  const { token } = (await req.json().catch(() => ({}))) as { token?: string };
  // a token copied from a terminal often brings the line breaks it was wrapped with
  const t = String(token || "").replace(/\s+/g, "");
  if (/^sk-ant-api/.test(t)) return fail(tr("That's an API key, not a plan token. Choose API key above and paste it there."));
  if (!/^sk-ant-oat[\w-]+$/.test(t)) return fail(tr("That doesn't look like a Claude plan token. It starts with sk-ant-oat."));
  const r = await testPlanToken(t);
  if (!r.ok) return fail(r.message);
  setSecret("claude_plan_token", t);
  forgetCliStatus();
  return NextResponse.json({ ...connectProps(true), note: r.note });
}

/** Forget the pasted token: Claude Code goes back to the sign-in it has on the server. */
export async function DELETE() {
  setSecret("claude_plan_token", null);
  forgetCliStatus();
  return NextResponse.json(connectProps(true));
}
