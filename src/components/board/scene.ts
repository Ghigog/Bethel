"use client";
/* Changes Bethel makes to the whiteboard on the student's behalf: ticking a list, writing a stopwatch time
   into a table, placing a photograph, moving the marks on a map when the map moves. Everything is written
   into ordinary Excalidraw elements, so the board file stays whole and opens anywhere. */
import { CaptureUpdateAction, convertToExcalidrawElements, newElementWith } from "@excalidraw/excalidraw";
import { flushSync } from "react-dom";
import type { ExcalidrawImperativeAPI } from "@excalidraw/excalidraw/types";
import type { Section, SectionState, Tag } from "@/lib/board/spec";
import { between, project, type Box, type View } from "@/lib/board/geo";
import { FONT_HAND, FONT_PLAIN, LOCK_HINT, type Measure, PAGE_HINT, PAGE_INK, PAGE_MIN, PAGE_PAD, PAGE_PAPER, PAGE_SIZE, TIP } from "@/lib/board/layout";
import { within } from "@/lib/board/mend";
import { arrange } from "@/lib/board/photos";
import { fitBoxes, fitNotes, makeRoom } from "@/lib/board/room";
import { everyWay, tr } from "@/lib/i18n";

export type Api = ExcalidrawImperativeAPI;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type El = any; // Excalidraw's element union is wide; Bethel only touches a few well-known fields
type Skeletons = Parameters<typeof convertToExcalidrawElements>[0];

export const tagOf = (e: El): (Tag & { name?: string }) | undefined => e?.customData?.bethel;
export const live = (api: Api): El[] => api.getSceneElements() as El[];
const all = (api: Api): El[] => api.getSceneElementsIncludingDeleted() as El[];
export const byId = (api: Api, id: string): El | undefined => live(api).find((e) => e.id === id);
export const make = (sk: Record<string, unknown>[]): El[] => convertToExcalidrawElements(sk as unknown as Skeletons, { regenerateIds: false }) as El[];

/** Replace, add or remove elements in one step. `change` returns a new element, null to delete, or undefined to leave alone. */
export function edit(api: Api, change: (e: El) => El | null | undefined, add: El[] = [], undoable = true) {
  let touched = add.length > 0;
  const next = all(api).map((e) => {
    if (e.isDeleted) return e;
    const r = change(e);
    if (r === undefined) return e;
    touched = true;
    return r === null ? newElementWith(e, { isDeleted: true }) : r;
  });
  if (!touched) return;
  api.updateScene({ elements: [...next, ...add], captureUpdate: undoable ? CaptureUpdateAction.IMMEDIATELY : CaptureUpdateAction.NEVER });
}

export function getState(api: Api, sid: string): SectionState {
  return tagOf(byId(api, sid))?.state || {};
}

export function setState(api: Api, sid: string, patch: Partial<SectionState>, undoable = true) {
  edit(api, (e) => (e.id === sid && e.type === "frame" ? newElementWith(e, { customData: { ...e.customData, bethel: { ...tagOf(e), state: { ...tagOf(e)?.state, ...patch } } } }) : undefined), [], undoable);
}

/* ---------- text ---------- */

const FAMILY: Record<number, string> = { [FONT_HAND]: "Excalifont, Xiaolai, Segoe UI Emoji", [FONT_PLAIN]: "Nunito, Segoe UI Emoji" };
let ctx: CanvasRenderingContext2D | null = null;
function widthOf(text: string, size: number, family: number): number {
  ctx ||= document.createElement("canvas").getContext("2d");
  ctx!.font = `${size}px ${FAMILY[family] || "sans-serif"}`;
  return ctx!.measureText(text).width;
}

export function wrap(text: string, size: number, family: number, width: number): string {
  const out: string[] = [];
  for (const para of text.split("\n")) {
    let line = "";
    for (const word of para.split(/(\s+)/)) {
      if (line && widthOf(line + word, size, family) > width && word.trim()) {
        out.push(line.trimEnd());
        line = word;
      } else line += word;
    }
    out.push(line.trimEnd());
  }
  return out.join("\n");
}

