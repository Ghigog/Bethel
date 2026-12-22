import { CELL_H, HINT_UP, NOTE_H, SLOT_H } from "./layout";
import type { BoardSpec, Tag } from "./spec";

/* The places the student writes in (a table's cells, the dashed boxes) are separate boxes on the drawing. They are fixed now,
   but on boards from before that they could be dragged, copied or deleted, and an answer standing where its box is not was
   read as missing. Here is where each box belongs, and what puts it back with the student's words in it. */

type Item = { id: string; type: string; x: number; y: number; width: number; height: number; text?: string; originalText?: string; locked?: boolean; isDeleted?: boolean; frameId?: string | null; containerId?: string | null; boundElements?: readonly { id: string; type: string }[] | null; customData?: { bethel?: Tag } };
export type Place = { x: number; y: number; width: number; height: number };

const PLACE = /^(slot|cell|note|photo):\d+(:\d+)?$/;
const tagOf = (e?: Item) => e?.customData?.bethel;
/** Is this one of Bethel's boxes to write or put a photograph in, or a copy of one? */
export const isPlace = (e?: Item): boolean => e?.type === "rectangle" && tagOf(e)?.own === true && PLACE.test(tagOf(e)?.k || "");
/** A copy the student pasted: it says it is a cell, but it is not the one the board was drawn with. */
export const isCopy = (e?: Item): boolean => isPlace(e) && e!.id !== `${tagOf(e)!.s}:${tagOf(e)!.k}`;
/** Does the middle of `a` lie in `b`? */
export const within = (a: Place, b: Place) => a.x + a.width / 2 >= b.x && a.x + a.width / 2 <= b.x + b.width && a.y + a.height / 2 >= b.y && a.y + a.height / 2 <= b.y + b.height;

/** Where every box belongs, by id, told from the furniture beside it that never could be moved: a table's headings, a box's hint. */
export function homes(spec: BoardSpec, elements: readonly Item[]): Map<string, Place> {
  const byId = new Map(elements.filter((e) => !e.isDeleted).map((e) => [e.id, e]));
  const out = new Map<string, Place>();
  for (const s of spec.sections) {
    const frame = byId.get(s.id);
    if (!frame) continue;
    const el = (k: string) => byId.get(`${s.id}:${k}`);
    const w = frame.width - 32;
    if (s.kind === "table") {
      const heads = s.columns.map((_, j) => el(`head:${j}`));
      if (!heads[0]) continue;
      let y = heads[0].y + heads[0].height;
      s.rows.forEach((_, i) => {
        const name = el(`row:${i}`);
        if (name) y = name.y;
        const height = name?.height ?? Math.max(CELL_H, ...s.columns.map((_, j) => el(`cell:${i}:${j}`)?.height ?? 0));
        heads.forEach((h, j) => h && out.set(`${s.id}:cell:${i}:${j}`, { x: h.x, y, width: h.width, height }));
        y += height;
      });
      continue;
    }
    // a box is found from its hint, which stands at its foot; a photograph's stands at the top
    const byHint = (k: string, width: number, height: number, up: number) => {
      const box = el(k);
      const hint = el(`${k}:hint`);
      // (a box already fitted to its words has been fixed since, and its hint may stand under it)
      if (box && tagOf(box)?.h !== undefined) out.set(box.id, box);
      else if (hint) out.set(`${s.id}:${k}`, { x: hint.x - 8, y: hint.y - up, width, height: Math.max(height, box?.height ?? 0) });
    };
    const slot = SLOT_H[s.kind];
    if (s.kind === "checklist") {
      // nothing says to the pixel where this one stands, so it is only put back from somewhere quite else
      const tip = el("tip");
      const box = el("slot:0");
      const near = !!box && !!tip && Math.abs(box.x - tip.x) < 2 && Math.abs(box.y - tip.y - tip.height) < 40;
      if (near) out.set(box!.id, box!);
      else if (tip) out.set(`${s.id}:slot:0`, { x: tip.x, y: tip.y + tip.height + 8, width: w, height: Math.max(slot!, box?.height ?? 0) });
    } else if (slot) (s.kind === "slots" || s.kind === "excerpt" ? s.items : [""]).forEach((_, i) => byHint(`slot:${i}`, w, slot, slot - HINT_UP));
    if (s.kind === "photos") s.items.forEach((_, j) => byHint(`photo:0:${j}`, s.items.length > 1 ? (w - 10) / 2 : w, 180, 6));
    if (s.kind === "trials")
      s.items.forEach((_, i) => {
        const card = el(`card:${i}`);
        if (!card) return;
        const n = s.photos.length;
        byHint(`note:${i}`, card.width - 20, NOTE_H, NOTE_H - HINT_UP);
        s.photos.forEach((_, j) => byHint(`photo:${i}:${j}`, (card.width - 20 - 8 * (n - 1)) / n, 108, 6));
      });
  }
  return out;
}

