import { beforeAll, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "bb-board-"));
process.env.DATA_DIR = tmp;
const CLAY = "03_Courses/Pottery/Module I/Lesson 1 - Clay.md";

beforeAll(() => {
  fs.cpSync(path.resolve(__dirname, "fixtures/vault"), path.join(tmp, "vault"), { recursive: true });
});

describe("the Lab board", () => {
  it("is offered only on lessons marked for it, so older lessons are left as they are", async () => {
    const { getLesson } = await import("@/lib/server/vault");
    expect(getLesson("pottery/i/1")!.lesson.board).toBe(false);
    const full = path.join(tmp, "vault", CLAY);
    fs.writeFileSync(full, fs.readFileSync(full, "utf8").replace(/^---\n/, "---\nboard: true\n"));
    expect(getLesson("pottery/i/1")!.lesson.board).toBe(true);
    expect(getLesson("pottery/i/2")!.lesson.board).toBe(false);
  });

  it("is kept in the vault beside its lesson and read back whole", async () => {
    const { boardPath, readBoard, writeBoard } = await import("@/lib/server/board");
    const lesson = { path: CLAY };
    expect(boardPath(lesson)).toBe("03_Courses/Pottery/Module I/Lesson 1 - Clay.excalidraw");
    expect(readBoard(lesson)).toBeNull();
    const scene = JSON.stringify({ type: "excalidraw", version: 2, elements: [{ id: "a", type: "rectangle" }], appState: {}, files: {} });
    writeBoard(lesson, scene);
    expect(readBoard(lesson)).toBe(scene);
    expect(fs.readdirSync(path.join(tmp, "vault/03_Courses/Pottery/Module I")).filter((f) => f.endsWith(".tmp"))).toEqual([]);
    // the board is not mistaken for a lesson
    const { getCourse } = await import("@/lib/server/vault");
    expect(getCourse("pottery")!.modules[0].lessons.map((l) => l.number)).toEqual([1, 2]);
  });

  it("refuses anything that is not a board, and keeps the one it has", async () => {
    const { readBoard, writeBoard } = await import("@/lib/server/board");
    const lesson = { path: CLAY };
    const before = readBoard(lesson);
    expect(() => writeBoard(lesson, "not json")).toThrow(/not a board/);
    expect(() => writeBoard(lesson, JSON.stringify({ type: "other", elements: [] }))).toThrow(/not a board/);
    expect(() => writeBoard(lesson, JSON.stringify({ type: "excalidraw" }))).toThrow(/not a board/);
    expect(readBoard(lesson)).toBe(before);
  });

  it("never loses a drawing to an empty save", async () => {
    const { readBoard, writeBoard, writePicture, picturePath } = await import("@/lib/server/board");
    const lesson = { path: "03_Courses/Pottery/Module I/Lesson 9 - Glaze.md" };
    const full = (end: string) => path.join(tmp, "vault/03_Courses/Pottery/Module I", `Lesson 9 - Glaze.${end}`);
    const scene = (...ids: string[]) => JSON.stringify({ type: "excalidraw", version: 2, elements: ids.map((id) => ({ id, type: "rectangle" })), appState: {}, files: {} });
    const png = (n: number) => Buffer.concat([Buffer.from([0x89]), Buffer.from("PNG\r\n\x1a\n"), Buffer.alloc(n)]);
    writeBoard(lesson, scene("work"));
    writePicture(lesson, png(1));
    writeBoard(lesson, scene());
    writeBoard(lesson, scene()); // a second empty save does not push the drawing out
    expect(fs.readFileSync(full("previous.excalidraw"), "utf8")).toBe(scene("work"));
    // begun again: the picture of the lost board is kept before a new one replaces it
    writeBoard(lesson, scene("new"));
    writePicture(lesson, png(2));
    expect(readBoard(lesson)).toBe(scene("new"));
    expect(fs.readFileSync(full("previous.board.png"))).toEqual(png(1));
    expect(fs.readFileSync(path.join(tmp, "vault", picturePath(lesson)))).toEqual(png(2));
  });

  it("goes out with the vault export", async () => {
    const { exportZip } = await import("@/lib/server/exporter");
    const JSZip = (await import("jszip")).default;
    const zip = await JSZip.loadAsync(await exportZip());
    expect(Object.keys(zip.files)).toContain("University/03_Courses/Pottery/Module I/Lesson 1 - Clay.excalidraw");
  });
});

