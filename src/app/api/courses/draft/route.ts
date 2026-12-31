import { DEPTHS, Depth } from "@/lib/server/generate";
import { createDraft, draftMarks, removeDraft, runDraft } from "@/lib/server/drafts";
import { fail } from "@/lib/server/http";
import { tr } from "@/lib/i18n";

/** Create a course: its book goes on the shelf at once and its syllabus is drafted on the server. With only a `slug`, try a stopped draft again. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { slug?: string; name?: string; request?: string; material?: string; depth?: string };
  if (b.slug) {
    const again = runDraft(String(b.slug));
    return again ? Response.json({ slug: again.slug }) : fail(tr("That course isn't being drafted."), 404);
  }
  const name = String(b.name || "").trim();
  if (!name) return fail(tr("Give the course a name first."));
  // what the student wants to learn, in their own words, and any books or material they want it built on
  const request = String(b.request || "").trim().slice(0, 2000);
  const material = String(b.material || "").trim().slice(0, 4000);
  const depth = (b.depth && Object.hasOwn(DEPTHS, b.depth) ? b.depth : "standard") as Depth;
  try {
    return Response.json({ slug: createDraft({ name, request, material, depth }).slug });
  } catch (e) {
    return fail((e as Error).message, 409);
  }
}

/** How far every draft is. */
export async function GET() {
  return Response.json({ drafts: draftMarks() });
}

/** Take a stopped draft off the shelf. */
export async function DELETE(req: Request) {
  const slug = new URL(req.url).searchParams.get("slug") || "";
  return removeDraft(slug) ? Response.json({ ok: true }) : fail(tr("This course is still being drafted."), 409);
}
