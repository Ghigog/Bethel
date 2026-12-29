import { arrange } from "@/lib/board/photos";
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { addSections, type BoardSpec, checkAnswer, clock, durationColumn, isCheck, KINDS, normaliseSpec, SPEC_SCHEMA } from "@/lib/board/spec";
import { layout, openingView, WIDE } from "@/lib/board/layout";
import { boardText, gapNames, readBoard, toDo } from "@/lib/board/extract";
import { fitBoxes, fitNotes, makeRoom } from "@/lib/board/room";
import { homes, mend } from "@/lib/board/mend";
import { between, distanceKm, fromWorld, kmPerPx, project, toWorld, unproject, zoomFor } from "@/lib/board/geo";

/* Board plans written by hand from the Lab protocols in the vault: Alchemy I.1 (a bench experiment), Hierology I.2
   (a field walk), Civilization I.2 (a thought experiment and an essay) and Civilization II.1 (the layered map). */
const plan = (name: string) => normaliseSpec(JSON.parse(fs.readFileSync(path.resolve(__dirname, "fixtures/boards", `${name}.json`), "utf8")));
const NAMES = ["alchemy-1", "hierology-2", "civilization-i-2", "civilization-ii-1"];

describe("a board plan", () => {
  it("lays a page of writing across the whole width of its section", () => {
    const els = layout(normaliseSpec({ sections: [{ kind: "writing", title: "Essay" }] }));
    const [frame, page] = ["s1", "s1:page"].map((id) => els.find((e) => e.id === id) as unknown as { x: number; width: number });
    expect(page.x - frame.x).toBe(frame.x + frame.width - (page.x + page.width));
  });
  it("keeps what the generator wrote for each kind of Lab, and uses every kind of section between them", () => {
    const seen = new Set(NAMES.flatMap((n) => plan(n).sections.map((s) => s.kind)));
    expect([...seen].sort()).toEqual([...KINDS].sort());
    expect(SPEC_SCHEMA.properties.sections.items.properties.kind.enum).toEqual([...KINDS]);
  });

  it("is made safe: unknown kinds and empty sections go, sizes are bounded, layers get real pencil colours", () => {
    const spec = normaliseSpec({ sections: [{ kind: "hologram", title: "x" }, { kind: "table", title: "t", columns: ["only one"] }, { kind: "checklist", title: "c", items: [] }, { kind: "map", title: "m", lat: 999, lon: 45, widthKm: -3, layers: [{ name: "Water", colour: "Blue" }, { name: "Also water", colour: "blue" }, { name: "Odd", colour: "teal" }], pins: 99 }, { kind: "statement", title: "", words: 1e9 }, null, "text"] });
    expect(spec.sections.map((s) => s.kind)).toEqual(["map", "statement"]);
    const map = spec.sections[0];
    expect([map.lat, map.widthKm, map.pins]).toEqual([85, 0.5, 12]);
    expect(map.layers.map((l) => l.colour)).toEqual(["#1971c2", "#1e1e1e", "#8a5a2b"]); // no two layers share a pencil
    expect(spec.sections[1].title).toBe("Statement");
    expect(spec.sections[1].words).toBe(5000);
    expect(normaliseSpec("nonsense").sections).toEqual([]);
  });

  it("keeps a table of named rows with one column, and gives every row a cell", () => {
    const spec = normaliseSpec({ sections: [{ kind: "table", title: "Genre Sort", columns: ["Defining trait"], rows: ["History", "Panegyric", "Invective", "Hagiography"] }] });
    expect(layout(spec).filter((e) => /^s1:cell:\d:0$/.test(String(e.id)))).toHaveLength(4);
    expect(readBoard(spec, { elements: [] })[0].missing).toEqual(["4 cells to fill"]);
  });

  it("takes in a section added later, keeping the order, the feeds and one home for each success item", () => {
    const spec = normaliseSpec({ sections: [{ kind: "map", title: "Map" }, { kind: "table", title: "Record", columns: ["Place", "Coordinates"], feed: "Map", success: ["Sorted", "Pinned"] }] });
    const more = addSections(spec, [{ after: 0, section: { kind: "slots", title: "Sort", items: ["A"], success: ["Sorted"] } }, { after: 99, section: { kind: "statement", title: "Last" } }, { after: 1, section: { kind: "hologram" } }]);
    expect(more.sections.map((s) => [s.id, s.title, s.feed, s.success])).toEqual([["s1", "Sort", "", ["Sorted"]], ["s2", "Map", "", []], ["s3", "Record", "s2", ["Pinned"]], ["s4", "Last", "", []]]);
    expect(normaliseSpec(JSON.parse(JSON.stringify(more))).sections).toEqual(more.sections); // as it is read back from disk
    expect(addSections(spec, [])).toBe(spec);
  });

  it("points a fed table at its source by id", () => {
    const a = plan("alchemy-1");
    expect(a.sections.find((s) => s.kind === "table")!.feed).toBe(a.sections.find((s) => s.kind === "trials")!.id);
    expect(normaliseSpec({ sections: [{ kind: "table", title: "t", columns: ["a", "b"], feed: "No such section" }] }).sections[0].feed).toBe("");
  });

  it("lets a stopwatch fill only a column that holds a duration, never a time of day", () => {
    // the Stick Record of Gardening I.1, which was given 0:09 as a planned time
    const record = ["Planned time", "Actual time", "Shadow length (mm)", "Sky (clear, thin cloud, hidden)"];
    expect(durationColumn(record)).toBe(-1);
    expect(durationColumn(["Start time", "Clock time", "Time of day", "Second reading"])).toBe(-1);
    expect(durationColumn(["Colour", "Rank"])).toBe(-1); // no falling back to the first column
    expect(durationColumn(["Predicted time", "Time"])).toBe(1);
    expect(durationColumn(["Start time", "Time taken"])).toBe(1);
    expect(durationColumn(["Jar", "Actual duration"])).toBe(1);
    expect(durationColumn(["Rank", "Time to finish (min)"])).toBe(1);
    const fed = (columns: string[], timer = true) => normaliseSpec({ sections: [{ kind: "trials", title: "Log", items: ["Mark 1"], timer }, { kind: "table", title: "Record", columns, feed: "Log" }] }).sections[1].feed;
    expect(fed(record)).toBe("");
    expect(fed(["Time taken", "Sky"])).toBe("s1");
    expect(fed(["Time taken", "Sky"], false)).toBe("");
  });
});

