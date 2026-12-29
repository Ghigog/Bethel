import type { Box } from "./geo";

/* A place for photographs holds as many as the student puts there. They share it side by side, whole and as large as they go. */

const GAP = 6;
const PAD = 4;

/** Where each photograph goes in its place, given their shapes: one alone fills it; more stand in rows, in the order they were added. */
export function arrange(box: Box, shapes: readonly { width: number; height: number }[]): Box[] {
  let best: Box[] = [];
  let most = -1;
  for (let cols = 1; cols <= shapes.length; cols++) {
    const rows = Math.ceil(shapes.length / cols);
    const cw = (box.width - 2 * PAD - GAP * (cols - 1)) / cols;
    const ch = (box.height - 2 * PAD - GAP * (rows - 1)) / rows;
    if (cw <= 0 || ch <= 0) continue;
    const laid = shapes.map((s, i) => {
      const k = Math.min(cw / s.width, ch / s.height);
      const width = s.width * k;
      const height = s.height * k;
      return { x: box.x + PAD + (i % cols) * (cw + GAP) + (cw - width) / 2, y: box.y + PAD + Math.floor(i / cols) * (ch + GAP) + (ch - height) / 2, width, height };
    });
    // the smallest one decides: every photograph should be readable
    const least = Math.min(...laid.map((b) => b.width * b.height));
    if (least > most) [most, best] = [least, laid];
  }
  return best;
}
