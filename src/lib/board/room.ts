import { CELL_H, HINT_UP, NOTE_H, SLOT_H } from "./layout";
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
      const directions = h.customData?.bethel?.own && /^(do$|notes$|given:)/.test(h.customData.bethel.k || "");
      if (above && !directions) out.set(e.id, { dy, dh: 0 });
      continue;
    }
    const f = sec ? byId.get(sec) : undefined;
    // the student's loose notes keep their place beside the sections they were written next to
    if (push && (f ? f.y > frame.y + 5 : h.y >= before)) out.set(e.id, { dy: push, dh: 0 });
  }
  return out;
}

/** Space Excalidraw leaves between a box and the words in it, top and bottom together. */
const BOX_PAD = 10;
/** Room under a full box for its hint, which otherwise stands inside at the foot. */
const HINT_BELOW = 22;
export type Fit = { x?: number; y?: number; height?: number; h?: number };

/** A long answer makes its box taller. This makes the section hold the taller box: what is under it moves down, the frame
 *  stretches, the rest of a table's row (or a trial's card) keeps up, and a hint the words have reached moves below the box.
 *  It goes by the box's height and the height last made room for (the tag's `h`), so it does nothing the second time, takes the
 *  room back when a box shrinks, and mends boards saved before it existed. `typing`: the box being typed in, whose own height
 *  is Excalidraw's to set until the student has finished. */
export function fitBoxes(elements: readonly Item[], typing: string | null = null): Map<string, Fit> {
  const out = new Map<string, Fit>();
  const now = new Map(elements.map((e) => [e.id, { ...e }]));
  const put = (e: Item, to: Fit) => {
    const { h, ...place } = to;
    Object.assign(e, place);
    out.set(e.id, { ...out.get(e.id), ...to });
  };
  const words = new Map<string, Item>();
  // places that stand side by side and so share one height: a table's row, the notes of a row of trial cards
  const rows = new Map<string, Item[]>();
  for (const e of now.values()) {
    if (e.type === "text" && e.containerId) words.set(e.containerId, e);
    const t = e.customData?.bethel;
    const m = e.type === "rectangle" && t?.own && e.frameId === t.s && /^(slot|cell|row|note):(\d+)/.exec(t.k || "");
    if (!m) continue;
    const key = `${t.s}:${m[1] === "slot" ? t.k : m[1] === "note" ? `note:${Math.round(e.y)}` : `row:${m[2]}`}`;
    rows.set(key, [...(rows.get(key) || []), e]);
  }
  for (const boxes of rows.values()) {
    const sid = boxes[0].customData!.bethel!.s;
    const frame = now.get(sid);
    if (frame?.type !== "frame") continue;
    const kind = (k = "") => k.split(":")[0];
    const drawn = (t: Tag) => (kind(t.k) === "note" ? NOTE_H : kind(t.k) === "slot" ? SLOT_H[frame.customData?.bethel?.kind as keyof typeof SLOT_H] : CELL_H);
    const had = Math.max(...boxes.map((b) => b.customData!.bethel!.h ?? drawn(b.customData!.bethel!) ?? b.height));
    let need = 0;
    for (const b of boxes) {
      const tall = words.get(b.id)?.height ?? 0;
      if (b.id !== typing && tall + BOX_PAD > b.height + 1) put(b, { height: tall + BOX_PAD });
      const hint = now.get(`${b.id}:hint`);
      const below = !!hint && tall + BOX_PAD > b.height - HINT_UP;
      if (hint) {
        const y = b.y + b.height + (below ? 4 : -HINT_UP);
        if (Math.abs(hint.y - y) > 0.5) put(hint, { y });
      }
      need = Math.max(need, b.height + (below ? HINT_BELOW : 0));
    }
    // cells of one row are one height; a row once made taller stays so
    if (/^(cell|row)$/.test(kind(boxes[0].customData!.bethel!.k))) {
      need = Math.max(need, had);
      for (const b of boxes) {
        if (b.id === typing || Math.abs(b.height - need) < 0.5) continue;
        // a row's name, and the "yes" of a ticked checkbox, stand in the middle and stay there; what was typed starts at the top
        const t = words.get(b.id);
        const middle = t && (b.customData!.bethel!.k!.startsWith("row:") || (t.y - b.y > BOX_PAD && Math.abs(t.y + t.height / 2 - b.y - b.height / 2) < 1.5));
        put(b, { height: need });
        if (middle) put(t, { y: b.y + (need - t.height) / 2 });
      }
    }
    const dy = need - had;
    if (Math.abs(dy) < 0.5) continue;
    const top = Math.min(...boxes.map((b) => b.y));
    const inRow = new Set(boxes.flatMap((b) => [b.id, `${b.id}:hint`, words.get(b.id)?.id || ""]));
    for (const b of boxes) {
      put(b, { h: need });
      const card = now.get(`${sid}:card:${b.customData!.bethel!.k!.split(":")[1]}`);
      if (kind(b.customData!.bethel!.k) === "note" && card) put(card, { height: card.height + dy });
    }
    for (const [id, s] of makeRoom([...now.values()], sid, dy)) {
      const e = now.get(id)!;
      put(e, s.dh ? { height: e.height + s.dh } : { y: e.y + s.dy });
    }
    for (const e of now.values()) {
      const home = (e.containerId && now.get(e.containerId)) || e;
      if (home.frameId === sid && e.type !== "frame" && !inRow.has(e.id) && !inRow.has(home.id) && home.y >= top + had - 1) put(e, { y: e.y + dy });
    }
  }
  return out;
}