describe("laying a board out", () => {
  it.each(NAMES)("%s: one frame per section, nothing overlapping, every element inside its frame and uniquely named", (name) => {
    const spec = plan(name);
    const els = layout(spec);
    expect(new Set(els.map((e) => e.id)).size).toBe(els.length);
    const frames = els.filter((e) => e.type === "frame") as unknown as { id: string; x: number; y: number; width: number; height: number; children: string[] }[];
    expect(frames.map((f) => f.id)).toEqual(spec.sections.map((s) => s.id));
    for (const a of frames) for (const b of frames) if (a.id < b.id) expect(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y).toBe(true);
    const byId = new Map(els.map((e) => [e.id, e as unknown as { x: number; y: number; width?: number; height?: number }]));
    for (const f of frames)
      for (const id of f.children) {
        const e = byId.get(id)!;
        expect(e.x >= f.x - 1 && e.y >= f.y - 1 && e.x + (e.width || 0) <= f.x + f.width + 1, `${id} sits inside ${f.id}`).toBe(true);
        if (e.height) expect(e.y + e.height <= f.y + f.height + 1, `${id} sits inside ${f.id}`).toBe(true);
      }
  });

  it("gives a table a cell for every row and column, and a trial a stopwatch, photo slots and a note", () => {
    const ids = new Set(layout(plan("alchemy-1")).map((e) => e.id));
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) expect(ids.has(`s4:cell:${r}:${c}`)).toBe(true);
    for (let i = 0; i < 4; i++) for (const k of [`time:${i}`, `photo:${i}:0`, `photo:${i}:1`, `note:${i}`]) expect(ids.has(`s3:${k}`)).toBe(true);
  });

  it("opens a map wide enough to show the ground the plan asks for", () => {
    const s = plan("civilization-ii-1").sections.find((x) => x.kind === "map")!;
    const v = openingView(s);
    expect(kmPerPx(s.lat, v.z) * (WIDE - 32)).toBeCloseTo(s.widthKm, 0);
  });
});

describe("the map's arithmetic", () => {
  const box = { x: 100, y: 200, width: 1000, height: 660 };
  it("turns places into points on the board and back", () => {
    const view = { lon: 45.64, lat: 31.32, z: 9 };
    const p = project(view, box, 45.9, 31.1);
    const back = unproject(view, box, p.x, p.y);
    expect(back.lon).toBeCloseTo(45.9, 9);
    expect(back.lat).toBeCloseTo(31.1, 9);
    expect(project(view, box, view.lon, view.lat)).toEqual({ x: 600, y: 530 });
    expect(fromWorld(toWorld(10, 50).x, toWorld(10, 50).y).lat).toBeCloseTo(50, 9);
  });
  it("keeps a mark on its ground when the map moves and zooms", () => {
    const from = { lon: 45.64, lat: 31.32, z: 9 };
    const to = { lon: 45.2, lat: 31.6, z: 11.3 };
    const t = between(from, to, box);
    for (const [lon, lat] of [[45.64, 31.32], [45.7, 31.25], [44.9, 31.9]]) {
      const a = project(from, box, lon, lat);
      const b = project(to, box, lon, lat);
      expect(a.x * t.k + t.tx).toBeCloseTo(b.x, 6);
      expect(a.y * t.k + t.ty).toBeCloseTo(b.y, 6);
    }
  });
  it("measures true distances: a 5 km circle is 5 km, and the area the lesson quotes follows", () => {
    const z = zoomFor(20, 1000, 31.32);
    const r = 5 / kmPerPx(31.32, z); // the compass radius in board pixels
    const view = { lon: 45.64, lat: 31.32, z };
    const c = project(view, box, 45.64, 31.32);
    expect(distanceKm({ lon: 45.64, lat: 31.32 }, unproject(view, box, c.x + r, c.y))).toBeCloseTo(5, 1);
    expect(Math.PI * 5 * 5).toBeCloseTo(78.5, 1);
    expect(distanceKm({ lon: 0, lat: 0 }, { lon: 1, lat: 0 })).toBeCloseTo(111.2, 0);
  });
});

