import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { layout } from "@/lib/board/layout";
import { anchorBox, anchorIds, type Mark, type MarkMeasure, nextMark, penOf, type Placed, placeMarks, placeOnBoard, strokesOf } from "@/lib/board/marks";
import { type BoardSpec, normaliseSpec, type Section } from "@/lib/board/spec";

const NAMES = ["alchemy-1", "civilization-i-2", "civilization-ii-1", "hierology-2"];
const plan = (name: string): BoardSpec => normaliseSpec(JSON.parse(fs.readFileSync(path.resolve(__dirname, `fixtures/boards/${name}.json`), "utf8")));
const measure: MarkMeasure = (text, size, max) => {
  const width = text.length * size * 0.5;
  return { width: Math.min(width, max), height: Math.max(1, Math.ceil(width / max)) * size * 1.25 };
};
const mark = (o: Partial<Mark>): Mark => ({ section: "s1", where: "section", item: -1, column: -1, pen: "red", sign: "cross", text: "These are not ticked. Did you check them?", loud: false, ...o });
type B = { x: number; y: number; width: number; height: number };
const overlap = (a: B, b: B) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inside = (a: B, b: B) => a.x >= b.x && a.y >= b.y && a.x + a.width <= b.x + b.width && a.y + a.height <= b.y + b.height;
const section = (o: Record<string, unknown>): Section => normaliseSpec({ sections: [{ title: "T", instructions: "Do it.", ...o }] }).sections[0];
/** Every kind of mark a section can carry, twice over. */
const crowd = (spec: BoardSpec): Mark[] =>
  spec.sections.flatMap((s) => [
    mark({ section: s.id, loud: true, text: "This has not been started. What happened?" }),
    mark({ section: s.id, sign: "none", pen: "blue", text: "I expected this to be the first thing you filled in." }),
    mark({ section: s.id, where: "done", text: "0/4. These are not ticked. Did you check them or not?" }),
    mark({ section: s.id, where: "item", item: 0, column: s.kind === "table" ? 1 : -1, sign: "circle", text: "You worked out the sign, then ignored it." }),
    mark({ section: s.id, where: "item", item: 0, sign: "tick", pen: "green", text: "Correct." }),
  ]);

describe("what a mark points at", () => {
  it("is found by the ids of the board's furniture, ending with the section", () => {
    const item = (o: Partial<Mark> = {}) => mark({ where: "item", item: 1, ...o });
    const table = section({ kind: "table", columns: ["a", "b"], rows: ["x", "y"] });
    expect(anchorIds(table, item({ column: 1 }))).toEqual(["s1:cell:1:1", "s1:row:1", "s1"]);
    expect(anchorIds(table, item())).toEqual(["s1:row:1", "s1:cell:1:0", "s1:cell:1:1", "s1"]);
    const of = (kind: string, m = item()) => anchorIds(section({ kind, items: ["a", "b"] }), m);
    expect(of("checklist")).toEqual(["s1:check:1", "s1"]);
    expect(of("slots")).toEqual(["s1:slot:1", "s1"]);
    expect(of("excerpt")).toEqual(["s1:slot:1", "s1"]);
    expect(of("trials")).toEqual(["s1:card:1", "s1"]);
    expect(of("cards")).toEqual(["s1:card:1", "s1"]);
    expect(of("photos")).toEqual(["s1:photo:0:1", "s1"]);
    expect(of("figure")).toEqual(["s1:piece:1", "s1"]);
    expect(of("map", mark({}))).toEqual(["s1:area", "s1"]);
    expect(of("drawing", mark({}))).toEqual(["s1:area", "s1"]);
    expect(of("writing", mark({}))).toEqual(["s1:page", "s1"]);
    expect(of("prediction", mark({}))).toEqual(["s1:slot:0", "s1"]);
    expect(of("checklist", mark({ where: "done" }))).toEqual(["s1"]);
  });

  it("names only furniture that layout really makes", () => {
    for (const name of NAMES) {
      const spec = plan(name);
      const ids = new Set(layout(spec).map((e) => e.id));
      for (const s of spec.sections) {
        const n = s.kind === "table" ? s.rows.length : ["checklist", "slots", "excerpt", "trials", "photos", "cards"].includes(s.kind) ? s.items.length : 0;
        for (let i = 0; i < n; i++) expect(ids.has(anchorIds(s, mark({ where: "item", item: i, column: s.kind === "table" ? 0 : -1 }))[0]), `${name} ${s.id} ${i}`).toBe(true);
      }
    }
  });

  it("is the whole width of the table for a whole row", () => {
    const s = section({ kind: "table", columns: ["a", "b"], rows: ["x", "y"] });
    const els = new Map(layout({ version: 1, sections: [s] }).map((e) => [e.id, e as unknown as B]));
    const row = anchorBox(s, mark({ where: "item", item: 1 }), (id) => els.get(id))!;
    expect(row.x).toBe(els.get("s1:row:1")!.x);
    expect(row.x + row.width).toBeCloseTo(els.get("s1:cell:1:1")!.x + els.get("s1:cell:1:1")!.width);
    expect(row.height).toBe(64);
  });
});

