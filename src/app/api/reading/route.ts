import { markQuotedBook, markReference } from "@/lib/server/reading";
import { guard } from "@/lib/server/http";

/* POST /api/reading { slug, module, index, state: "read" | "aside" | "open" }: one of the module's References.
   With `book` (its key) instead of `index`: a book on the list because a lesson quotes it. */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { slug?: string; module?: number; index?: number; book?: string; state?: string };
  return guard(() => {
    const state = b.state === "read" ? "read" : b.state === "aside" ? "aside" : "open";
    if (b.book) markQuotedBook(String(b.slug || ""), Number(b.module), String(b.book), state);
    else markReference(String(b.slug || ""), Number(b.module), Number(b.index), state);
    return { ok: true };
  });
}
