import fs from "node:fs";
import path from "node:path";
import { safeVaultPath } from "./paths";
import type { Lesson } from "./vault";
import { type BoardSpec, normaliseSpec } from "../board/spec";
import type { MarksFile } from "../board/marks";
import { boardText, readBoard as readWork, type Scene, type ToDo, toDo } from "../board/extract";
import { tr } from "../i18n";

/* A lesson's Lab board: one Excalidraw scene, kept in the vault beside the lesson file as
   "Lesson N - Title.excalidraw". It exports with the vault and opens in Excalidraw anywhere. */

export const BOARD_MAX_BYTES = 25 * 1024 * 1024; // pasted images live inside the file

export function boardPath(lesson: Pick<Lesson, "path">): string {
  return lesson.path.replace(/\.md$/i, "") + ".excalidraw";
}

export function emptyBoard(): string {
  return JSON.stringify({ type: "excalidraw", version: 2, source: "bethel", elements: [], appState: {}, files: {} });
}

/** The saved scene as JSON text, or null when nothing has been drawn yet. */
export function readBoard(lesson: Pick<Lesson, "path">): string | null {
  const full = safeVaultPath(boardPath(lesson));
  return fs.existsSync(full) ? fs.readFileSync(full, "utf8") : null;
}

/** Check that the text is an Excalidraw scene and save it whole. Throws with a message fit to show. */
export function writeBoard(lesson: Pick<Lesson, "path">, text: string) {
  if (Buffer.byteLength(text, "utf8") > BOARD_MAX_BYTES) throw new Error(tr("This board is too large to save (over 25 MB). Remove or shrink some images."));
  let scene: { type?: unknown; elements?: unknown; files?: unknown };
  try {
    scene = JSON.parse(text);
  } catch {
    throw new Error(tr("That is not a board file."));
  }
  if (!scene || typeof scene !== "object" || scene.type !== "excalidraw" || !Array.isArray(scene.elements)) throw new Error(tr("That is not a board file."));
  const full = safeVaultPath(boardPath(lesson));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  // write beside, then swap: a save cut short never leaves half a board
  keepPrevious(lesson, full, scene.elements.length);
  const tmp = `${full}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text, "utf8");
  fs.renameSync(tmp, full);
}

/** Never lose a drawing to an empty save. A board about to be emptied is kept as "….previous.excalidraw"; and when an
 *  emptied board is begun again, the picture of what was on it is kept as "….previous.board.png". */
function keepPrevious(lesson: Pick<Lesson, "path">, full: string, incoming: number) {
  if (!fs.existsSync(full)) return;
  let had = 0;
  try {
    had = (JSON.parse(fs.readFileSync(full, "utf8")) as { elements?: unknown[] }).elements?.length ?? 0;
  } catch {
    /* unreadable: nothing that could be kept as a board */
  }
  const base = full.replace(/\.excalidraw$/, "");
  if (had && !incoming) fs.copyFileSync(full, `${base}.previous.excalidraw`);
  const picture = safeVaultPath(picturePath(lesson));
  if (!had && incoming && fs.existsSync(picture)) fs.copyFileSync(picture, `${base}.previous.board.png`);
}

/* ---------- the plan: which sections the board has ---------- */

/** Written once, when the lesson is generated: "Lesson N - Title.lab.json", beside the lesson. */
export function specPath(lesson: Pick<Lesson, "path">): string {
  return lesson.path.replace(/\.md$/i, "") + ".lab.json";
}

export function readSpec(lesson: Pick<Lesson, "path">): BoardSpec | null {
  const full = safeVaultPath(specPath(lesson));
  if (!fs.existsSync(full)) return null;
  try {
    const spec = normaliseSpec(JSON.parse(fs.readFileSync(full, "utf8")));
    return spec.sections.length ? spec : null;
  } catch {
    return null;
  }
}

export function writeSpec(path_: string, spec: BoardSpec) {
  const full = safeVaultPath(path_.replace(/\.md$/i, "") + ".lab.json");
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, JSON.stringify(spec, null, 2), "utf8");
}

/* ---------- the Examiner's marks: a layer of their own, never written into the student's board ---------- */

/** "Lesson N - Title.marks.json", beside the board. */
export function marksPath(lesson: Pick<Lesson, "path">): string {
  return lesson.path.replace(/\.md$/i, "") + ".marks.json";
}

export function readMarks(lesson: Pick<Lesson, "path">): MarksFile | null {
  try {
    const f = JSON.parse(fs.readFileSync(safeVaultPath(marksPath(lesson)), "utf8")) as MarksFile | null;
    if (!f || f.version !== 1 || typeof f.viva !== "string" || !Array.isArray(f.marks) || !Array.isArray(f.tally)) return null;
    // a file edited by hand, or cut short, must not bring the board down: keep only marks and lines that are whole
    const pens = ["green", "red", "blue"];
    const marks = f.marks.filter((m) => m && typeof m === "object" && typeof m.section === "string" && ["section", "done", "item"].includes(m.where) && Number.isInteger(m.item) && Number.isInteger(m.column) && pens.includes(m.pen) && ["tick", "cross", "circle", "none"].includes(m.sign) && typeof m.text === "string");
    const tally = f.tally.filter((t) => t && typeof t === "object" && typeof t.title === "string" && typeof t.finding === "string" && pens.includes(t.pen));
    return { ...f, marks, tally };
  } catch {
    return null; // none yet, or not readable
  }
}

export function writeMarks(lesson: Pick<Lesson, "path">, file: MarksFile) {
  const full = safeVaultPath(marksPath(lesson));
  fs.mkdirSync(path.dirname(full), { recursive: true });
  const tmp = `${full}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(file, null, 2), "utf8");
  fs.renameSync(tmp, full);
}