describe("reading a board back for the Examiner", () => {
  const spec = plan("alchemy-1");
  const frame = (id: string, state = {}) => ({ id, type: "frame", x: 0, y: 0, width: 2000, height: 2000, customData: { bethel: { s: id, own: true, state } } });
  const box = (id: string, s: string, x: number, y: number) => ({ id, type: "rectangle", x, y, width: 200, height: 60, frameId: s, customData: { bethel: { s, k: id.split(":").slice(1).join(":"), own: true } } });
  const typed = (id: string, into: string, s: string, text: string) => ({ id, type: "text", x: 0, y: 0, width: 10, height: 10, text, originalText: text, containerId: into, frameId: s });

  it("tells the Examiner the KPI items of a section, for him to judge", () => {
    const kpi = { ...spec, sections: spec.sections.map((s, i) => (i === 0 ? { ...s, success: ["All four jars ready", "Water and oil measured"] } : s)) };
    const first = kpi.sections[0].id;
    const text = boardText(kpi, { elements: [frame(first, { met: [true, false] })] });
    expect(text).toContain("is yours to judge):\n- All four jars ready\n- Water and oil measured");
    expect(normaliseSpec({ sections: [{ kind: "statement", title: "s", success: ["A", "", 3] }] }).sections[0].success).toEqual(["A", "3"]);
  });

  it("says a new board is empty", () => {
    const work = readBoard(spec, { elements: spec.sections.map((s) => frame(s.id)) });
    expect(work.every((w) => w.empty)).toBe(true);
    expect(boardText(spec, { elements: [] })).toContain("(empty)");
  });

  it("reports ticks, a locked prediction, stopwatch times, photographs, table cells and loose notes, each under its section", () => {
    const elements = [
      frame("s1", { ticks: [true, false, true] }),
      frame("s2", { locked: "2026-12-15T10:00:00.000Z" }),
      box("s2:slot:0", "s2", 0, 0),
      typed("t1", "s2:slot:0", "s2", "The yolk jar, because lecithin grips both."),
      frame("s3", { timers: [{ ms: 47000 }, { start: 1 }, null, null] }),
      box("s3:photo:0:0", "s3", 0, 100),
      { id: "img", type: "image", x: 20, y: 110, width: 100, height: 40, frameId: "s3", fileId: "f1", customData: { bethel: { s: "s3", k: "photo:0:0:shot" } } },
      box("s3:note:0", "s3", 0, 300),
      { id: "loose", type: "text", x: 10, y: 310, width: 50, height: 20, text: "Two layers again", frameId: "s3" },
      frame("s4"),
      box("s4:cell:0:0", "s4", 0, 0),
      typed("t2", "s4:cell:0:0", "s4", "0:47"),
      frame("s5"),
      { id: "d1", type: "freedraw", x: 0, y: 0, width: 50, height: 50, frameId: "s5" },
      { id: "gone", type: "text", x: 0, y: 0, width: 5, height: 5, text: "deleted", frameId: "s5", isDeleted: true },
      frame("s6"),
    ];
    const text = boardText(spec, { elements });
    expect(text).toContain("[x] 4 small clear glasses or jars");
    expect(text).toContain("[ ] 200 ml water and 80 ml vegetable oil");
    expect(text).toMatch(/The yolk jar, because lecithin grips both\. \(locked 2026-12-15 10:00 UTC, before the work began\)/);
    expect(text).toContain("Jar 1 · Control, shaken: stopwatch stopped at 0:47; before: photograph attached; after 1 h: no photograph; note: Two layers again");
    expect(text).toContain("Jar 2 · Blender only: stopwatch still running");
    expect(text).toContain("| Jar 1 · Control | 0:47 |  |  |");
    expect(text).toContain("1 mark drawn");
    expect(text).not.toContain("deleted");
    const work = readBoard(spec, { elements });
    expect(work.map((w) => w.empty)).toEqual([false, false, false, false, false, true]);
    expect(work[2].photos).toEqual(["f1"]);
  });

  it("warns the Examiner when a prediction was never locked", () => {
    const elements = [frame("s2"), box("s2:slot:0", "s2", 0, 0), typed("t", "s2:slot:0", "s2", "Jar 4")];
    expect(boardText(spec, { elements })).toContain("never locked");
  });

  it("reads pins, layers, cards in the order they were laid, and pieces that were turned", () => {
    const m = plan("civilization-ii-1");
    const id = m.sections.find((s) => s.kind === "map")!.id;
    const text = boardText(m, { elements: [frame(id, { pins: [{ lon: 45.64, lat: 31.32, name: "Uruk" }] }), { id: "a", type: "freedraw", x: 0, y: 0, width: 9, height: 9, frameId: id, customData: { bethel: { s: id, layer: 0 } } }, { id: "b", type: "text", x: 0, y: 0, width: 9, height: 9, text: "canal", frameId: id, customData: { bethel: { s: id, layer: 0 } } }] });
    expect(text).toContain('Pin 1 "Uruk": 31.3200°N, 45.6400°E');
    expect(text).toContain('Layer "Water regime": 1 mark drawn');
    expect(text).toContain('Layer "Soils": nothing drawn');
    expect(text).toContain('"[Water regime] canal"');

    const c = plan("civilization-i-2");
    const card = (n: string, x: number, label: string) => [{ id: n, type: "rectangle", x, y: 0, width: 100, height: 60, frameId: "s3", customData: { bethel: { s: "s3", k: `card:${n}` } } }, typed(`${n}t`, n, "s3", label)];
    const els = [frame("s1"), { id: "s1:piece:1", type: "line", x: 5, y: 5, width: 50, height: 90, angle: Math.PI / 2, frameId: "s1", customData: { bethel: { s: "s1", k: "piece:1", name: "The Americas", home: [5, 5] } } }, frame("s3"), ...card("y", 300, "Food surplus"), ...card("x", 0, "East-west Americas"), { id: "arrow", type: "arrow", x: 0, y: 0, width: 1, height: 1, frameId: "s3", startBinding: { elementId: "x" }, endBinding: { elementId: "y" } }, frame("s4", { text: "Turn the map and the corn walks west." })];
    const out = boardText(c, { elements: els });
    expect(out).toContain('Piece "The Americas": turned 90° clockwise');
    expect(out).toContain("Cards as laid out: [East-west Americas] [Food surplus]");
    expect(out).toContain("[East-west Americas] → [Food surplus]");
    expect(out).toContain("Turn the map and the corn walks west.\n(8 words, limit 200)");
  });

  it("formats a stopwatch", () => {
    expect([clock(47000), clock(370000), clock(3725000)]).toEqual(["0:47", "6:10", "1:02:05"]);
  });
});

