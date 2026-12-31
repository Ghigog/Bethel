import { getSettings, saveSettings } from "@/lib/server/settings";
import { getCourse } from "@/lib/server/vault";
import { fail, guard } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

/* POST /api/courses/<slug>/standing { laid: boolean }
   Pause a course (kept whole, out of the plan) or reopen it. Stored as `laidDown`, its old name. Nothing is deleted. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const course = getCourse((await params).slug);
  if (!course) return fail(tr("Course not found."), 404);
  const b = (await req.json().catch(() => ({}))) as { laid?: boolean };
  return guard(() => {
    const rest = getSettings().laidDown.filter((n) => n !== course.name);
    saveSettings({ laidDown: b.laid ? [...rest, course.name] : rest });
    return { laid: !!b.laid };
  });
}