export const measure: Measure = (text, size, width) => Math.ceil(wrap(text, size, FONT_PLAIN, width).split("\n").length * size * 1.25);

/** The same text element saying something else, wrapped to a width if one is given. */
export function retext(e: El, text: string, width?: number): El {
  const shown = width ? wrap(text, e.fontSize, e.fontFamily, width) : text;
  const lines = shown.split("\n");
  return newElementWith(e, { text: shown, originalText: text, autoResize: !width, width: width ?? Math.max(...lines.map((l) => widthOf(l, e.fontSize, e.fontFamily))), height: Math.ceil(lines.length * e.fontSize * (e.lineHeight || 1.25)) });
}

export function setText(api: Api, id: string, text: string, width?: number, undoable = true) {
  edit(api, (e) => (e.id === id && e.type === "text" ? retext(e, text, width) : undefined), [], undoable);
}

/** Write into one of the dashed boxes (a table cell, a slot), as if the student had typed it there. */
export function setBoxText(api: Api, boxId: string, text: string) {
  const box = byId(api, boxId);
  if (!box) return;
  const bound = live(api).find((e) => e.type === "text" && e.containerId === boxId);
  if (bound) return edit(api, (e) => (e.id === bound.id ? (text ? newElementWith(retext(e, text, box.width - 10), { x: box.x + 5, y: box.y + 5 }) : null) : e.id === boxId && !text ? newElementWith(e, { boundElements: [] }) : undefined));
  if (!text) return;
  const id = `${boxId}:t${Date.now().toString(36)}`;
  const [t] = make([{ type: "text", id, x: box.x + 5, y: box.y + 5, text, fontSize: 16, fontFamily: FONT_HAND }]);
  const placed = newElementWith(retext(t, text, box.width - 10), { containerId: boxId, frameId: box.frameId, textAlign: "left", verticalAlign: "top" });
  edit(api, (e) => (e.id === boxId ? newElementWith(e, { boundElements: [...(e.boundElements || []), { type: "text", id }] }) : undefined), [placed]);
}

/** What is typed in one of the dashed boxes. */
export const boxText = (api: Api, boxId: string): string => {
  const t = live(api).find((e) => e.type === "text" && e.containerId === boxId);
  return t ? (t.originalText ?? t.text ?? "") : "";
};

/** Tick or untick a yes/no box: "yes" (or "sí") is written in the middle of it, so the saved board, its picture and the Examiner all have it. */
export function setCheck(api: Api, boxId: string, on: boolean) {
  const box = byId(api, boxId);
  if (!box) return;
  const old = new Set(live(api).filter((e) => e.type === "text" && e.containerId === boxId).map((e) => e.id));
  const kept = (box.boundElements || []).filter((b: { id: string }) => !old.has(b.id));
  const id = `${boxId}:t${Date.now().toString(36)}`;
  const add: El[] = [];
  if (on) {
    const [t] = make([{ type: "text", id, x: box.x, y: box.y, text: tr("yes"), fontSize: 16, fontFamily: FONT_HAND }]);
    const word = retext(t, tr("yes"));
    add.push(newElementWith(word, { x: box.x + (box.width - word.width) / 2, y: box.y + (box.height - word.height) / 2, containerId: boxId, frameId: box.frameId, textAlign: "center", verticalAlign: "middle" }));
  }
  edit(api, (e) => (old.has(e.id) ? null : e.id === boxId ? newElementWith(e, { boundElements: on ? [...kept, { type: "text", id }] : kept }) : undefined), add);
}