/** The notes pinned in a section are real boxes laid over the board, so they can come out taller than the room kept for
 *  them. This makes the room (and the section) as tall as the notes really are: what lies beneath moves down, so a note
 *  never covers the Dossier box or the work under it. `height`: how tall the notes really stand. Does nothing when they fit. */
export function fitNotes(elements: readonly Item[], sid: string, height: number): Map<string, Fit> {
  const out = new Map<string, Fit>();
  const room = elements.find((e) => e.id === `${sid}:notes`);
  if (!room || height <= 0) return out;
  const byId = new Map(elements.map((e) => [e.id, e]));
  const home = (e: Item) => (e.containerId && byId.get(e.containerId)) || e;
  const tagOf = (e: Item) => home(e).customData?.bethel;
  const frame = byId.get(sid);
  const key = (e: Item) => tagOf(e)?.k || "";
  // a Dossier box that ends where the notes begin stands beside them, and stays
  const beside = (e: Item) => /^given:/.test(key(e)) && home(e).x + home(e).width <= room.x + 1;
  const inside = (e: Item) => e.type !== "frame" && e.id !== room.id && home(e).frameId === sid;
  const fixed = (e: Item) => !!tagOf(e)?.own && /^(do|notes)$/.test(key(e));
  // what is fixed to the ground of a map or a figure goes wherever its area goes
  const ground = (e: Item) => /^(pin:|piece:)/.test(key(e)) || (tagOf(e) as { layer?: number } | undefined)?.layer !== undefined;
  // only what Bethel laid out counts as "the work underneath": the student's own marks and cards never set the room
  const furniture = (e: Item) => inside(e) && !!tagOf(e)?.own && !fixed(e) && !beside(e) && !ground(e) && (/^given:/.test(key(e)) ? home(e).y + home(e).height > room.y : home(e).y + 1 >= room.y);
  const head = (frame?.customData?.bethel as { state?: { head?: number } } | undefined)?.state?.head;
  // the map's tools stand in a strip above the work, which is also kept clear of the notes
  const strip = (e: Item) => (/^given:/.test(key(e)) || head === undefined ? 0 : head + 12);
  // a mark goes with the work it lies on by its middle, not its start: a stroke or a card may begin a little above it
  const mid = (e: Item) => {
    const pts = (e as Item & { points?: number[][] }).points;
    return pts?.length ? e.y + (Math.min(...pts.map((p) => p[1])) + Math.max(...pts.map((p) => p[1]))) / 2 : e.y + e.height / 2;
  };
  const marks = elements.filter(furniture);
  const bottom = room.y + room.height;
  const first = marks.length ? Math.min(...marks.map((e) => home(e).y)) : bottom; // with none, whatever lies under the room
  const dy = marks.length ? Math.max(...marks.map((e) => room.y + height + 12 + strip(e) - home(e).y)) : Math.max(0, height - room.height);
  const grew = height > room.height + 0.5;
  if (dy <= 0.5 && !grew) return out;
  if (grew) out.set(room.id, { height });
  if (dy > 0.5) {
    // the section stretches and the rows below move down; inside it, what stands at or below the first piece of furniture moves
    for (const [id, sh] of makeRoom(elements, sid, dy, false)) {
      const e = byId.get(id)!;
      out.set(id, sh.dh ? { height: e.height + sh.dh } : { y: e.y + sh.dy });
    }
    for (const e of elements) if (inside(e) && !fixed(e) && !beside(e) && !out.has(e.id) && (ground(e) || mid(home(e)) >= first - 1)) out.set(e.id, { y: e.y + dy });
  }
  return out;
}