describe("what is still to do on a board", () => {
  const spec = normaliseSpec({ sections: [
    { kind: "instruction", title: "Begin", instructions: "Read." },
    { kind: "checklist", title: "Bring", items: ["a", "b"] },
    { kind: "prediction", title: "Guess" },
    { kind: "table", title: "Named", columns: ["x", "y"], rows: ["r1", "r2"] },
    { kind: "table", title: "Nameless", columns: ["x", "y"], rows: ["", "", ""] },
    { kind: "map", title: "Plot", pins: 1, success: ["Pinned", "Named"] },
    { kind: "drawing", title: "Sketch" },
  ] });
  const frame = (id: string, state = {}) => ({ id, type: "frame", x: 0, y: 0, width: 900, height: 900, customData: { bethel: { s: id, own: true, state } } });
  const box = (id: string) => ({ id, type: "rectangle", x: 0, y: 0, width: 50, height: 20, frameId: id.split(":")[0], customData: { bethel: { s: id.split(":")[0], k: id.split(":").slice(1).join(":"), own: true } } });
  const typed = (into: string) => [box(into), { id: `${into}:t`, type: "text", x: 0, y: 0, width: 9, height: 9, text: "word", containerId: into, frameId: into.split(":")[0] }];
  it("names every unfinished section and what it lacks", () => {
    const t = toDo(spec, { elements: [...spec.sections.map((s) => frame(s.id)), ...typed("s4:cell:0:0")] });
    expect(t.map((x) => [x.id, ...x.what])).toEqual([
      ["s2", "2 items to tick"], ["s3", "a prediction to write and lock"], ["s4", "3 cells to fill"], ["s5", "2 cells to fill"],
      ["s6", "a place to pin"], ["s7", "something to draw"],
    ]);
  });
  it("is empty once everything is done, whether or not a “done when” was ever ticked, with a word for what could not be got", () => {
    const pin = { lon: 1, lat: 1, name: "" };
    const elements = [
      frame("s1"), frame("s2", { ticks: [true, false] }), ...typed("s2:slot:0"), frame("s3", { locked: "2026-12-21T10:00:00Z" }), ...typed("s3:slot:0"),
      frame("s4"), ...["0:0", "0:1", "1:0", "1:1"].flatMap((c) => typed(`s4:cell:${c}`)), frame("s5"), ...typed("s5:cell:0:0"), ...typed("s5:cell:0:1"),
      frame("s6", { pins: [pin] }), frame("s7"), { id: "d", type: "freedraw", x: 0, y: 0, width: 9, height: 9, frameId: "s7" },
    ];
    expect(toDo(spec, { elements })).toEqual([]);
    expect(toDo(null, { elements: [] })).toHaveLength(1);
  });
});

describe("yes/no checks", () => {
  it("are known by how the label ends", () => {
    for (const l of ["Within 0.5 deg? (yes/no)", "Plumb checked from two sides (yes/no)", "Level (Yes)", "Dry? yes or no", "Sprouted (Y/N)", "Hung (tick)"]) expect(isCheck(l), l).toBe(true);
    for (const l of ["Why? (yes/no, and why)", "Date used", "Who said yes", "Yes/no and the reason", "Noon altitude (deg)"]) expect(isCheck(l), l).toBe(false);
    expect(["Yes", "no.", "", "yes, just"].map(checkAnswer)).toEqual(["yes", "no", "", null]);
  });
  const spec = normaliseSpec({ sections: [
    { kind: "slots", title: "Setup", items: ["Height (mm)", "Level (yes/no)"] },
    { kind: "table", title: "Check", columns: ["Difference", "Within 0.5? (yes/no)"], rows: ["June", "March"] },
    { kind: "table", title: "Only checks", columns: ["Dug (yes)", "Fed (yes)"], rows: ["a"] },
  ] });
  const fill = (into: string, text: string) => [
    { id: into, type: "rectangle", x: 0, y: 0, width: 50, height: 20, frameId: into.split(":")[0], customData: { bethel: { s: into.split(":")[0], own: true } } },
    { id: `${into}:t`, type: "text", x: 0, y: 0, width: 9, height: 9, text, containerId: into, frameId: into.split(":")[0] },
  ];
  it("in a slot or a table of nothing else must be ticked; beside other cells, unticked means no", () => {
    expect(toDo(spec, { elements: [] }).map((x) => x.what)).toEqual([["a box to fill", "a checkbox to tick"], ["2 cells to fill"], ["2 checkboxes to tick"]]);
    const elements = [...fill("s1:slot:0", "900"), ...fill("s1:slot:1", "yes"), ...fill("s2:cell:0:0", "0.2"), ...fill("s2:cell:0:1", "yes"), ...fill("s2:cell:1:0", "0.9"), ...fill("s3:cell:0:0", "yes"), ...fill("s3:cell:0:1", "no")];
    expect(toDo(spec, { elements })).toEqual([]);
    const text = boardText(spec, { elements });
    expect(text).toContain("| June | 0.2 | yes |");
    expect(text).toContain("| March | 0.9 | not ticked |");
  });
});

