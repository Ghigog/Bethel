import { NextResponse } from "next/server";
import { claudeReady } from "@/lib/server/claude";

export const dynamic = "force-dynamic";

/** Is an agent connected? The shell asks this to show or clear the alert on Settings. */
export async function GET() {
  return NextResponse.json({ ready: claudeReady() });
}