describe("where a mark is written", () => {
  const frame = (id: string, x: number, y: number, width: number, height: number, empty = false) => ({ id, x, y, width, height, empty, work: { x: x + 12, y: y + 60, width: width - 24, height: height - 76 } });

  it("is the right margin for the last section in a row, and never for one with a neighbour", () => {
    for (const name of NAMES) {
      const spec = plan(name);
      const els = layout(spec);
      const frames = els.filter((e) => e.type === "frame") as unknown as (B & { id: string })[];
      for (const f of frames) {
        const last = !frames.some((g) => g !== f && Math.abs(g.y - f.y) < 5 && g.x > f.x);
        const [p] = placeOnBoard(spec, els, [mark({ section: f.id })], measure);
        expect(p.how === "margin", `${name} ${f.id}`).toBe(last);
        if (last) expect(p.box.x).toBeGreaterThan(f.x + f.width);
        for (const g of frames) if (g !== f) expect(overlap(p.box, g), `${name} ${f.id} over ${g.id}`).toBe(false);
      }
    }
  });

  it("never lets two comments overlap, however many there are", () => {
    for (const name of NAMES) {
      const spec = plan(name);
      const marks = [mark({ section: "", text: "Late work, and thin." }), mark({ section: "", sign: "none", text: "See me." }), ...crowd(spec)];
      const placed = placeOnBoard(spec, layout(spec), marks, measure);
      expect(placed.map((p) => p.index)).toEqual(marks.map((_, i) => i));
      placed.forEach((a, i) => placed.slice(i + 1).forEach((b) => expect(overlap(a.box, b.box), `${name}: ${a.index} and ${b.index}`).toBe(false)));
      for (const p of placed) expect(p.text!.lines.join(" ")).toBe(p.mark.text);
    }
  });

  it("writes a loud mark large across an empty section, inside its frame, with the sign on the left", () => {
    const frames = [frame("s1", 40, 60, 460, 300, true), frame("s2", 570, 60, 1040, 400, true)];
    const loud = (id: string) => ({ mark: mark({ section: id, loud: true, text: "This has not been started. What happened?" }), anchor: null });
    const [a, b, c] = placeMarks({ frames, marks: [loud("s1"), loud("s2"), { mark: mark({ section: "s2", sign: "none", text: "The ledger is the exercise." }), anchor: null }], measure });
    expect([a.how, b.how, c.how]).toEqual(["across", "across", "inside"]);
    expect(inside(a.box, frames[0])).toBe(true);
    expect(inside(b.box, frames[1])).toBe(true);
    expect(b.text!.size).toBe(34);
    expect(b.sign!.x + b.sign!.width).toBeLessThan(b.text!.x);
    // what else is said of it goes under the large words
    expect(c.text!.y).toBeGreaterThan(b.text!.y + b.text!.height);
    expect(c.text!.x).toBe(b.text!.x);
  });

  it("does so on real, untouched boards", () => {
    for (const name of NAMES) {
      const spec = plan(name);
      const els = layout(spec);
      for (const s of spec.sections.filter((x) => x.kind !== "instruction")) {
        const [p] = placeOnBoard(spec, els, [mark({ section: s.id, loud: true, text: "This has not been started. What happened?" })], measure);
        expect(p.how, `${name} ${s.id} ${s.kind}`).toBe("across");
        expect(inside(p.box, els.find((e) => e.id === s.id) as unknown as B)).toBe(true);
      }
    }
  });

  it("rings a wrong cell and leads from it to the words", () => {
    const frames = [frame("s1", 40, 60, 1040, 400)];
    const cell = { x: 500, y: 200, width: 200, height: 64 };
    const [p] = placeMarks({ frames, marks: [{ mark: mark({ where: "item", item: 0, column: 1, sign: "circle" }), anchor: cell }], measure });
    expect(p.how).toBe("margin");
    expect(p.sign).toBeNull();
    expect(inside(cell, p.ring!)).toBe(true);
    expect(p.leader!.x1).toBeGreaterThan(cell.x + cell.width / 2);
    expect(p.leader!.x2).toBeLessThan(p.box.x);
  });

  it("uses free space inside a section with a neighbour, clear of what is written there", () => {
    const frames = [frame("s1", 40, 60, 1040, 300), frame("s2", 1150, 60, 460, 300)];
    const things = [{ x: 52, y: 130, width: 200, height: 20 }];
    const [p] = placeMarks({ frames, things, marks: [{ mark: mark({ where: "item", item: 0 }), anchor: things[0] }], measure });
    expect(p.how).toBe("inside");
    expect(inside(p.box, frames[0])).toBe(true);
    expect(overlap(p.box, things[0])).toBe(false);
  });

  it("falls to the gap below when the section is full, and over the work when that is taken too", () => {
    const full = frame("s1", 40, 60, 460, 300);
    const side = frame("s2", 570, 60, 1040, 600);
    const input = (frames: typeof side[]) => ({ frames, things: [{ ...full }], marks: [{ mark: mark({}), anchor: null }], measure });
    expect(placeMarks(input([full, side]))[0].how).toBe("below");
    expect(placeMarks(input([full, side, frame("s3", 40, 400, 460, 200)]))[0].how).toBe("over");
  });

  it("puts a remark on the whole board above the first section", () => {
    const spec = plan("alchemy-1");
    const els = layout(spec);
    const f = els.find((e) => e.id === "s1") as unknown as B;
    const [p] = placeOnBoard(spec, els, [mark({ section: "" })], measure);
    expect(p.how).toBe("top");
    expect(p.box.y + p.box.height).toBeLessThan(f.y);
  });

  it("stands beside the “Done when” list where the page says that list is", () => {
    const spec = plan("alchemy-1");
    const els = layout(spec);
    const frames = els.filter((e) => e.type === "frame") as unknown as (B & { id: string })[];
    const f = frames.find((x) => !frames.some((g) => g !== x && Math.abs(g.y - x.y) < 5 && g.x > x.x))!;
    const done = { x: f.x + 16, y: f.y + f.height - 100, width: f.width - 32, height: 88 };
    const [p] = placeOnBoard(spec, els, [mark({ section: f.id, where: "done" })], measure, { [f.id]: { done, foot: [] } });
    expect(Math.abs(p.box.y + p.box.height / 2 - (done.y + 44))).toBeLessThan(12);
  });

  it("gives the same answer every time, down to the wobble of the pen", () => {
    const spec = plan("hierology-2");
    const go = (): [Placed[], unknown] => {
      const placed = placeOnBoard(spec, layout(spec), crowd(spec), measure);
      return [placed, placed.map(strokesOf)];
    };
    expect(go()).toEqual(go());
    expect(JSON.stringify(go())).not.toMatch(/NaN|null,null|Infinity/);
  });

  it("puts nothing on the board that was not there, and changes nothing that was", () => {
    const spec = plan("alchemy-1");
    const els = layout(spec);
    const before = JSON.stringify(els);
    placeOnBoard(spec, els, crowd(spec), measure);
    expect(JSON.stringify(els)).toBe(before);
  });
});

