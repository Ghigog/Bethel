import { NextResponse } from "next/server";
import { getJob, unlockKey } from "@/lib/server/jobs";
import { findCourse, restartModule } from "@/lib/server/restart";
import { tr } from "@/lib/i18n";

/* Write one module again from the start, keeping the old one aside. Started from the server itself by
   deploy/restart-module.sh, behind the same sign-in as everything else. Its answers go to a public log: no names. */

async function target(req: Request) {
  const { course, module } = (await req.json().catch(() => ({}))) as { course?: string; module?: number };
  return { slug: findCourse(String(course || "")).slug, n: Number(module) };
}

/** POST { course, module } starts it. */
export async function POST(req: Request) {
  try {
    const { slug, n } = await target(req);
    return NextResponse.json({ started: true, kept: restartModule(slug, n).lessons });
  } catch (e) {
    // an error from the file system or the database could name the folder
    const own = !(e as { code?: string }).code;
    return NextResponse.json({ error: own ? (e as Error).message : tr("the old module could not be moved") }, { status: 409 });
  }
}

/** PUT { course, module } says how the writing is going. */
export async function PUT(req: Request) {
  try {
    const { slug, n } = await target(req);
    const j = getJob(unlockKey(slug, n));
    return NextResponse.json({ status: j?.status ?? "none", step: j?.stage.step ?? 0, steps: j?.stage.steps ?? 0 });
  } catch {
    return NextResponse.json({ status: "none", step: 0, steps: 0 });
  }
}
