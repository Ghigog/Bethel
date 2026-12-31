import type { BoardSpec, Section, SectionState, Tag } from "./spec";
import { clock, isCheck, words } from "./spec";
import { niceCoord } from "./geo";
import { itemCount } from "./marks";
import { homes, isCopy, within } from "./mend";
import { msg, tr, trn } from "../i18n";

/* Reads the student's work back out of a saved board, section by section, as plain text for the Examiner.
   Works on the board file's JSON alone, so the server can do it without a browser. */

type El = { id: string; angle?: number; type: string; isDeleted?: boolean; text?: string; originalText?: string; containerId?: string | null; frameId?: string | null; fileId?: string | null; locked?: boolean; x: number; y: number; width: number; height: number; customData?: { bethel?: Tag & { name?: string } }; startBinding?: { elementId: string } | null; endBinding?: { elementId: string } | null };
export type Scene = { elements?: El[]; files?: Record<string, { mimeType: string; dataURL: string }> };

const tagOf2 = (e?: El) => e?.customData?.bethel;
const textOf = (e: El) => (e.originalText ?? e.text ?? "").trim();

export function sectionState(scene: Scene, id: string): SectionState {
  return scene.elements?.find((e) => e.id === id && e.type === "frame" && !e.isDeleted)?.customData?.bethel?.state || {};
}

/** One thing not done yet: the key of the element to point at on the board, and its name. */
export type Gap = { key: string; name: string };
/** `missing` says what is still to do in the section, in a few words each; nothing there means it is complete.
 *  `gaps` are the same things one by one, as far as each has a place of its own. */
export type SectionWork = { section: Section; lines: string[]; photos: string[]; empty: boolean; missing: string[]; gaps: Gap[] };

