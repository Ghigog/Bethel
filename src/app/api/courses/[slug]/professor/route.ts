import { claudeReady, NoKeyError } from "@/lib/server/claude";
import { fail, guard } from "@/lib/server/http";
import { clearJob, getJob, professorKey, watchJob } from "@/lib/server/jobs";
import { mayReplace, professorOf, startProfessor } from "@/lib/server/professor";
import { getCourse } from "@/lib/server/vault";
import { tr } from "@/lib/i18n";

/* POST /api/courses/<slug>/professor             appoint the course's professor (or join the appointing under way)
   POST /api/courses/<slug>/professor?another=1   appoint someone else, as long as the first has not lectured yet */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  return guard(async () => {
    const course = getCourse((await params).slug);
    if (!course) return fail(tr("Course not found."), 404);
    const key = professorKey(course.slug);
    if (getJob(key)?.status === "running") return watchJob(key);
    const another = !!new URL(req.url).searchParams.get("another");
    if (another && !mayReplace(course)) return fail(tr("Your professor has already begun to teach this course."), 409);
    if (!another && professorOf(course)) return Response.json({ type: "done" });
    if (!claudeReady()) throw new NoKeyError();
    clearJob(key);
    startProfessor(course.slug, another);
    return watchJob(key);
  });
}