describe("making room for a section's controls", () => {
  const f = (id: string, x: number, y: number, height: number) => ({ id, type: "frame", x, y, width: 400, height, customData: { bethel: { s: id, own: true } } });
  const el = (id: string, frameId: string | null, y: number, more = {}) => ({ id, type: "rectangle", x: 0, y, width: 50, height: 20, frameId, ...more });
  const board = [
    f("s1", 0, 0, 300), f("s2", 500, 0, 500), f("s3", 0, 570, 200),
    el("s1:do", "s1", 10, { customData: { bethel: { s: "s1", k: "do", own: true } } }), el("do-words", "s1", 12, { type: "text", containerId: "s1:do" }), el("s1:area", "s1", 60, { customData: { bethel: { s: "s1", k: "area", own: true } } }),
    el("mark", "s1", 20), el("in3", "s3", 600), el("loose-low", null, 900), el("loose-word", null, 0, { type: "text", containerId: "loose-low" }), el("loose-high", null, 100),
  ];
  it("stretches the section, and moves the next row only as far as its own row really grew", () => {
    expect(Object.fromEntries(makeRoom(board, "s1", 150))).toEqual({ s1: { dy: 0, dh: 150 } }); // still shorter than its neighbour
    const m = makeRoom(board, "s1", 250);
    expect(m.get("s3")).toEqual({ dy: 50, dh: 0 });
    expect(m.get("in3")).toEqual({ dy: 50, dh: 0 });
    // the student's notes under it go along, words with their box; those beside the row stay
    expect([m.get("loose-low")?.dy, m.get("loose-word")?.dy, m.get("loose-high"), m.get("s2")]).toEqual([50, 50, undefined, undefined]);
  });
  it("opens a band between the directions and the work, taking the student's marks along", () => {
    const m = makeRoom(board, "s1", 100, true);
    expect([m.get("s1")?.dh, m.get("s1:area")?.dy, m.get("mark")?.dy]).toEqual([100, 100, 100]);
    expect([m.has("s1:do"), m.has("do-words")]).toEqual([false, false]);
  });
});

describe("making room for a long answer", () => {
  type E = { id: string; type: string; x: number; y: number; width: number; height: number; text?: string; frameId?: string | null; containerId?: string | null; customData?: { bethel?: { s: string; k?: string; h?: number } } };
  const spec = normaliseSpec({ sections: [
    { kind: "statement", title: "Verdict", words: 150, instructions: "Say it." },
    { kind: "slots", title: "Facts", items: ["One", "Two"] },
    { kind: "table", title: "Table", columns: ["a", "b"], rows: ["x", "y"] },
    { kind: "trials", title: "Trials", items: ["1", "2", "3", "4", "5"], timer: true },
  ] });
  // as Excalidraw keeps it: every element knows its frame
  const drawn = (): E[] => {
    const sk = layout(spec) as unknown as (E & { children?: string[] })[];
    const home = new Map(sk.flatMap((f) => (f.children || []).map((c) => [c, f.id] as const)));
    return sk.map((e) => ({ ...e, width: e.width ?? 50, height: e.height ?? 15, frameId: home.get(e.id) ?? null }));
  };
  const at = (els: E[], id: string) => els.find((e) => e.id === id)!;
  const foot = (e: E) => e.y + e.height;
  /** Excalidraw makes the box as tall as the words typed in it, and leaves the rest alone. */
  const write = (els: E[], box: string, tall: number) => {
    const b = at(els, box);
    const t = els.find((e) => e.containerId === box);
    b.height = Math.max(b.height, tall + 10);
    if (t) t.height = tall;
    else els.push({ id: `${box}:t`, type: "text", x: b.x + 5, y: b.y + 5, width: b.width - 10, height: tall, text: "words", frameId: b.frameId, containerId: box });
    return els;
  };
  const fit = (els: E[], typing: string | null = null) => {
    const fits = fitBoxes(els, typing);
    return els.map((e) => {
      const { h, ...place } = fits.get(e.id) || {};
      return { ...e, ...place, ...(h === undefined ? {} : { customData: { bethel: { ...e.customData!.bethel!, h } } }) };
    });
  };

  it("leaves a board alone when every answer fits, and does nothing the second time", () => {
    expect(fitBoxes(drawn()).size).toBe(0);
    expect(fitBoxes(write(drawn(), "s1:slot:0", 100)).size).toBe(0);
    expect(fitBoxes(fit(write(drawn(), "s1:slot:0", 480))).size).toBe(0);
  });

  it("stretches the section round the box, puts the hint under it and moves the next row down", () => {
    const was = drawn();
    const now = fit(write(drawn(), "s1:slot:0", 480));
    const box = at(now, "s1:slot:0");
    const hint = at(now, "s1:slot:0:hint");
    expect(hint.y).toBeGreaterThan(foot(box));
    expect(hint.y + 15).toBeLessThan(foot(at(now, "s1")));
    expect(at(now, "s1").height - at(was, "s1").height).toBe(490 + 22 - 220);
    for (const id of ["s4", "s4:card:0", "s4:note:0"]) expect(at(now, id).y, id).toBeGreaterThan(at(was, id).y);
    // and the words themselves are never touched
    expect(at(now, "s1:slot:0:t").text).toBe("words");
  });

  it("keeps boxes, rows and cards clear of one another however many are full", () => {
    let els = drawn();
    for (const [id, tall] of [["s2:slot:0", 200], ["s2:slot:1", 150], ["s3:cell:0:1", 120], ["s3:cell:1:0", 90], ["s4:note:1", 160], ["s4:note:4", 140]] as const) els = write(els, id, tall);
    els = fit(els);
    expect(at(els, "s2:slot:0:hint").y + 15).toBeLessThan(at(els, "s2:slot:1").y);
    for (const r of [0, 1]) expect(new Set([`s3:row:${r}`, `s3:cell:${r}:0`, `s3:cell:${r}:1`].map((id) => at(els, id).height)).size).toBe(1);
    expect(at(els, "s3:cell:1:0").y).toBe(foot(at(els, "s3:cell:0:0")));
    expect(foot(at(els, "s4:note:1"))).toBeLessThan(foot(at(els, "s4:card:1")));
    expect(at(els, "s4:card:0").height).toBe(at(els, "s4:card:1").height);
    expect(at(els, "s4:card:4").y).toBeGreaterThan(foot(at(els, "s4:card:1")));
    for (const e of els) if (e.frameId) expect(foot(e), e.id).toBeLessThanOrEqual(foot(at(els, e.frameId)));
    expect(fitBoxes(els).size).toBe(0);
  });

  it("keeps the word of a ticked checkbox in the middle of a row that grows, and typed words at the top", () => {
    const els = write(write(drawn(), "s3:cell:0:0", 120), "s3:cell:0:1", 20);
    const typed = fit(els);
    expect(at(typed, "s3:cell:0:1:t").y - at(typed, "s3:cell:0:1").y).toBe(5);
    at(els, "s3:cell:0:1:t").y = at(els, "s3:cell:0:1").y + 22;
    const ticked = fit(els);
    expect(at(ticked, "s3:cell:0:1:t").y - at(ticked, "s3:cell:0:1").y).toBe((130 - 20) / 2);
  });

  it("takes the room back when the answer is cut, and never resizes the cell being typed in", () => {
    const full = fit(write(drawn(), "s1:slot:0", 480));
    const cut = full.map((e) => (e.id === "s1:slot:0" ? { ...e, height: 220 } : e.id === "s1:slot:0:t" ? { ...e, height: 60 } : e));
    const back = fit(cut);
    for (const e of drawn()) expect([at(back, e.id).y, at(back, e.id).height], e.id).toEqual([e.y, e.height]);
    const row = fit(write(drawn(), "s3:cell:0:0", 120)).map((e) => (e.id === "s3:cell:0:0" ? { ...e, height: 64 } : e.id === "s3:cell:0:0:t" ? { ...e, height: 20 } : e));
    expect(fitBoxes(row, "s3:cell:0:0").size).toBe(0);
    expect(at(fit(row), "s3:cell:0:0").height).toBe(130);
  });
});