/** One entry per section: what the student put there. `photos` are file ids of photographs dropped on its slots. */
export function readBoard(spec: BoardSpec, scene: Scene): SectionWork[] {
  const els = (scene.elements || []).filter((e) => !e.isDeleted);
  const byId = new Map(els.map((e) => [e.id, e]));
  // text typed into a box is bound to it
  const inside = new Map<string, string>();
  // (Bethel's own labels are bound to their boxes too; those are not the student's)
  for (const e of els) if (e.type === "text" && e.containerId && textOf(e) && !e.customData?.bethel?.own) inside.set(e.containerId, textOf(e));
  // where a box should be, for one that has gone from the board: the answer standing there still counts
  const home = homes(spec, els);

  return spec.sections.map((s) => {
    const st = sectionState(scene, s.id);
    const mine = els.filter((e) => e.frameId === s.id);
    const own = (e: El) => e.customData?.bethel?.own === true;
    const lines: string[] = [];
    const photos: string[] = [];
    const used = new Set<string>();
    let wrote = false;
    const missing: string[] = [];
    const gaps: Gap[] = [];
    const lacks = (n: number, one: string, many: string) => n > 0 && missing.push(trn(n, one, many));
    const blank = (g: { text: string; images: El[] }) => !g.text && !g.images.length;
    // what sits in a given place: text typed into it, or loose text and pictures laid over it
    const at = (key: string): { text: string; images: El[] } => {
      const id = `${s.id}:${key}`;
      const box = byId.get(id) || home.get(id);
      if (!box) return { text: "", images: [] };
      const over = els.filter((e) => (e.type === "text" || e.type === "image") && (!e.frameId || e.frameId === s.id) && !own(e) && !used.has(e.id) && e.containerId !== id && within(e, box));
      // (words in a pasted copy of a box, or in one that is gone, are seen here as well)
      const loose = over.filter((e) => e.type === "text" && (!e.containerId || !byId.has(e.containerId) || isCopy(byId.get(e.containerId)))).map(textOf).filter(Boolean);
      const images = over.filter((e) => e.type === "image" && e.fileId);
      over.forEach((e) => used.add(e.id));
      const text = [inside.get(id) || "", ...loose].filter(Boolean).join(" / ");
      if (text || images.length) wrote = true;
      return { text, images };
    };
    let unshot = 0;
    const shot = (key: string, name: string): string => {
      const got = at(key).images;
      got.forEach((e) => photos.push(e.fileId!));
      if (!got.length) {
        unshot++;
        gaps.push({ key, name });
      }
      return got.length > 1 ? `${got.length} photographs attached` : got.length ? "photograph attached" : "no photograph";
    };

    switch (s.kind) {
      case "checklist": {
        s.items.forEach((item, i) => lines.push(`[${st.ticks?.[i] ? "x" : " "}] ${item}`));
        const note = at("slot:0").text;
        if (note) lines.push(`Note: ${note}`);
        // something that could not be got, and said so, does not hold the student up
        else {
          s.items.forEach((item, i) => !st.ticks?.[i] && gaps.push({ key: `check:${i}`, name: item }));
          lacks(gaps.length, msg("an item to tick"), msg("{n} items to tick"));
        }
        break;
      }
      case "slots":
      case "excerpt": {
        const check = (item: string) => s.kind === "slots" && isCheck(item);
        const left = s.items.filter((item, i) => {
          const got = at(`slot:${i}`);
          lines.push(`${item}: ${got.text || (got.images.length ? "a picture" : check(item) ? "(checkbox not ticked)" : "(empty)")}`);
          if (blank(got)) gaps.push({ key: `slot:${i}`, name: item });
          return blank(got);
        });
        lacks(left.filter((item) => !check(item)).length, msg("a box to fill"), msg("{n} boxes to fill"));
        lacks(left.filter(check).length, msg("a checkbox to tick"), msg("{n} checkboxes to tick"));
        break;
      }
      case "prediction": {
        const t = at("slot:0").text;
        if (!st.locked) {
          missing.push(t ? tr("a prediction to lock") : tr("a prediction to write and lock"));
          gaps.push({ key: "slot:0", name: "" });
        }
        lines.push(t ? `${t}${st.locked ? ` (locked ${st.locked.slice(0, 16).replace("T", " ")} UTC, before the work began)` : " (never locked, so it may have been written after the result was known)"}` : "(empty)");
        break;
      }
      case "statement": {
        const t = at("slot:0").text;
        if (!t) {
          missing.push(tr("a statement to write"));
          gaps.push({ key: "slot:0", name: "" });
        }
        lines.push(t ? `${t}\n(${words(t)} words${s.words ? `, limit ${s.words}` : ""})` : "(empty)");
        break;
      }
      case "writing": {
        const t = (st.text || "").trim();
        if (!t) {
          missing.push(tr("a page to write"));
          gaps.push({ key: "page", name: "" });
        }
        lines.push(t ? `${t}\n(${words(t)} words${s.words ? `, limit ${s.words}` : ""})` : "(empty)");
        break;
      }
      case "table": {
        lines.push(`| ${[s.rows.some(Boolean) ? "" : null, ...s.columns].filter((x) => x !== null).join(" | ")} |`);
        // beside other cells, a checkbox left alone is an answer ("no"); where there is nothing but checkboxes, they are the work
        const checks = s.columns.map(isCheck);
        const optional = checks.every(Boolean) ? 0 : checks.filter(Boolean).length;
        const empty = s.rows.map((r, i) => {
          const cells = s.columns.map((_, j) => at(`cell:${i}:${j}`));
          const begun = !cells.every(blank);
          lines.push(`| ${[s.rows.some(Boolean) ? r : null, ...cells.map((c, j) => c.text || (begun && checks[j] && blank(c) ? "not ticked" : ""))].filter((x) => x !== null).join(" | ")} |`);
          const left = s.columns.flatMap((c, j) => (blank(cells[j]) && !(optional && checks[j]) ? [{ key: `cell:${i}:${j}`, name: `${r || `Row ${i + 1}`} · ${c}` }] : []));
          return { begun, left };
        });
        // rows with names are all asked for; of nameless ones, the student uses as many as there is something to say
        const used = empty.filter((e, i) => s.rows[i] || e.begun);
        gaps.push(...(used.length ? used.flatMap((e) => e.left) : empty[0]?.left || []));
        const todo = gaps.length;
        if (checks.every(Boolean)) lacks(todo, msg("a checkbox to tick"), msg("{n} checkboxes to tick"));
        else lacks(todo, msg("a cell to fill"), msg("{n} cells to fill"));
        break;
      }
      case "trials": {
        let unsaid = 0;
        s.items.forEach((item, i) => {
          const t = st.timers?.[i];
          const time = !s.timer ? "" : t?.ms != null ? `stopwatch stopped at ${clock(t.ms)}` : t?.start ? "stopwatch still running" : "stopwatch never started";
          const shots = s.photos.map((p, j) => `${p}: ${shot(`photo:${i}:${j}`, `${item} · ${p}`)}`);
          const note = at(`note:${i}`);
          if (s.timer && t?.ms == null) gaps.push({ key: `time:${i}`, name: tr("{item} · time", { item }) });
          if (blank(note)) {
            unsaid++;
            gaps.push({ key: `note:${i}`, name: tr("{item} · what you saw", { item }) });
          }
          lines.push(`${item}: ${[time, ...shots, `note: ${note.text || "(none)"}`].filter(Boolean).join("; ")}`);
        });
        if (s.timer) lacks(s.items.filter((_, i) => st.timers?.[i]?.ms == null).length, msg("a time to take"), msg("{n} times to take"));
        lacks(unshot, msg("a photo to add"), msg("{n} photos to add"));
        lacks(unsaid, msg("a note to write"), msg("{n} notes to write"));
        break;
      }
      case "photos":
        s.items.forEach((item, j) => lines.push(`${item}: ${shot(`photo:0:${j}`, item)}`));
        lacks(unshot, msg("a photo to add"), msg("{n} photos to add"));
        break;
      case "map":
        (st.pins || []).forEach((p, i) => lines.push(`Pin ${i + 1}${p.name ? ` "${p.name}"` : ""}: ${niceCoord(p.lon, p.lat)}`));
        if (s.pins && !(st.pins || []).length) lines.push("No pin placed.");
        if (s.pins > (st.pins || []).length) gaps.push({ key: "area", name: "" });
        lacks(s.pins - (st.pins || []).length, msg("a place to pin"), msg("{n} places to pin"));
        break;
      default:
        break;
    }

    // whatever else the student wrote, drew or moved inside the frame
    const rest = mine.filter((e) => !own(e) && !used.has(e.id));
    const label = (e: El) => inside.get(e.id) || (e.type === "text" ? textOf(e) : "") || e.customData?.bethel?.name || "";
    if (s.kind === "cards") {
      const cards = rest.filter((e) => e.type === "rectangle" || e.type === "ellipse" || e.type === "diamond").filter((e) => label(e));
      // read them in the order they were laid out, left to right and top to bottom
      cards.sort((a, b) => (Math.abs(a.y - b.y) > 60 ? a.y - b.y : a.x - b.x));
      if (cards.length) lines.push(`Cards as laid out: ${cards.map((e) => `[${label(e)}]`).join(" ")}`);
      const joins = rest.filter((e) => e.type === "arrow" && e.startBinding && e.endBinding).map((e) => [byId.get(e.startBinding!.elementId), byId.get(e.endBinding!.elementId), inside.get(e.id)] as const).filter(([a, b]) => a && b && label(a) && label(b));
      joins.forEach(([a, b, why]) => lines.push(`[${label(a!)}] → [${label(b!)}]${why ? ` (${why})` : ""}`));
    }
    if (s.kind === "figure") {
      const pieces = rest.filter((e) => e.customData?.bethel?.k?.startsWith("piece:") && e.customData.bethel.name);
      pieces.forEach((e) => {
        const home = (e.customData!.bethel as { home?: number[] }).home;
        const angle = (((Math.round((((e as El & { angle?: number }).angle || 0) * 180) / Math.PI) % 360) + 360) % 360);
        const shifted = !!home && Math.hypot(e.x - home[0], e.y - home[1]) > 8;
        if (angle || shifted) lines.push(`Piece "${e.customData!.bethel!.name}": ${[shifted ? "moved" : "", angle ? `turned ${angle}° clockwise` : ""].filter(Boolean).join(" and ")}`);
      });
      if (pieces.length && !lines.some((l) => l.startsWith("Piece "))) lines.push("No piece has been moved or turned.");
    }
    const loose = rest.filter((e) => e.type === "text" && !e.containerId && textOf(e)).map((e) => {
      const layer = e.customData?.bethel?.layer;
      return `${s.kind === "map" && layer != null && layer >= 0 && s.layers[layer] ? `[${s.layers[layer].name}] ` : ""}${textOf(e)}`;
    });
    if (s.kind !== "cards" && loose.length) lines.push(`Labels and notes written here: ${loose.map((t) => `"${t}"`).join(", ")}`);
    const marks = rest.filter((e) => ["freedraw", "line", "arrow", "ellipse", "rectangle", "diamond"].includes(e.type) && !e.customData?.bethel?.k?.startsWith("piece:") && !e.customData?.bethel?.k?.startsWith("card:"));
    if (s.kind === "map" && s.layers.length) {
      s.layers.forEach((l, i) => {
        const n = marks.filter((e) => e.customData?.bethel?.layer === i).length;
        lines.push(`Layer "${l.name}": ${n ? `${n} mark${n === 1 ? "" : "s"} drawn` : "nothing drawn"}`);
      });
    } else if (["drawing", "figure", "map", "excerpt"].includes(s.kind) && marks.length) lines.push(`${marks.length} mark${marks.length === 1 ? "" : "s"} drawn (see the picture of the board).`);
    rest.filter((e) => e.type === "image" && e.fileId && !photos.includes(e.fileId)).forEach((e) => photos.push(e.fileId!));

    // furniture the student may move but did not make: a card or piece counts once it is changed
    const given = (e: El) => /^(piece|card):/.test(tagOf2(e)?.k || "") || (!!e.containerId && /^(piece|card):/.test(tagOf2(byId.get(e.containerId))?.k || ""));
    const changed = s.kind === "cards" ? rest.some((e) => given(e) && e.type !== "text" && !!label(e) && !s.items.includes(label(e))) : lines.some((l) => l.startsWith("Piece "));
    const begun = wrote || changed || photos.length > 0 || rest.some((e) => !given(e)) || !!(st.ticks?.some(Boolean) || st.text?.trim() || st.timers?.some(Boolean) || (st.pins?.length || 0) > s.startPins.length);
    const empty = !begun;
    // sections that are drawn or arranged have no parts to count: something of the student's must be there
    if (empty && (s.kind === "drawing" || (s.kind === "map" && !s.pins))) missing.push(tr("something to draw"));
    if (empty && (s.kind === "figure" || s.kind === "cards")) missing.push(tr("pieces to arrange"));
    if (missing.length && !gaps.length) gaps.push({ key: "area", name: "" });
    return { section: s, lines, photos, empty, missing, gaps };
  });
}