describe("a full table with a neighbour", () => {
  it("keeps the comment off the student's own figures, and joins it to the cell by a line", () => {
    const spec = normaliseSpec({ sections: [{ kind: "table", title: "Hand calculation", columns: ["a", "b", "c", "d"], rows: ["x", "y", "z"], success: ["Right"] }, { kind: "drawing", title: "Sketch" }] });
    const els = layout(spec);
    const cells = els.filter((e) => /:cell:/.test(e.id)) as unknown as (B & { id: string })[];
    const typed = cells.map((c) => ({ id: `${c.id}:t`, type: "text", text: "−21.2°", fontSize: 20, x: c.x + 60, y: c.y + 20, width: 60, height: 25, customData: { bethel: { s: "s1" } } }));
    // room for the controls, as the board makes it
    const all = els.map((e) => (e.id === "s1" ? { ...e, height: (e.height as number) + 132, customData: { bethel: { s: "s1", state: { foot: 120 } } } } : e));
    const f = all.find((e) => e.id === "s1") as unknown as B;
    const done = { x: f.x + 16, y: f.y + f.height - 100, width: f.width - 32, height: 88 };
    const label = { x: done.x + 10, y: done.y + 10, width: 150, height: 40 };
    const marks = [mark({ where: "item", item: 2, column: 2, sign: "circle" }), mark({ where: "done", text: "0/1 ticked." })];
    const [cell, kpi] = placeOnBoard(spec, [...all, ...typed], marks, measure, { s1: { done, foot: [label] } });
    for (const t of typed) expect(overlap(cell.box, t)).toBe(false);
    expect(cell.leader).not.toBeNull();
    expect(inside(kpi.box, done)).toBe(true);
    expect(overlap(kpi.box, label)).toBe(false);
  });
});

