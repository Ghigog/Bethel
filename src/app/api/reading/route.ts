import { markReference } from "@/lib/server/reading";
import { guard } from "@/lib/server/http";

/* POST /api/reading { slug, module, index, state: "read" | "aside" | "open" } */
export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as { slug?: string; module?: number; index?: number; state?: string };
  return guard(() => {
    const state = b.state === "read" ? "read" : b.state === "aside" ? "aside" : "open";
    markReference(String(b.slug || ""), Number(b.module), Number(b.index), state);
    return { ok: true };
  });
}