describe("the Lab board at the Viva Voce", () => {
  it("hands the Examiner the written work, the picture of the board and the photographs on it", async () => {
    const { labEvidence, writeBoard, writePicture, writeSpec, readSpec } = await import("@/lib/server/board");
    const lesson = { path: "03_Courses/Pottery/Module I/Lesson 2 - Fire.md" };
    expect(labEvidence(lesson)).toBeNull();
    writeSpec(lesson.path, { version: 1, sections: (await import("@/lib/board/spec")).normaliseSpec({ sections: [{ kind: "slots", title: "Three facts", items: ["Fact 1"] }, { kind: "photos", title: "The kiln", items: ["Kiln"] }] }).sections });
    expect(readSpec(lesson)!.sections).toHaveLength(2);
    const jpeg = "data:image/jpeg;base64,/9j/AAAA";
    writeBoard(lesson, JSON.stringify({ type: "excalidraw", version: 2, files: { f1: { mimeType: "image/jpeg", dataURL: jpeg } }, elements: [
      { id: "s1", type: "frame", x: 0, y: 0, width: 500, height: 500, customData: { bethel: { s: "s1", own: true } } },
      { id: "s1:slot:0", type: "rectangle", x: 0, y: 0, width: 200, height: 60, frameId: "s1", customData: { bethel: { s: "s1", k: "slot:0", own: true } } },
      { id: "t", type: "text", x: 0, y: 0, width: 9, height: 9, text: "Cone 6 is 1222 °C", containerId: "s1:slot:0", frameId: "s1" },
      { id: "s2:photo:0:0", type: "rectangle", x: 0, y: 600, width: 200, height: 100, frameId: "s2", customData: { bethel: { s: "s2", k: "photo:0:0", own: true } } },
      { id: "i", type: "image", x: 10, y: 610, width: 50, height: 50, frameId: "s2", fileId: "f1" },
      { id: "o", type: "text", x: 900, y: 900, width: 9, height: 9, text: "a note in the margin" },
    ] }));
    expect(() => writePicture(lesson, Buffer.from("not a png"))).toThrow(/not a PNG/);
    writePicture(lesson, Buffer.concat([Buffer.from([0x89]), Buffer.from("PNG\r\n\x1a\n"), Buffer.alloc(8)]));
    expect(() => writePicture(lesson, Buffer.concat([Buffer.from([0x89]), Buffer.from("PNG\r\n\x1a\n")]), "../x")).toThrow(/no such section/);
    writePicture(lesson, Buffer.concat([Buffer.from([0x89]), Buffer.from("PNG\r\n\x1a\n"), Buffer.alloc(8)]), "s1");
    const ev = labEvidence(lesson)!;
    expect(ev.text).toContain("Fact 1: Cone 6 is 1222 °C");
    expect(ev.text).toContain("Kiln: photograph attached");
    expect(ev.text).toContain("a note in the margin");
    expect(ev.images.map((i) => [i.name, i.type])).toEqual([["The whole board", "image/png"], ['What was drawn in "Three facts"', "image/png"], ['Photograph in "The kiln"', "image/jpeg"]]);
  });
});