/** A section grew (a page of writing got longer): stretch it, and push what stands beneath it down. */
export function growSection(api: Api, sid: string, dy: number, above = false, state: Partial<SectionState> = {}, undoable = true) {
  const shifts = makeRoom(live(api), sid, dy, above);
  if (!shifts.size) return;
  edit(api, (e) => {
    const t = shifts.get(e.id);
    if (!t) return undefined;
    const next = newElementWith(e, { y: e.y + t.dy, height: e.height + t.dh });
    return e.id === sid ? newElementWith(next, { customData: { ...e.customData, bethel: { ...tagOf(e), state: { ...tagOf(e)?.state, ...state } } } }) : next;
  }, [], undoable);
}

/** Keep room for a section's controls, `height` tall: above its work or at its foot. It only ever grows, so the board never twitches. */
export function giveRoom(api: Api, sid: string, where: "head" | "foot", height: number) {
  const had = getState(api, sid)[where];
  if (!byId(api, sid) || height <= (had ?? 0) + 1) return;
  growSection(api, sid, had === undefined ? height + CONTROL_GAP : height - had, where === "head", { [where]: height }, false);
}
export const CONTROL_GAP = 12;

/** Boards laid out when the controls stood beside the board still speak of the "Lab guide": say it as it is now. */
export function rewordFurniture(api: Api) {
  const now = (e: El): string | null => {
    const k = tagOf(e)?.own && e.type === "text" ? tagOf(e)?.k : "";
    if (!k || !/Lab guide/.test(e.originalText ?? e.text)) return null;
    return k === "tip" ? tr(TIP) : k === "slot:0:hint" ? tr(LOCK_HINT) : k === "text" ? tr(PAGE_HINT) : null;
  };
  edit(api, (e) => {
    const t = now(e);
    return t ? retext(e, t, e.autoResize === false ? e.width : undefined) : undefined;
  }, [], false);
}

/** How tall a page is that holds this much writing. */
export const pageHeight = (writing: number) => Math.max(PAGE_MIN, writing + 2 * PAGE_PAD);

/** Pages of writing put on the board when a page was narrower than its section: widened to fill it, the same words wrapped afresh.
 *  A page the student has drawn or written over is left as it is, since the words would move out from under the marks. */
export function refitPages(api: Api) {
  for (const { id, sid } of live(api).filter((e) => tagOf(e)?.own && tagOf(e)?.k === "page").map((e) => ({ id: e.id, sid: tagOf(e)!.s }))) {
    // read afresh each time: a page refitted above this one has moved it
    const page = byId(api, id);
    const frame = byId(api, sid);
    const t = byId(api, `${sid}:text`);
    if (!page || !frame || !t) continue;
    const width = frame.x + frame.width - (page.x - frame.x) - page.x;
    if (width <= page.width + 1) continue;
    const over = (e: El) => !tagOf(e)?.own && e.type !== "frame" && e.x < page.x + width && e.x + e.width > page.x && e.y < page.y + page.height && e.y + e.height > page.y;
    if (live(api).some(over)) continue;
    const said = t.originalText ?? t.text;
    const written = !everyWay(PAGE_HINT).includes(said);
    const words = newElementWith(retext(written ? newElementWith(t, { fontSize: PAGE_SIZE, strokeColor: PAGE_INK }) : t, said, width - 2 * PAGE_PAD), { x: page.x + PAGE_PAD, y: page.y + PAGE_PAD });
    const height = pageHeight(words.height);
    edit(api, (e) => (e.id === t.id ? words : e.id === page.id ? newElementWith(e, { width, height, ...PAGE_PAPER }) : undefined), [], false);
    growSection(api, sid, height - page.height, false, {}, false);
  }
}

/* ---------- photographs ---------- */

/** Shrink a photograph so the board file stays a sensible size. Returns a JPEG data URL and its dimensions. */
export async function shrink(file: Blob, max = 1400): Promise<{ dataURL: string; width: number; height: number }> {
  const bmp = await createImageBitmap(file);
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * k);
  c.height = Math.round(bmp.height * k);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  return { dataURL: c.toDataURL("image/jpeg", 0.82), width: c.width, height: c.height };
}