describe("the places to write in", () => {
  const spec = normaliseSpec({ sections: [
    { kind: "table", title: "SunCalc", columns: ["Date", "Altitude", "Difference"], rows: ["December", "March", "June"] },
    { kind: "trials", title: "Log", items: ["Mark 1", "Mark 2"], timer: true, photos: ["Shadow"] },
    { kind: "slots", title: "Setup", items: ["Height", "Level (yes/no)"] },
    { kind: "checklist", title: "Bring", items: ["Stick"] },
    { kind: "photos", title: "Proof", items: ["Front", "Side", "Top"] },
    { kind: "prediction", title: "Guess" },
    { kind: "table", title: "Nameless", columns: ["x", "y"], rows: ["", ""] },
  ] });
  type E = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const board = (): E[] => layout(spec).map((e) => ({ boundElements: null, ...e, frameId: e.type === "frame" ? null : e.id.split(":")[0], height: e.height ?? 16 }));
  const get = (els: E[], id: string) => els.find((e) => e.id === id)!;
  const text = (id: string, t: string, x: number, y: number, containerId: string | null = null, frameId: string | null = "s1") => ({ id, type: "text", text: t, x, y, width: 40, height: 20, containerId, frameId });
  /** Written in the middle of a box, bound to it. */
  const write = (els: E[], into: string, t: string) => {
    const b = get(els, into);
    b.boundElements = [{ id: `t-${into}`, type: "text" }];
    els.push(text(`t-${into}`, t, b.x + b.width / 2 - 20, b.y + b.height / 2 - 10, into, b.frameId));
  };
  const apply = (els: E[]) => {
    const { change, add } = mend(spec, els as never);
    return [...add.map((a) => ({ type: "rectangle", id: a.id, ...a.place, boundElements: a.boundElements, frameId: a.id.split(":")[0], customData: { bethel: { s: a.id.split(":")[0], k: a.id.split(":").slice(1).join(":"), own: true } } })), ...els.flatMap((e) => (change.get(e.id) === null ? [] : [{ ...e, ...change.get(e.id) }]))] as E[];
  };
  const row = (els: E[], n: number) => readBoard(spec, { elements: els as never })[0].lines[n];

  it("stand where they were drawn: a whole board is left alone", () => {
    const els = board();
    write(els, "s1:cell:0:0", "21 Dec");
    const { change, add } = mend(spec, els as never);
    expect([[...change], add]).toEqual([[], []]);
    // and each one is found again from the furniture beside it
    const h = homes(spec, els as never);
    const boxes = els.filter((e) => /^(slot|cell|note|photo):[\d:]+$/.test(e.customData?.bethel?.k || ""));
    expect(h.size).toBe(boxes.length);
    for (const b of boxes) for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(h.get(b.id)![k] - b[k]), `${b.id} ${k}`).toBeLessThan(1);
  });
  it("count an answer whose box is gone, and get the box back with the answer in it", () => {
    const els = board();
    const b = get(els, "s1:cell:1:2");
    const broken = [...els.filter((e) => e !== b), text("loose", "+0.1", b.x + 70, b.y + 30)];
    expect(row(broken, 2)).toBe("| March |  |  | +0.1 |");
    const whole = apply(broken);
    expect(get(whole, b.id)).toMatchObject({ x: b.x, y: b.y, width: b.width, height: b.height, boundElements: [{ id: "loose", type: "text" }] });
    expect(get(whole, "loose")).toMatchObject({ containerId: b.id, x: b.x + b.width / 2 - 20 });
    expect(row(whole, 2)).toBe("| March |  |  | +0.1 |");
    expect(apply(whole)).toEqual(whole);
  });
  it("count an answer in a pasted copy of a cell, and take it out of the copy", () => {
    const els = board();
    write(els, "s1:cell:0:1", "68.7");
    const c = get(els, "s1:cell:1:1");
    els.push({ ...c, id: "copy", x: c.x + 3, y: c.y - 2 }, text("words", "89.8", c.x + 60, c.y + 20, "copy"));
    expect(row(els, 2)).toBe("| March |  | 89.8 |  |");
    const whole = apply(els);
    expect(get(whole, "copy")).toBeUndefined();
    expect(get(whole, "words").containerId).toBe("s1:cell:1:1");
    expect([row(whole, 1), row(whole, 2)]).toEqual(["| December |  | 68.7 |  |", "| March |  | 89.8 |  |"]);
  });
  it("go back when they were dragged, their words with them, to the place where the words are seen", () => {
    const els = board();
    write(els, "s1:cell:0:0", "21 Dec");
    for (const id of ["s1:cell:0:0", "t-s1:cell:0:0"]) get(els, id).x += 9;
    write(els, "s1:cell:1:0", "21 Jun");
    for (const id of ["s1:cell:1:0", "t-s1:cell:1:0"]) get(els, id).y += 64;
    const whole = apply(els);
    const at = (id: string) => [get(whole, id).x, get(whole, id).y];
    const drawn = board();
    for (const id of ["s1:cell:0:0", "s1:cell:1:0"]) expect(at(id)).toEqual([get(drawn, id).x, get(drawn, id).y]);
    expect([row(whole, 1), row(whole, 2), row(whole, 3)]).toEqual(["| December | 21 Dec |  |  |", "| March |  |  |  |", "| June | 21 Jun |  |  |"]);
    expect(get(whole, "s1:cell:1:0").boundElements).toEqual([]);
  });
  it("never drop words: a second answer in one place stays on the board and is read", () => {
    const els = board();
    write(els, "s1:cell:0:0", "one");
    const b = get(els, "s1:cell:0:0");
    els.push(text("two", "two", b.x + 5, b.y + 5));
    expect(apply(els)).toEqual(els);
    expect(row(els, 1)).toBe("| December | one / two |  |  |");
  });
  it("are named when they are empty", () => {
    const els = board();
    write(els, "s1:cell:0:0", "21 Dec");
    const work = readBoard(spec, { elements: els as never });
    expect(work[0].gaps[0]).toEqual({ key: "cell:0:1", name: "December · Altitude" });
    expect(work[0].gaps).toHaveLength(8);
    expect(gapNames(work[0].gaps)).toBe("");
    expect(gapNames(work[0].gaps.slice(0, 2))).toBe("December · Altitude; December · Difference");
    expect(work[1].gaps.map((g) => g.key)).toEqual(["photo:0:0", "time:0", "note:0", "photo:1:0", "time:1", "note:1"]);
    // every gap points at something that is on the board
    for (const w of work) for (const g of w.gaps) expect(get(els, `${w.section.id}:${g.key}`), g.key).toBeTruthy();
  });
});

