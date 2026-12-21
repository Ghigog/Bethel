import type { Tag } from "./spec";

/* Making room inside a section that is already on the board. Its controls (buttons, KPI ticks, the map's tools) are
   real buttons laid over the whiteboard, so the section's frame is stretched to hold them, and whatever stands
   beneath moves down with it. Works the same on a new board and on one drawn months ago. */

type Item = { id: string; type: string; x: number; y: number; width: number; height: number; frameId?: string | null; containerId?: string | null; customData?: { bethel?: Tag } };
export type Shift = { dy: number; dh: number };

/** What moves when section `sid` grows by `dy`: at its foot, or (`above`) between its directions and its work. */
export function makeRoom(elements: readonly Item[], sid: string, dy: number, above = false): Map<string, Shift> {
  const out = new Map<string, Shift>();
  const frame = elements.find((e) => e.id === sid && e.type === "frame");
  if (!frame || !dy) return out;
  const byId = new Map(elements.map((e) => [e.id, e]));
  const bottom = (e: Item) => e.y + e.height;
  // sections stand in rows: the next row moves only as far as this row really grew
  const row = elements.filter((e) => e.type === "frame" && Math.abs(e.y - frame.y) < 5);
  const before = Math.max(...row.map(bottom));
  const push = Math.max(...row.map((e) => bottom(e) + (e === frame ? dy : 0))) - before;
  out.set(sid, { dy: 0, dh: dy });
  // words follow the box they are written in
  const home = (e: Item) => (e.containerId && byId.get(e.containerId)) || e;
  for (const e of elements) {
    if (e.id === sid) continue;
    const h = home(e);
    const sec = e.type === "frame" ? e.id : h.frameId;
    if (sec === sid) {
      const directions = h.customData?.bethel?.own && /^(do$|given:)/.test(h.customData.bethel.k || "");
      if (above && !directions) out.set(e.id, { dy, dh: 0 });
      continue;
    }
    const f = sec ? byId.get(sec) : undefined;
    // the student's loose notes keep their place beside the sections they were written next to
    if (push && (f ? f.y > frame.y + 5 : h.y >= before)) out.set(e.id, { dy: push, dh: 0 });
  }
  return out;
}
