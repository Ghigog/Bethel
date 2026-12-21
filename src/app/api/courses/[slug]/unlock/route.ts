import { writeAhead } from "@/lib/server/ahead";
import { restoreSetAside, unlockModule } from "@/lib/server/generate";
import { getCourse } from "@/lib/server/vault";
import { fail } from "@/lib/server/http";
import { clearJob, getJob, startJob, unlockKey, watchJob } from "@/lib/server/jobs";

/** Start a module, its outline and first lesson (or join the one already being written). The work runs on the server: leaving the page doesn't stop it. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const course = getCourse(slug);
  if (!course) return fail("Course not found.", 404);
  const { module } = (await req.json().catch(() => ({}))) as { module?: number };
  const n = Number(module) || course.modules.find((m) => !m.lessons.length)?.number;
  if (!n) return fail("Every module already has lessons.");
  const key = unlockKey(slug, n);
  if (getJob(key)?.status !== "running" && restoreSetAside(slug, n)) {
    // an old rewrite was cut off: its lessons are back, so there's nothing to write
    clearJob(key);
    return fail("Your earlier lessons for this module were put back. Reload the page to open them.");
  }
  if (getJob(key)?.status !== "running") {
    clearJob(key);
    startJob(key, async (send) => {
      await unlockModule(slug, n, (e) => send(e));
      writeAhead(slug, n);
      const mod = getCourse(slug)!.modules.find((m) => m.number === n)!;
      return { module: n, lessons: mod.lessons.map((l) => ({ id: l.id, title: l.title, hours: l.hours })) };
    });
  }
  return watchJob(key);
}

/** Follow a module that's being written, from wherever it has got to. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const n = Number(new URL(req.url).searchParams.get("module"));
  if (!n) return fail("Which module?");
  return watchJob(unlockKey(slug, n));
}

/** Dismiss a finished or failed attempt once it has been seen. */
export async function DELETE(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const n = Number(new URL(req.url).searchParams.get("module"));
  if (n) clearJob(unlockKey(slug, n));
  return Response.json({ ok: true });
}
