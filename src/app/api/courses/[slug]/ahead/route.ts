import { writeAhead } from "@/lib/server/ahead";
import { fail } from "@/lib/server/http";
import { aheadKey, watchJob } from "@/lib/server/jobs";
import { tr } from "@/lib/i18n";

/** Write the module's next lessons, if any is due (or join the writing already under way). It normally starts by itself
 *  when a lesson is passed; this is for picking it up again after it stopped. */
export async function POST(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const { module } = (await req.json().catch(() => ({}))) as { module?: number };
  const n = Number(module);
  if (!n) return fail(tr("Which module?"));
  writeAhead(slug, n);
  return watchJob(aheadKey(slug, n));
}

/** Follow the lesson being written. */
export async function GET(req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const slug = (await params).slug;
  const n = Number(new URL(req.url).searchParams.get("module"));
  if (!n) return fail(tr("Which module?"));
  return watchJob(aheadKey(slug, n));
}
