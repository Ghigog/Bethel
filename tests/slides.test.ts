import { describe, expect, it } from "vitest";
import { between, boxBetween, downTo, inView, LARGE, READ, union, viewOf } from "@/lib/board/slides";

const pane = { width: 1000, height: 800, top: 84, foot: 62, side: 34 };
/** Where a box lands in the window. */
const seen = (b: { x: number; y: number; width: number; height: number }, v: { zoom: number; scrollX: number; scrollY: number }) => ({ left: (b.x + v.scrollX) * v.zoom, top: (b.y + v.scrollY) * v.zoom, right: (b.x + b.width + v.scrollX) * v.zoom, bottom: (b.y + b.height + v.scrollY) * v.zoom });

describe("the board as slides", () => {
  it("puts a section in the middle of the window, clear of the tools, and never blows it up", () => {
    const b = { x: 40, y: 60, width: 460, height: 300 };
    const v = viewOf(b, pane);
    const at = seen(b, v);
    expect(v.zoom).toBe(LARGE);
    expect(at.left - 34).toBeCloseTo(966 - at.right);
    expect(at.top - 84).toBeCloseTo(738 - at.bottom);
  });

  it("shows a section too tall to read whole from its top, at a size that can be read", () => {
    const b = { x: 570, y: 60, width: 1040, height: 2400 };
    const v = viewOf(b, pane);
    const at = seen(b, v);
    expect(v.zoom).toBeGreaterThanOrEqual(READ);
    expect(at.top).toBeCloseTo(84);
    expect(at.bottom).toBeGreaterThan(800);
    expect(at.right).toBeLessThanOrEqual(966.001);
  });

  it("fits the whole board in, however small", () => {
    const b = { x: 0, y: -400, width: 1600, height: 4000 };
    const at = seen(b, viewOf(b, pane, true));
    expect(at.top).toBeGreaterThanOrEqual(83.999);
    expect(at.bottom).toBeLessThanOrEqual(738.001);
  });

  it("glides from one view to the next and lands on it exactly", () => {
    const a = viewOf({ x: 40, y: 60, width: 460, height: 300 }, pane);
    const b = viewOf({ x: 570, y: 900, width: 1040, height: 700 }, pane);
    const start = between(a, b, 0, pane);
    for (const k of ["zoom", "scrollX", "scrollY"] as const) expect(start[k]).toBeCloseTo(a[k]);
    expect(between(a, b, 1, pane)).toBe(b);
    const mid = between(a, b, 0.5, pane).zoom;
    expect(mid).toBeGreaterThan(Math.min(a.zoom, b.zoom));
    expect(mid).toBeLessThan(Math.max(a.zoom, b.zoom));
    expect(boxBetween({ x: 0, y: 0, width: 10, height: 10 }, { x: 10, y: 20, width: 30, height: 10 }, 0.5)).toEqual({ x: 5, y: 10, width: 20, height: 10 });
    expect(union({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: -5, width: 10, height: 10 })).toEqual({ x: 0, y: -5, width: 15, height: 15 });
  });
});

describe("going down a tall slide to what is being marked", () => {
  const tall = { x: 0, y: 0, width: 900, height: 3000 };
  const v = viewOf(tall, pane);
  const at = (y: number) => ({ x: 100, y, width: 300, height: 60 });
  it("stays where it is while the mark is in view already", () => {
    expect(downTo(v, tall, at(200), pane)).toBe(v);
  });
  it("puts a mark further down in the middle, and never goes past the foot", () => {
    const mid = downTo(v, tall, at(1500), pane);
    expect(inView(mid, at(1500), pane)).toBe(true);
    const s = seen(at(1500), mid);
    expect((s.top + s.bottom) / 2).toBeCloseTo((84 + 738) / 2);
    const end = downTo(v, tall, at(2900), pane);
    expect(inView(end, at(2900), pane)).toBe(true);
    expect(seen(tall, end).bottom).toBeCloseTo(738);
  });
});
