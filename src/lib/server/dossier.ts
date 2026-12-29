import { allEvents } from "./events";
import { examinerRecord } from "./memory";
import { type Course, getLesson, type Lesson } from "./vault";
import { readBoard, readSpec } from "./board";
import { readBoard as readWork, type Scene, sectionState } from "../board/extract";
import { kmPerPx } from "../board/geo";
import { WIDE } from "../board/layout";
import type { BoardSpec, Section } from "../board/spec";

/* What a board is given when it is opened, beyond the plan the generator wrote:
   - the Dossier: work a student kept in an earlier Lab (a section with `keep`) is shown wherever a later
     Lab asks for it by the same name (`bring`). A map that brings a map opens on the same ground, pins and all.
   - the Examiner's open blind spots, in a section that asks for them (`blindSpot`).
   Nothing here is written to disk: it is worked out from the boards and Viva notes as they stand. */

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n).trimEnd() + " …" : t);

/** Lessons of the course that come before this one and have a board, nearest first. */
function earlier(course: Course, lesson: Lesson): { lesson: Lesson; from: string }[] {
  const out: { lesson: Lesson; from: string }[] = [];
  for (const m of course.modules)
    for (const l of m.lessons) {
      if (l.id === lesson.id) return out.reverse();
      if (l.board) out.push({ lesson: l, from: `Module ${m.numeral}, Lesson ${l.number}` });
    }
  return out.reverse();
}

/** The names under which earlier Labs of this course keep work, for the generator to draw on. */
export function dossierNames(course: Course): string[] {
  const names = new Set<string>();
  for (const m of course.modules) for (const l of m.lessons) if (l.board) for (const s of readSpec(l)?.sections || []) if (s.keep) names.add(s.keep);
  return [...names];
}

function bring(target: Section, course: Course, lesson: Lesson) {
  for (const e of earlier(course, lesson)) {
    const spec = readSpec(e.lesson);
    const kept = spec?.sections.find((s) => s.keep && same(s.keep, target.bring));
    if (!spec || !kept) continue;
    const raw = readBoard(e.lesson);
    if (!raw) continue;
    let scene: Scene;
    try {
      scene = JSON.parse(raw);
    } catch {
      continue;
    }
    const work = readWork(spec, scene).find((w) => w.section.id === kept.id);
    if (!work || work.empty) continue;
    const onMap = target.kind === "map" && kept.kind === "map";
    // a map laid on a map needs no retelling: the ground and the pins are there to see
    target.given.push({ from: `From your Dossier · ${kept.keep} (${e.from})`, text: onMap ? "This map opens on the same ground, with the pins you placed there." : clip(work.lines.join("\n"), 1400) });
    if (onMap) {
      const st = sectionState(scene, kept.id);
      const pins = st.pins || [];
      const at = pins[0] || st.view;
      if (at) {
        target.lon = at.lon;
        target.lat = at.lat;
        if (st.view) target.widthKm = Math.max(0.5, kmPerPx(at.lat, st.view.z) * (WIDE - 32));
        target.startPins = pins.slice(0, 12).map((p) => ({ lon: p.lon, lat: p.lat, name: p.name || "" }));
      }
    }
    return;
  }
  target.given.push({ from: `From your Dossier · ${target.bring}`, text: "Nothing is kept under this name yet. Finish the earlier Lab that makes it, or set it down again here." });
}

/** The plan of a lesson's board as it should open today. */
export function openingSpec(lessonId: string): BoardSpec | null {
  const found = getLesson(lessonId);
  if (!found) return null;
  const spec = readSpec(found.lesson);
  if (!spec) return null;
  for (const s of spec.sections) if (s.bring) bring(s, found.course, found.lesson);
  if (spec.sections.some((s) => s.blindSpot)) {
    const open = examinerRecord(found.course, allEvents(), 3).open.filter((b) => b.lesson !== found.lesson.id);
    for (const s of spec.sections) {
      if (!s.blindSpot) continue;
      if (open.length) for (const b of open) s.given.push({ from: `Your open blind spot · ${b.from}`, text: clip(`${b.title}\n${b.body}`.replace(/\n{2,}/g, "\n"), 900) });
      else s.given.push({ from: "Your record", text: "No blind spot of yours is open. Answer the question as it is asked above." });
    }
  }
  return spec;
}
