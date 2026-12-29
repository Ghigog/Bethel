/* The board one section at a time. A slide is only a place to look at: the board underneath is the same one, so its
   file, what the Examiner reads and the student's work know nothing of slides. */

export type Box = { x: number; y: number; width: number; height: number };
/** Where the board is looked at from, as Excalidraw keeps it. */
export type View = { zoom: number; scrollX: number; scrollY: number };
/** The window, and the room its tools take at the top, foot and sides. */
export type Pane = { width: number; height: number; top: number; foot: number; side: number };

/** Never smaller than this to fit a tall section in: it runs off the foot of the window instead. */
export const READ = 0.78;
export const LARGE = 1.35;

export function union(a: Box, b: Box): Box {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.max(a.x + a.width, b.x + b.width) - x, height: Math.max(a.y + a.height, b.y + b.height) - y };
}

/** The view that shows a box: in the middle of the window, or from its top when it is too tall to be read whole.
 *  `whole`: however small it comes out (the whole board). */
export function viewOf(box: Box, p: Pane, whole = false): View {
  const w = Math.max(1, p.width - 2 * p.side);
  const h = Math.max(1, p.height - p.top - p.foot);
  const fit = Math.min(w / box.width, h / box.height);
  const zoom = whole ? Math.max(0.1, Math.min(1, fit)) : Math.max(0.1, Math.min(w / box.width, LARGE, Math.max(fit, READ)));
  const spare = Math.max(0, h - box.height * zoom);
  return { zoom, scrollX: (p.side + (w - box.width * zoom) / 2) / zoom - box.x, scrollY: (p.top + spare / 2) / zoom - box.y };
}

/** Whether a part of the board is all to be seen, clear of the tools. */
export function inView(v: View, b: Box, p: Pane): boolean {
  const [x, y] = [(b.x + v.scrollX) * v.zoom, (b.y + v.scrollY) * v.zoom];
  return x >= p.side - 8 && y >= p.top - 8 && x + b.width * v.zoom <= p.width - p.side + 8 && y + b.height * v.zoom <= p.height - p.foot + 8;
}

/** The view of a box too tall for the window, moved down it to where `on` is, but no further than its foot. */
export function downTo(v: View, box: Box, on: Box, p: Pane): View {
  if (inView(v, on, p)) return v;
  const middle = (p.top + (p.height - p.foot)) / 2 / v.zoom - (on.y + on.height / 2);
  const foot = (p.height - p.foot) / v.zoom - (box.y + box.height);
  return { ...v, scrollY: Math.min(v.scrollY, Math.max(middle, foot)) };
}

/** Part of the way (0 to 1) from one view to another. The middle of the window travels in a straight line while the
 *  size changes, so the eye can follow it. */
export function between(from: View, to: View, t: number, p: Pick<Pane, "width" | "height">): View {
  if (t >= 1) return to;
  const e = t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const zoom = from.zoom * (to.zoom / from.zoom) ** e;
  const go = (size: number, a: number, b: number) => {
    const start = size / 2 / from.zoom - a;
    const end = size / 2 / to.zoom - b;
    return size / 2 / zoom - (start + (end - start) * e);
  };
  return { zoom, scrollX: go(p.width, from.scrollX, to.scrollX), scrollY: go(p.height, from.scrollY, to.scrollY) };
}

/** A box part of the way to another, at the same pace as `between`. */
export function boxBetween(a: Box, b: Box, t: number): Box {
  const e = t >= 1 ? 1 : t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2;
  const mix = (k: keyof Box) => a[k] + (b[k] - a[k]) * e;
  return { x: mix("x"), y: mix("y"), width: mix("width"), height: mix("height") };
}