describe("notes pinned in a section", () => {
  type E = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  const make = () => {
    const spec = normaliseSpec({ sections: [{ kind: "map", title: "Map", lat: 31, lon: 45, widthKm: 10, instructions: "Pin it." }] });
    spec.sections[0].given = [{ from: "From your Dossier · Plot pin", text: "Nothing is kept under this name yet." }];
    return layout(spec, undefined, undefined, { s1: ["Symptom: a sunset line points toward the north-east. Solution: you swapped sunrise and sunset."] }).map((e) => ({ boundElements: null, ...e, frameId: e.type === "frame" ? null : e.id.split(":")[0], height: e.height ?? 16 })) as E[];
  };
  const apply = (els: E[], fits: Map<string, any>) => els.map((e) => ({ ...e, ...(fits.get(e.id) || {}) })); // eslint-disable-line @typescript-eslint/no-explicit-any
  it("stand beside the Dossier box, which ends where they begin", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const given = els.find((e) => e.id === "s1:given:0")!;
    expect(given.x + given.width).toBeLessThanOrEqual(room.x);
  });
  it("make room for themselves when they stand taller than expected, so they never cover the work under them", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const body = els.find((e) => e.id === "s1:area")!;
    const frame = els.find((e) => e.id === "s1")!;
    const real = room.height + 400;
    const after = apply(els, fitNotes(els as never, "s1", real));
    expect(after.find((e) => e.id === "s1:notes")!.height).toBe(real);
    expect(after.find((e) => e.id === "s1:area")!.y).toBeGreaterThanOrEqual(room.y + real);
    expect(body.y).toBeLessThan(after.find((e) => e.id === "s1:area")!.y);
    expect(after.find((e) => e.id === "s1")!.height).toBeGreaterThan(frame.height);
    expect(after.find((e) => e.id === "s1:given:0")!.y).toBe(els.find((e) => e.id === "s1:given:0")!.y); // beside the notes: stays
    expect(fitNotes(after as never, "s1", real).size).toBe(0); // a second look finds nothing more to do
  });
  it("move the full-width Dossier box of a board saved before, so it is not covered", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const given = els.find((e) => e.id === "s1:given:0")!;
    // an old board: the Dossier box ran under the notes at the full width, below the room
    given.width = room.x + room.width - given.x;
    given.y = room.y + room.height + 12;
    const after = apply(els, fitNotes(els as never, "s1", room.height + 120));
    expect(after.find((e) => e.id === "s1:given:0")!.y).toBeGreaterThanOrEqual(room.y + room.height + 120);
  });
  it("settle after one growth in a section with nothing under the notes", () => {
    const spec = normaliseSpec({ sections: [{ kind: "instruction", title: "Read", instructions: "Do it." }] });
    const els = layout(spec, undefined, undefined, { s1: ["A warning."] }).map((e) => ({ boundElements: null, ...e, frameId: e.type === "frame" ? null : e.id.split(":")[0], height: e.height ?? 16 })) as E[];
    const room = els.find((e) => e.id === "s1:notes")!;
    expect(fitNotes(els as never, "s1", room.height).size).toBe(0);
    const after = apply(els, fitNotes(els as never, "s1", room.height + 50));
    expect(after.find((e) => e.id === "s1")!.height).toBe(els.find((e) => e.id === "s1")!.height + 50);
    expect(fitNotes(after as never, "s1", room.height + 50).size).toBe(0);
  });
  it("are not moved by what the student drew, and leave it where it was", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const mark = { id: "pencil", type: "freedraw", x: room.x - 100, y: room.y + room.height - 20, width: 30, height: 10, frameId: "s1" };
    expect(fitNotes([...els, mark] as never, "s1", room.height).size).toBe(0);
    const after = apply([...els, mark], fitNotes([...els, mark] as never, "s1", room.height + 100));
    expect(after.find((e) => e.id === "pencil")!.y).toBe(mark.y); // it lies above the work, beside the notes: it stays
    const area = els.find((e) => e.id === "s1:area")!;
    const low = { ...mark, id: "low", y: area.y + 30 };
    expect(apply([...els, low], fitNotes([...els, low] as never, "s1", room.height + 100)).find((e) => e.id === "low")!.y).toBeGreaterThan(low.y); // on the map: goes with it
  });
  it("are not set off by a map pin panned above the window, and the pin goes with the map", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const pin = { id: "pin", type: "ellipse", x: 100, y: room.y - 5, width: 10, height: 10, frameId: "s1", customData: { bethel: { s: "s1", own: true, k: "pin:0" } } };
    expect(fitNotes([...els, pin] as never, "s1", room.height).size).toBe(0);
    const after = apply([...els, pin], fitNotes([...els, pin] as never, "s1", room.height + 100));
    expect(after.find((e) => e.id === "pin")!.y).toBe(pin.y + 100);
  });
  it("keep the cards of a section clear when there is no Dossier box", () => {
    const spec = normaliseSpec({ sections: [{ kind: "cards", title: "Cards", items: ["a", "b", "c", "d"] }] });
    const els = layout(spec, undefined, undefined, { s1: ["A long warning."] }).map((e) => ({ boundElements: null, ...e, frameId: e.type === "frame" ? null : e.id.split(":")[0], height: e.height ?? 16 })) as E[];
    const room = els.find((e) => e.id === "s1:notes");
    if (!room) return;
    const cards = els.filter((e) => /^s1:card:/.test(e.id) && e.y >= room.y + room.height - 1);
    const after = apply(els, fitNotes(els as never, "s1", room.height + 100));
    for (const c of cards) expect(after.find((e) => e.id === c.id)!.y).toBe(c.y + 100);
  });
  it("take with them a mark that begins a little above the work it lies on", () => {
    const els = make();
    const room = els.find((e) => e.id === "s1:notes")!;
    const area = els.find((e) => e.id === "s1:area")!;
    const ring = { id: "ring", type: "ellipse", x: area.x + 20, y: area.y - 6, width: 40, height: 40, frameId: "s1" };
    const after = apply([...els, ring], fitNotes([...els, ring] as never, "s1", room.height + 100));
    expect(after.find((e) => e.id === "ring")!.y).toBe(ring.y + 100);
  });
  it("leave a section alone when they fit", () => {
    expect(fitNotes(make() as never, "s1", 10).size).toBe(0);
  });
});