describe("what a board is given when it opens", () => {
  it("shows earlier work from the Dossier and the Examiner's open blind spot, and reads the plan in rows", async () => {
    const { normaliseSpec, ownPlace } = await import("@/lib/board/spec");
    const { writeBoard, writeSpec } = await import("@/lib/server/board");
    const { dossierNames, openingSpec } = await import("@/lib/server/dossier");
    const { getCourse } = await import("@/lib/server/vault");
    const { layout } = await import("@/lib/board/layout");
    const fire = path.join(tmp, "vault/03_Courses/Pottery/Module I/Lesson 2 - Fire.md");
    if (!/^board: true/m.test(fs.readFileSync(fire, "utf8"))) fs.writeFileSync(fire, fs.readFileSync(fire, "utf8").replace(/^---\n/, "---\nboard: true\n"));
    // Lesson 1 keeps a site on a map and a statement; Lesson 2 brings both in and reviews the blind spot
    writeSpec(CLAY, normaliseSpec({ sections: [
      { kind: "map", title: "The clay pit", lat: 0, lon: 0, pins: 1, keep: "Clay pit" },
      { kind: "statement", title: "Why this clay", keep: "Clay choice" },
    ] }));
    writeBoard({ path: CLAY }, JSON.stringify({ type: "excalidraw", version: 2, files: {}, elements: [
      { id: "s1", type: "frame", x: 0, y: 0, width: 1040, height: 700, customData: { bethel: { s: "s1", kind: "map", own: true, state: { view: { lon: -2.18, lat: 53.0, z: 12 }, pins: [{ lon: -2.2, lat: 53.01, name: "Etruria marl" }] } } } },
      { id: "s2", type: "frame", x: 0, y: 800, width: 460, height: 300, customData: { bethel: { s: "s2", own: true } } },
      { id: "s2:slot:0", type: "rectangle", x: 0, y: 800, width: 200, height: 60, frameId: "s2", customData: { bethel: { s: "s2", k: "slot:0", own: true } } },
      { id: "t", type: "text", x: 0, y: 800, width: 9, height: 9, text: "It fires red and holds a wall.", containerId: "s2:slot:0", frameId: "s2" },
    ] }));
    writeSpec("03_Courses/Pottery/Module I/Lesson 2 - Fire.md", normaliseSpec({ sections: [
      { kind: "statement", title: "Your clay, again", instructions: "Does it survive the fire?", bring: "Clay choice" },
      { kind: "map", title: "Kiln site", lat: 10, lon: 10, widthKm: 500, bring: "Clay pit" },
      { kind: "statement", title: "Blind Spot Review", blindSpot: true },
      { kind: "slots", title: "Nothing kept", bring: "No such thing" },
    ] }));
    expect(dossierNames(getCourse("pottery")!)).toEqual(["Clay pit", "Clay choice"]);
    const spec = openingSpec("pottery/i/2")!;
    const [again, kiln, blind, none] = spec.sections;
    expect(again.given[0].from).toBe("From your Dossier · Clay choice (Module I, Lesson 1)");
    expect(again.given[0].text).toContain("It fires red and holds a wall.");
    // the map opens where the earlier one was pinned, with the pin on it
    expect([kiln.lon, kiln.lat]).toEqual([-2.2, 53.01]);
    expect(kiln.widthKm).toBeGreaterThan(10);
    expect(kiln.widthKm).toBeLessThan(60);
    expect(kiln.startPins).toEqual([{ lon: -2.2, lat: 53.01, name: "Etruria marl" }]);
    expect(blind.given[0].from).toMatch(/^The Examiner/);
    expect(none.given[0].text).toMatch(/Nothing is kept under this name yet/);
    // a map with no place of its own opens on the world; one that was given a place does not
    expect(ownPlace(normaliseSpec({ sections: [{ kind: "map", title: "Yours", lat: 0, lon: 0 }] }).sections[0])).toBe(true);
    expect(ownPlace(kiln)).toBe(false);
    // rows: 1 beside 2, then 3 beside 4 below them; what was given is on the board
    const sk = layout(spec);
    const f = (id: string) => sk.find((e) => e.id === id)! as unknown as { x: number; y: number; height: number };
    expect(f("s2").y).toBe(f("s1").y);
    expect(f("s2").x).toBeGreaterThan(f("s1").x);
    expect(f("s3").y).toBeGreaterThanOrEqual(Math.max(f("s1").y + f("s1").height, f("s2").y + f("s2").height));
    expect(f("s4").y).toBe(f("s3").y);
    expect(sk.some((e) => e.id === "s1:given:0")).toBe(true);
    // and the Examiner is told what the student was shown
    const { boardText } = await import("@/lib/board/extract");
    expect(boardText(spec, { elements: [] })).toContain("Shown to the student (From your Dossier · Clay choice");
  });
});