/** The student's lines with the numbers the Examiner marks them by: rows, columns and items, all from 1. */
function numbered(w: SectionWork): { key: string; lines: string[] } {
  const s = w.section;
  const names = (list: string[]) => list.map((x, i) => `${i + 1} "${x}"`).join(", ");
  // cards and pieces are not listed one to a line, so their numbers are given apart
  if (s.kind === "cards" || s.kind === "figure") return { key: s.items.length ? `Items by number: ${names(s.items)}\n` : "", lines: w.lines };
  const head = s.kind === "table" ? 1 : 0;
  const n = itemCount(s);
  return {
    key: s.kind === "table" ? `Columns by number: ${names(s.columns)}\n` : "",
    lines: w.lines.map((l, i) => (i >= head && i < head + n ? `${head ? "Row " : ""}${i - head + 1}. ${l}` : l)),
  };
}

/** The whole board as text, for the Examiner. */
export function boardText(spec: BoardSpec, scene: Scene): string {
  return readBoard(spec, scene)
    .map((w, i) => {
      const head = `<section number="${i + 1}" kind="${w.section.kind}" title="${w.section.title.replace(/"/g, "'")}">`;
      const asked = (w.section.instructions ? `Asked: ${w.section.instructions}\n` : "") + w.section.given.map((g) => `Shown to the student (${g.from}): ${g.text}\n`).join("");
      const { key, lines } = numbered(w);
      const did = w.section.kind === "instruction" ? "" : `${key}Student's work:\n${lines.length ? lines.join("\n") : "(nothing)"}\n`;
      const kpi = w.section.success.length ? `KPI items to be met here (shown to the student as "Done when"; whether the work meets them is yours to judge):\n${w.section.success.map((k) => `- ${k}`).join("\n")}\n` : "";
      return `${head}\n${asked}${did}${kpi}</section>`;
    })
    .join("\n");
}

/** The names of what is missing, or nothing when there are more than can be read at a glance. */
export function gapNames(gaps: Gap[], most = 3): string {
  const names = gaps.map((g) => g.name).filter(Boolean);
  return names.length > most ? "" : names.join("; ");
}

/** What still stands between the student and the Viva Voce: each unfinished section, with what it lacks. Empty when all is done. */
export type ToDo = { id: string; title: string; what: string[]; names?: string }[];
export function toDo(spec: BoardSpec | null, scene: Scene): ToDo {
  if (!spec?.sections.length) return (scene.elements || []).some((e) => !e.isDeleted) ? [] : [{ id: "", title: tr("The board"), what: [tr("your work")] }];
  return readBoard(spec, scene).flatMap((w, i) => (w.missing.length ? [{ id: w.section.id, title: `${i + 1} · ${w.section.title}`, what: w.missing, names: gapNames(w.gaps) }] : []));
}