export type Patch = Partial<Place> & { containerId?: string | null; boundElements?: { id: string; type: string }[]; middle?: boolean };
export type Mending = {
  /** elements to change; null takes one away (only ever an empty or emptied copy of a box) */
  change: Map<string, Patch | null>;
  /** boxes that are gone, to be drawn again */
  add: { id: string; place: Place; boundElements: { id: string; type: string }[] }[];
};

/** Everything that puts the boxes back. The student's words are never changed or dropped: they stay where they are seen, and
 *  belong to the box they are seen in. Does nothing to a board that is whole. */
export function mend(spec: BoardSpec, elements: readonly Item[]): Mending {
  const live = elements.filter((e) => !e.isDeleted);
  const byId = new Map(live.map((e) => [e.id, e]));
  const home = homes(spec, live);
  const change: Mending["change"] = new Map();
  const add: Mending["add"] = [];
  const off = (a: Place, b: Place) => Math.abs(a.x - b.x) > 0.5 || Math.abs(a.y - b.y) > 0.5 || Math.abs(a.width - b.width) > 0.5 || a.height < b.height - 0.5;
  const kindOf = new Map(spec.sections.map((s) => [s.id, s.kind]));
  // loose words are taken in only where a short answer is asked for; a passage's annotations are left alone
  const takesLoose = (id: string) => ["table", "slots", "trials"].includes(kindOf.get(id.split(":")[0])!) && !/:photo:/.test(id);
  const places = [...home];
  const over = (e: Item) => places.find(([, p]) => within(e, p))?.[0];
  const fits = (t: Item, p: Place) => t.width <= p.width - 6 && t.height <= p.height - 6;

  // whose words are whose: first those in a box that stands where it should, then those in one that does not, then the rest
  const claims = new Map<string, { t: Item; rank: number }[]>();
  const claim = (id: string, t: Item, rank: number) => claims.set(id, [...(claims.get(id) || []), { t, rank }]);
  for (const t of live) {
    if (t.type !== "text" || tagOf(t)?.own || !(t.originalText ?? t.text ?? "").trim()) continue;
    const box = t.containerId ? byId.get(t.containerId) : undefined;
    if (box && !isPlace(box)) continue;
    const own = box && !isCopy(box) ? home.get(box.id) : undefined;
    if (box && !isCopy(box) && (!own || !off(box, own))) {
      claim(box.id, t, 0);
      continue;
    }
    const at = over(t);
    if (own) claim(at && at !== box!.id && takesLoose(at) && fits(t, home.get(at)!) ? at : box!.id, t, at === box!.id ? 1 : 2);
    else if (at && takesLoose(at) && fits(t, home.get(at)!)) claim(at, t, 3);
  }

  for (const [id, p] of home) {
    const box = byId.get(id);
    const moved = !!box && off(box, p);
    const mine = (claims.get(id) || []).sort((a, b) => a.rank - b.rank);
    const t = mine[0]?.t;
    const taken = !!t && t.containerId !== id;
    // words that were in this box but are seen in another go to that one
    const lost = !!box && live.some((e) => e.type === "text" && e.containerId === id && e !== t && !mine.some((m) => m.t === e) && !!(e.originalText ?? e.text ?? "").trim());
    if (t) {
      if (taken) change.set(t.id, { containerId: id, middle: true, x: p.x + (p.width - t.width) / 2, y: p.y + (p.height - t.height) / 2 });
      else if (moved) change.set(t.id, { x: t.x + p.x - box!.x, y: t.y + p.y - box!.y });
    }
    // a second answer in the same place is let go of by its box, and lies loose where it is seen
    for (const m of mine.slice(1)) if (m.t.containerId === id || (m.t.containerId && !byId.has(m.t.containerId))) change.set(m.t.id, { containerId: null });
    const bound = [...(box?.boundElements || []).filter((b) => b.type !== "text"), ...(t ? [{ id: t.id, type: "text" }] : [])];
    if (!box) add.push({ id, place: p, boundElements: bound });
    else if (moved || taken || lost) change.set(id, { ...(moved ? { ...p, height: Math.max(p.height, box.height) } : {}), boundElements: bound });
  }
  // a copy lying over a place, once empty, would only be in the way of it
  for (const c of live) {
    if (!isCopy(c) || !over(c)) continue;
    const words = live.filter((e) => e.type === "text" && e.containerId === c.id && !!(e.originalText ?? e.text ?? "").trim());
    if (words.every((t) => change.get(t.id)?.containerId)) change.set(c.id, null);
  }
  return { change, add };
}