export function clearMarks(lesson: Pick<Lesson, "path">) {
  fs.rmSync(safeVaultPath(marksPath(lesson)), { force: true });
}

/* ---------- a picture of the board, for the Examiner ---------- */

/** The whole board, or with `section` one map, drawing or figure on it, large enough to read. */
export function picturePath(lesson: Pick<Lesson, "path">, section = ""): string {
  return `${lesson.path.replace(/\.md$/i, "")}.board${section && `.${section}`}.png`;
}

export function writePicture(lesson: Pick<Lesson, "path">, png: Buffer, section = "") {
  if (section && !/^s\d{1,2}$/.test(section)) throw new Error(tr("There is no such section."));
  if (png.length > 12 * 1024 * 1024) throw new Error(tr("That picture is too large."));
  if (png.subarray(1, 4).toString("latin1") !== "PNG") throw new Error(tr("That is not a PNG picture."));
  fs.writeFileSync(safeVaultPath(picturePath(lesson, section)), png);
}

export type LabEvidence = { text: string; images: { name: string; type: "image/png" | "image/jpeg" | "image/gif" | "image/webp"; data: string }[] };

/** Everything the student did on the board, for the Viva: the written work section by section, a picture of the
 *  whole board, and the photographs dropped on it. Null when the lesson has no board or nothing is on it. */
export function labEvidence(lesson: Pick<Lesson, "path">): LabEvidence | null {
  const raw = readBoard(lesson);
  if (!raw) return null;
  let scene: Scene;
  try {
    scene = JSON.parse(raw);
  } catch {
    return null;
  }
  const spec = readSpec(lesson) || { version: 1 as const, sections: [] };
  const images: LabEvidence["images"] = [];
  const pic = safeVaultPath(picturePath(lesson));
  if (fs.existsSync(pic)) images.push({ name: "The whole board", type: "image/png", data: fs.readFileSync(pic).toString("base64") });
  const work = readWork(spec, scene);
  // everything on the board goes along; the limits are only what one request to Claude can carry
  let room = 20 * 1024 * 1024 - (images[0]?.data.length || 0);
  let left = 60;
  let kept = 0;
  const add = (im: LabEvidence["images"][number]) => {
    if (left <= 0 || im.data.length > room) return void kept++;
    left--;
    room -= im.data.length;
    images.push(im);
  };
  for (const w of work) {
    const own = safeVaultPath(picturePath(lesson, w.section.id));
    if (!w.empty && fs.existsSync(own)) add({ name: `${w.section.kind === "map" ? "The map" : "What was drawn"} in "${w.section.title}"`, type: "image/png", data: fs.readFileSync(own).toString("base64") });
    for (const [i, id] of w.photos.entries()) {
      const f = scene.files?.[id];
      const m = f?.dataURL.match(/^data:(image\/(?:png|jpeg|gif|webp));base64,(.+)$/);
      if (!m) continue;
      add({ name: `Photograph ${w.photos.length > 1 ? `${i + 1} of ${w.photos.length} ` : ""}in "${w.section.title}"`, type: m[1] as LabEvidence["images"][number]["type"], data: m[2] });
    }
  }
  const loose = (scene.elements || []).filter((e) => !e.isDeleted && e.type === "text" && !e.frameId && !e.containerId && (e.originalText ?? e.text ?? "").trim()).map((e) => (e.originalText ?? e.text ?? "").trim());
  const text = [spec.sections.length ? boardText(spec, scene) : "", kept ? `(${kept} more picture${kept === 1 ? "" : "s"} on the board could not be sent along.)` : "", loose.length ? `<written_outside_the_sections>\n${loose.join("\n")}\n</written_outside_the_sections>` : ""].filter(Boolean).join("\n");
  if (!text && !images.length) return null;
  return { text, images };
}

/** Is everything on the lesson's board done, so that the Viva Voce may begin? */
export function boardComplete(lesson: Pick<Lesson, "path">): boolean {
  try {
    return !toDo(readSpec(lesson), JSON.parse(readBoard(lesson) || "{}") as Scene).length;
  } catch {
    return false;
  }
}

/** What is still to do on the lesson's board, section by section. A board never opened has everything to do. */
export function boardToDo(lesson: Pick<Lesson, "path">): ToDo {
  let scene: Scene;
  try {
    scene = JSON.parse(readBoard(lesson) || "{}") as Scene;
  } catch {
    throw new Error(tr("The board could not be read.")); // never told to the Examiner as work not done
  }
  return toDo(readSpec(lesson), scene);
}