describe("several photographs in one place", () => {
  const place = { x: 100, y: 200, width: 585, height: 246 };
  const inPlace = (b: { x: number; y: number; width: number; height: number }) => b.x >= place.x && b.y >= place.y && b.x + b.width <= place.x + place.width + 0.01 && b.y + b.height <= place.y + place.height + 0.01;

  it("fills the place with one, and lays more side by side, whole and in order", () => {
    const [one] = arrange(place, [{ width: 1400, height: 700 }]);
    expect(one.height).toBeCloseTo(238);
    expect(arrange(place, [{ width: 400, height: 600 }, { width: 400, height: 600 }]).map((b) => Math.round(b.y))).toEqual([204, 204]);
    for (let n = 1; n <= 12; n++) {
      const shapes = Array.from({ length: n }, (_, i) => (i % 2 ? { width: 1400, height: 500 } : { width: 600, height: 1400 }));
      const laid = arrange(place, shapes);
      expect(laid).toHaveLength(n);
      laid.forEach((b, i) => {
        expect(inPlace(b)).toBe(true);
        expect(b.width / b.height).toBeCloseTo(shapes[i].width / shapes[i].height);
        for (const o of laid.slice(i + 1)) expect(b.x + b.width <= o.x || o.x + o.width <= b.x || b.y + b.height <= o.y || o.y + o.height <= b.y).toBe(true);
      });
    }
  });

  it("reads every one of them off the board, for the place they stand in", () => {
    const one: BoardSpec = { version: 1, sections: normaliseSpec({ sections: [{ kind: "photos", title: "Zotero", items: ["Item pane"] }] }).sections };
    const frame = { id: "s1", type: "frame", x: 80, y: 0, width: 620, height: 600, customData: { bethel: { s: "s1", own: true } } };
    const box = { id: "s1:photo:0:0", type: "rectangle", ...place, frameId: "s1", customData: { bethel: { s: "s1", k: "photo:0:0", own: true } } };
    const shots = arrange(place, [{ width: 3, height: 2 }, { width: 2, height: 3 }, { width: 1, height: 1 }]).map((b, i) => ({ id: `i${i}`, type: "image", ...b, frameId: "s1", fileId: `f${i}`, customData: { bethel: { s: "s1", k: "photo:0:0:shot" } } }));
    const [work] = readBoard(one, { elements: [frame, box, ...shots] });
    expect(work.photos).toEqual(["f0", "f1", "f2"]);
    expect(work.lines).toContain("Item pane: 3 photographs attached");
    expect(work.missing).toEqual([]);
  });
});
