import { NextResponse } from "next/server";
import { checkPassword, COOKIE, makeToken } from "@/lib/auth";
import { tr } from "@/lib/i18n";

export async function POST(req: Request) {
  const { password } = (await req.json().catch(() => ({}))) as { password?: string };
  if (!(await checkPassword(String(password || "")))) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: tr("That isn't the password.") }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true });
  res.cookies.set(COOKIE, await makeToken(), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 60 * 60 * 24 * 180 });
  return res;
}
