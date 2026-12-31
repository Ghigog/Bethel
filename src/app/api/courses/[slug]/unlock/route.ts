import { startUnlock } from "@/lib/server/ahead";
import { restoreSetAside } from "@/lib/server/generate";
import { getCourse } from "@/lib/server/vault";
import { fail } from "@/lib/server/http";
import { clearJob, getJob, unlockKey, watchJob } from "@/lib/server/jobs";
import { tr } from "@/lib/i18n";

/** Start a module, its outline and first lesson (or join the one already being written). The work runs on the server: leaving the page doesn't stop it. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const course = getCourse(slug);
  if (!course) return fail(tr("Course not found."), 404);
  const { module } = (await req.json().catch(() => ({}))) as { module?: number };
  const n = Number(module) || course.modules.find((m) => !m.lessons.length)?.number;
  if (!n) return fail(tr("Every module already has lessons."));
  const key = unlockKey(slug, n);
  if (getJob(key)?.status !== "running" && restoreSetAside(slug, n)) {
    // an old rewrite was cut off: its lessons are back, so there's nothing to write
    clearJob(key);
    return fail(tr("Your earlier lessons for this module were put back. Reload the page to open them."));
  }
  if (getJob(key)?.status !== "running") startUnlock(slug, n);
  return watchJob(key);
}

/** Follow a module that's being written, from wherever it has got to. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const n = Number(new URL(req.url).searchParams.get("module"));
  if (!n) return fail(tr("Which module?"));
  return watchJob(unlockKey(slug, n));
}

/** Dismiss a finished or failed attempt once it has been seen. */
export async function DELETE(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const n = Number(new URL(req.url).searchParams.get("module"));
  if (n) clearJob(unlockKey(slug, n));
  return Response.json({ ok: true });
}