describe("the order the pen goes in", () => {
  it("finishes a section before it leaves it, then takes the sections in the board's order, the whole board first", () => {
    const spec = plan("alchemy-1");
    const marks = ["s3", "s1", "", "s3", "s2", "s1"].map((section, i) => mark({ section, text: `n${i}` }));
    let waiting = placeOnBoard(spec, layout(spec), marks, measure);
    const order: string[] = [];
    for (let at: string | null = "s3", p = nextMark(waiting, spec, at); p; p = nextMark(waiting, spec, at)) {
      order.push(p.mark.text);
      at = p.mark.section;
      waiting = waiting.filter((x) => x !== p);
    }
    expect(order).toEqual(["n0", "n3", "n2", "n1", "n5", "n4"]);
  });
});

describe("a comment on one answer among others", () => {
  // a full table of tall rows with a section beside it: Byzantine History, Lesson 1, "Locked Predictions"
  const spec = normaliseSpec({ sections: [{ kind: "table", title: "Locked Predictions", columns: ["Genre", "Reason", "Confidence"], rows: ["a", "b", "c", "d", "e"] }, { kind: "photos", title: "Zotero", items: ["pane"] }] });
  const tall = layout(spec).map((e) => {
    const [, k, r] = /:(cell|row):(\d+)/.exec(e.id) || [];
    return k ? { ...e, y: (e.y as number) + Number(r) * 90, height: 154 } : e.id === "s1" ? { ...e, height: (e.height as number) + 450 } : e;
  });
  const cells = tall.filter((e) => /^s1:cell:/.test(e.id)) as unknown as (B & { id: string })[];
  const typed = cells.map((c) => ({ id: `${c.id}:t`, type: "text", text: "Church history", fontSize: 20, x: c.x + 20, y: c.y + 65, width: 130, height: 25, customData: { bethel: { s: "s1" } } }));
  it("is never written in another answer's place, even where that is empty", () => {
    for (const els of [tall, [...tall, ...typed]])
      for (let item = 0; item < 5; item++)
        for (let column = 0; column < 3; column++) {
          const [p] = placeOnBoard(spec, els, [mark({ where: "item", item, column, sign: "circle", text: "Lesson's panegyric is praise to a living ruler. Constantine is dead." })], measure);
          for (const c of cells) if (!c.id.startsWith(`s1:cell:${item}:`)) expect(overlap(p.box, c), `${item}:${column} on ${c.id} (${p.how})`).toBe(false);
        }
  });
});

describe("the colour of a section as a whole", () => {
  const spec = normaliseSpec({ sections: [{ kind: "table", title: "Annotation", columns: ["a", "b"], rows: ["x"] }, { kind: "drawing", title: "Sketch" }, { kind: "drawing", title: "Sketch" }] });
  const [a, b, c] = spec.sections;
  const marks = [mark({ section: "s1", pen: "green" }), mark({ section: "s1", pen: "red" }), mark({ section: "s2", pen: "red" }), mark({ section: "s3", pen: "blue" })];
  it("is what the summary says, whatever single marks say", () => {
    expect(penOf(a, spec, marks, [{ title: "Annotation", finding: "7 rows, KPI met", pen: "green" }])).toBe("green");
  });
  it("comes from the marks until there is a summary, or when a line of it could be about either of two sections", () => {
    expect([a, b, c].map((s) => penOf(s, spec, marks, []))).toEqual(["blue", "red", null]);
    expect(penOf(b, spec, marks, [{ title: "Sketch", finding: "Fine", pen: "green" }])).toBe("red");
  });
});