/** The photographs standing in a place, in the order they were added: those put there with its button, and any pasted or dragged in. */
export function photosIn(api: Api, sid: string, key: string): El[] {
  const box = byId(api, `${sid}:${key}`);
  return box ? live(api).filter((e) => e.type === "image" && e.fileId && !tagOf(e)?.own && (!e.frameId || e.frameId === sid) && within(e, box)) : [];
}

/** Share a place out among its photographs. What the student drew on one goes with it. */
function share(api: Api, box: El, sid: string, had: El[], fresh: El[], gone?: string) {
  const all = [...had, ...fresh];
  const spots = arrange(box, all);
  if (spots.length !== all.length) return;
  const to = new Map<string, { at: Box; t: { k: number; tx: number; ty: number } }>();
  had.forEach((e, i) => {
    const k = spots[i].width / e.width;
    to.set(e.id, { at: spots[i], t: { k, tx: spots[i].x - e.x * k, ty: spots[i].y - e.y * k } });
  });
  const middle = (e: El): Box => {
    if (!Array.isArray(e.points)) return e;
    const xs = e.points.map((p: number[]) => p[0]);
    const ys = e.points.map((p: number[]) => p[1]);
    return { x: e.x + Math.min(...xs), y: e.y + Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
  };
  edit(
    api,
    (e) => {
      if (e.id === gone) return null;
      const mine = to.get(e.id);
      if (mine) return newElementWith(e, { ...mine.at });
      if (e.type === "image" || e.type === "frame" || tagOf(e)?.own || (e.frameId && e.frameId !== sid)) return undefined;
      const under = had.findLast((p) => within(middle(e), p));
      return under ? moved(e, to.get(under.id)!.t) : undefined;
    },
    fresh.map((e, i) => newElementWith(e, { ...spots[had.length + i] })),
  );
}

/** Put photographs in a place, beside those already there. Returns how many could not be read as pictures. */
export async function addPhotos(api: Api, sid: string, key: string, files: Blob[]): Promise<number> {
  const read: Awaited<ReturnType<typeof shrink>>[] = [];
  // one after another: a phone cannot hold ten full-size photographs open at once
  for (const f of files) await shrink(f).then((img) => read.push(img), () => {});
  const box = byId(api, `${sid}:${key}`);
  if (!box || !read.length) return files.length - read.length;
  const shot = `${key}:shot`;
  const fresh = read.map((img) => {
    const fileId = `p${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    api.addFiles([{ id: fileId, dataURL: img.dataURL, mimeType: "image/jpeg", created: Date.now() } as unknown as Parameters<Api["addFiles"]>[0][number]]);
    const [el] = make([{ type: "image", id: `${sid}:${shot}:${fileId}`, fileId, x: box.x, y: box.y, width: img.width, height: img.height }]);
    return newElementWith(el, { frameId: sid, status: "saved", customData: { bethel: { s: sid, k: shot } } });
  });
  share(api, box, sid, photosIn(api, sid, key), fresh);
  return files.length - read.length;
}

/** Take one photograph out of its place; the others take up the room. (Undo brings it back.) */
export function removePhoto(api: Api, sid: string, key: string, id: string) {
  const box = byId(api, `${sid}:${key}`);
  const had = photosIn(api, sid, key).filter((e) => e.id !== id);
  if (!box || !had.length) return edit(api, (e) => (e.id === id ? null : undefined));
  share(api, box, sid, had, [], id);
}

/* ---------- the map ---------- */

export const mapArea = (api: Api, sid: string): Box | null => {
  const a = byId(api, `${sid}:area`);
  return a ? { x: a.x, y: a.y, width: a.width, height: a.height } : null;
};

/** The student's marks on a map section (not Bethel's furniture, not the pins, which are placed from their coordinates). */
const isMark = (e: El, sid: string) => e.frameId === sid && !tagOf(e)?.own;

function moved(e: El, t: { k: number; tx: number; ty: number }): El {
  if (e.type === "text") {
    // a label keeps its size and follows the spot it names
    const cx = (e.x + e.width / 2) * t.k + t.tx;
    const cy = (e.y + e.height / 2) * t.k + t.ty;
    return newElementWith(e, { x: cx - e.width / 2, y: cy - e.height / 2 });
  }
  const next: Record<string, unknown> = { x: e.x * t.k + t.tx, y: e.y * t.k + t.ty, width: e.width * t.k, height: e.height * t.k };
  if (Array.isArray(e.points)) next.points = e.points.map((p: number[]) => [p[0] * t.k, p[1] * t.k]);
  return newElementWith(e, next);
}

function pinPlace(view: View, area: Box, p: { lon: number; lat: number }) {
  const at = project(view, area, p.lon, p.lat);
  return { x: at.x - 13, y: at.y - 13 };
}

/** Show the map at a new view. `from` and `marks` are the view and the marks as they were when the gesture began,
 *  so a long drag never accumulates rounding. Pins are placed afresh from their coordinates. */
export function showView(api: Api, sid: string, from: View, marks: Map<string, El>, to: View, commit: boolean) {
  const area = mapArea(api, sid);
  if (!area) return;
  const t = between(from, to, area);
  const pins = getState(api, sid).pins || [];
  edit(
    api,
    (e) => {
      if (e.id === sid && e.type === "frame") return newElementWith(e, { customData: { ...e.customData, bethel: { ...tagOf(e), state: { ...tagOf(e)?.state, view: to } } } });
      const k = tagOf(e)?.k;
      if (tagOf(e)?.s === sid && k?.startsWith("pin:")) {
        const p = pins[Number(k.split(":")[1])];
        if (!p) return undefined;
        const at = pinPlace(to, area, p);
        // the number inside the pin is bound to it and follows
        return newElementWith(e, k.endsWith(":n") ? { x: at.x + 13 - e.width / 2, y: at.y + 13 - e.height / 2 } : at);
      }
      const start = marks.get(e.id);
      return start ? moved(newElementWith(e, { x: start.x, y: start.y, width: start.width, height: start.height, ...(start.points ? { points: start.points } : {}) }), t) : undefined;
    },
    [],
    commit,
  );
}

export function marksOf(api: Api, sid: string): Map<string, El> {
  return new Map(live(api).filter((e) => isMark(e, sid)).map((e) => [e.id, e]));
}

export function addPin(api: Api, s: Section, lon: number, lat: number, name = "") {
  const st = getState(api, s.id);
  const area = mapArea(api, s.id);
  if (!area || !st.view) return;
  const pins = [...(st.pins || []), { lon, lat, name }];
  const i = pins.length - 1;
  const at = pinPlace(st.view, area, { lon, lat });
  const made = make([{ type: "ellipse", id: `${s.id}:pin:${i}`, x: at.x, y: at.y, width: 26, height: 26, backgroundColor: "#e0a526", strokeColor: "#7a5708", fillStyle: "solid", strokeWidth: 2, roughness: 0, label: { text: String(i + 1), fontSize: 14, fontFamily: FONT_PLAIN, strokeColor: "#3a4047" } }]);
  // Excalidraw swells a shape to fit its label: a pin stays round, with its number in the middle
  const els = made.map((e) => newElementWith(e, { ...(e.type === "text" ? { x: at.x + 13 - e.width / 2, y: at.y + 13 - e.height / 2 } : { ...at, width: 26, height: 26 }), locked: true, frameId: s.id, customData: { bethel: { s: s.id, k: e.type === "text" ? `pin:${i}:n` : `pin:${i}`, own: true } } }));
  edit(api, () => undefined, els);
  setState(api, s.id, { pins });
}

export function removeLastPin(api: Api, sid: string) {
  const pins = [...(getState(api, sid).pins || [])];
  if (!pins.length) return;
  const i = pins.length - 1;
  pins.pop();
  edit(api, (e) => (tagOf(e)?.s === sid && (tagOf(e)?.k === `pin:${i}` || tagOf(e)?.k === `pin:${i}:n`) ? null : undefined));
  setState(api, sid, { pins });
}

/** Bethel's boxes to write in are locked: a click cannot pick them up, drag them off or delete them. */
const place = (e?: El) => e?.type === "rectangle" && !!tagOf(e)?.own && /^(slot|cell|note|photo):/.test(tagOf(e)?.k || "");
let open: string | null = null; // the one unlocked for the moment it takes to begin writing in it

const pick = (api: Api, ids: Record<string, true>) => api.updateScene({ appState: { selectedElementIds: ids } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER });

/** Lock every box that is not (on boards from before they were, or after Excalidraw's own "Unlock"), and let go of any that is
 *  picked: Excalidraw picks a box when Escape ends the writing in it, and the next Backspace would delete it, locked or not. */
export function holdPlaces(api: Api) {
  if (midGesture(api)) return;
  const picked = Object.keys(api.getAppState().selectedElementIds);
  if (!open && picked.some((id) => place(byId(api, id)))) pick(api, Object.fromEntries(picked.filter((id) => !place(byId(api, id))).map((id) => [id, true as const])));
  if (!live(api).some((e) => place(e) && !e.locked && e.id !== open)) return;
  edit(api, (e) => (place(e) && !e.locked && e.id !== open ? newElementWith(e, { locked: true }) : undefined), [], false);
}

/** Excalidraw will not write in a locked box. So as a double-click (or a click with the text tool) comes in, the box under it is
 *  unlocked, and locked again as soon as Excalidraw has begun the writing. A locked prediction stays shut. Returns how to stop. */
export function letWrite(api: Api, host: HTMLElement): () => void {
  const allow = (x: number, y: number) => {
    const a = api.getAppState();
    const px = (x - a.offsetLeft) / a.zoom.value - a.scrollX;
    const py = (y - a.offsetTop) / a.zoom.value - a.scrollY;
    const box = live(api).findLast((e) => place(e) && !tagOf(e)!.k!.startsWith("photo:") && px > e.x && px < e.x + e.width && py > e.y && py < e.y + e.height);
    if (!box?.locked || getState(api, tagOf(box)!.s).locked) return;
    open = box.id;
    // Excalidraw writes in the box that is picked; with none, or another, the words would lie loose on the board.
    // At once: Excalidraw answers this same click next
    flushSync(() => {
      edit(api, (e) => (e.id === box.id ? newElementWith(e, { locked: false }) : undefined), [], false);
      pick(api, { [box.id]: true });
    });
    setTimeout(() => {
      open = null;
      pick(api, {});
      edit(api, (e) => (e.id === box.id ? newElementWith(e, { locked: true }) : undefined), [], false);
    }, 0);
  };
  const onCanvas = (e: Event) => (e.target as HTMLElement).tagName === "CANVAS";
  const dbl = (e: MouseEvent) => onCanvas(e) && allow(e.clientX, e.clientY);
  const down = (e: PointerEvent) => onCanvas(e) && e.button === 0 && api.getAppState().activeTool.type === "text" && allow(e.clientX, e.clientY);
  // Excalidraw reckons a double tap for itself: a second touch within 300 ms
  let tapped = 0;
  const touch = (e: TouchEvent) => {
    if (!onCanvas(e) || e.touches.length !== 1) return void (tapped = 0);
    if (e.timeStamp - tapped < 320) allow(e.touches[0].clientX, e.touches[0].clientY);
    tapped = e.timeStamp;
  };
  host.addEventListener("dblclick", dbl, true);
  host.addEventListener("pointerdown", down, true);
  host.addEventListener("touchstart", touch, true);
  return () => {
    host.removeEventListener("dblclick", dbl, true);
    host.removeEventListener("pointerdown", down, true);
    host.removeEventListener("touchstart", touch, true);
  };
}

/** True while the student is in the middle of a stroke, a drag or a word: not the moment to touch the scene. */
export function midGesture(api: Api): boolean {
  const a = api.getAppState() as unknown as Record<string, unknown>;
  return !!(a.newElement || a.multiElement || a.resizingElement || a.editingTextElement || a.selectedElementsAreBeingDragged || a.selectionElement || a.isRotating);
}

/** Marks the student makes on a map belong to the layer that was lit when they made them. */
export function tagNewMarks(api: Api, maps: Section[]) {
  if (midGesture(api)) return;
  const fresh = live(api).filter((e) => e.frameId && !tagOf(e) && maps.some((m) => m.id === e.frameId));
  if (!fresh.length) return;
  const ids = new Set(fresh.map((e) => e.id));
  edit(api, (e) => (ids.has(e.id) ? newElementWith(e, { customData: { ...e.customData, bethel: { s: e.frameId, layer: getState(api, e.frameId).layer ?? -1 } } }) : undefined), [], false);
}

/** Words typed into one of Bethel's boxes start at its top left, like writing on a form, not centred like a label. */
export function settleTyped(api: Api) {
  const boxes = new Map<string, El>(live(api).filter((e) => /^(slot|cell|note):/.test(tagOf(e)?.k || "")).map((e) => [e.id, e]));
  if (midGesture(api)) return;
  const typed = live(api).filter((e) => e.type === "text" && boxes.has(e.containerId) && !tagOf(e));
  if (!typed.length) return;
  const ids = new Set(typed.map((e) => e.id));
  edit(api, (e) => (ids.has(e.id) ? newElementWith(e, { textAlign: "left", verticalAlign: "top", customData: { ...e.customData, bethel: { s: tagOf(boxes.get(e.containerId))!.s } } }) : undefined), [], false);
}

/** Make every section hold what has been written in its boxes, also while the student is still writing. True if anything moved. */
export function fitWritten(api: Api): boolean {
  const typing: string | null = (api.getAppState() as unknown as { editingTextElement?: El }).editingTextElement?.containerId ?? null;
  // a box is not resized under the hand that is dragging it
  if (!typing && midGesture(api)) return false;
  const fits = fitBoxes(live(api), typing);
  if (!fits.size) return false;
  const elements = all(api).map((e) => {
    const f = fits.get(e.id);
    if (!f) return e;
    const { h, ...place } = f;
    return newElementWith(e, { ...place, ...(h === undefined ? {} : { customData: { ...e.customData, bethel: { ...tagOf(e), h } } }) });
  });
  // while typing, the room made is one step with the words: undoing them takes it back
  api.updateScene({ elements, captureUpdate: typing ? CaptureUpdateAction.EVENTUALLY : CaptureUpdateAction.NEVER });
  return true;
}

export function setLayerHidden(api: Api, sid: string, layer: number, hide: boolean) {
  const hidden = new Set(getState(api, sid).hidden || []);
  if (hide) hidden.add(layer);
  else hidden.delete(layer);
  edit(api, (e) => (e.frameId === sid && tagOf(e)?.layer === layer && !tagOf(e)?.own ? newElementWith(e, { opacity: hide ? 0 : 100, locked: hide }) : undefined), [], false);
  setState(api, sid, { hidden: [...hidden] }, false);
}

/** A section's pinned notes stand taller than the room kept for them: make the room, and the section, hold them. True if anything moved. */
export function fitNoteRoom(api: Api, sid: string, height: number): boolean {
  if (midGesture(api)) return false;
  const fits = fitNotes(live(api), sid, height);
  if (!fits.size) return false;
  const elements = all(api).map((e) => {
    const f = fits.get(e.id);
    if (!f) return e;
    // a piece of a figure remembers where it was laid; it moves with its section, so it must not read as moved by the student
    const t = tagOf(e) as (Tag & { home?: number[] }) | undefined;
    const home = f.y !== undefined && t?.home && e.y !== undefined ? { customData: { ...e.customData, bethel: { ...t, home: [t.home[0], Math.round(t.home[1] + (f.y - e.y))] } } } : {};
    return newElementWith(e, { ...f, ...home });
  });
  api.updateScene({ elements, captureUpdate: CaptureUpdateAction.NEVER });
  return true;
}
