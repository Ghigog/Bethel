"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CaptureUpdateAction, Excalidraw, exportToBlob, exportToCanvas, exportToSvg, getCommonBounds, getSceneVersion, newElementWith, serializeAsJSON } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import type { BoardNotes, CanvasProps } from "./Board";
import type { BoardSpec, Section } from "@/lib/board/spec";
import { readBoard, toDo } from "@/lib/board/extract";
import { layout, ROW, type Sk } from "@/lib/board/layout";
import { mend } from "@/lib/board/mend";
import type { MarksFile, Placed } from "@/lib/board/marks";
import { type MapActions, type MapMode, OnBoard, Sections } from "./board/OnBoard";
import { MarkLayer, marksBounds, marksForPicture, paintMarks } from "./board/MarkLayer";
import type { Marking } from "./board/MarkingPen";
import { type Slide, Slides } from "./board/Slides";
import { COLOURS, shortName } from "@/lib/professor";
import type { Box } from "@/lib/board/slides";
import type { At } from "@/lib/times";
import { Teacher, Transcript } from "./board/Teacher";
import { lectureId, lectureSlides, useLecture } from "./board/useLecture";
import type { Lecture } from "@/lib/lecture/lecture";
import { ReportButton } from "./ReportProblem";
import { noteSlip } from "@/lib/client/slips";
import { credit, loadStyle, mapPicture, MapWindow, Z_MAX, Z_MIN } from "./board/MapWindow";
import { type Api, byId, type El, getState, live, make, mapArea, addPin, marksOf, fitWritten, holdPlaces, letWrite, measure, retext, settleTyped, showView, tagNewMarks, tagOf } from "./board/scene";
import { tr, uiLanguage } from "@/lib/i18n";

type Initial = NonNullable<React.ComponentProps<typeof Excalidraw>["initialData"]>;
/** What is on the board, as last seen while it was open. */
type Snapshot = { elements: ReturnType<Api["getSceneElementsIncludingDeleted"]>; appState: ReturnType<Api["getAppState"]>; files: ReturnType<Api["getFiles"]> };
type Saved = "saved" | "unsaved" | "saving" | "failed";

const NO_PLAN: BoardSpec = { version: 1, sections: [] };
/** Sections whose work is in what was drawn, and so go to the Examiner as pictures too. */
const PICTURED: Section["kind"][] = ["map", "drawing", "figure", "cards", "excerpt"];
const SAVE_AFTER_MS = 1500;
const PICTURE_EVERY_MS = 45000;
const MARKS_KEY = "bethel:marks";

/** Lay a new board out from its plan: Bethel's furniture, ready for the student. */
/** HTML as the words it shows, a line for each block. */
function plain(html: string): string {
  const d = document.createElement("div");
  d.innerHTML = html.replace(/<\/(p|li|h\d|div|blockquote)>/g, "$&\n");
  return (d.textContent || "").replace(/\n{2,}/g, "\n").trim();
}

function furnish(spec: BoardSpec, notes: BoardNotes | null): El[] {
  // room for the warnings pinned in a section, measured on their plain words
  const pinned: Record<string, string[]> = {};
  for (const t of notes?.troubles || []) (pinned[t.section] ||= []).push(`${t.title}\n${plain(t.html)}`);
  // on a phone one section sits under another, so the board reads straight down
  const sk = layout(spec, (t, size, w) => Math.ceil(measure(t, size, w) * 1.08), window.innerWidth <= 760 ? 0 : ROW, pinned);
  const plan = new Map(sk.map((e) => [e.id, e]));
  const frameOf = new Map<string, string>();
  for (const e of sk) if (e.type === "frame") for (const c of e.children as string[]) frameOf.set(c, e.id);
  return finish(sk, plan, frameOf);
}

/** Planned furniture as Excalidraw's own elements. */
function finish(sk: Sk[], plan: Map<string, Sk>, frameOf: Map<string, string>): El[] {
  return make(sk).map((e) => {
    const p = plan.get(e.id) || (e.containerId ? plan.get(e.containerId) : undefined);
    if (!p) return e;
    const own = e.id === p.id;
    let next = e;
    // Excalidraw sizes a frame around its children and leaves loose text unwrapped: put both as planned
    if (own && e.type === "frame") next = newElementWith(e, { x: p.x as number, y: p.y as number, width: p.width as number, height: p.height as number });
    if (own && e.type === "text" && typeof p.width === "number") next = retext(e, p.text as string, p.width);
    const frameId = frameOf.get(p.id) ?? null;
    return newElementWith(next, { locked: !!p.locked || isPlace(e.id, p), frameId: e.type === "frame" ? null : frameId, customData: own ? (p.customData as Record<string, unknown>) : { bethel: { s: (p.customData as { bethel: { s: string } }).bethel.s, own: !!p.locked } } });
  });
}

/** A place to write or put a photograph in: fixed to the board. (Its words are the student's; see letWrite for how they get in.) */
const isPlace = (id: string, p: Sk) => id === p.id && p.type === "rectangle" && /^(slot|cell|note|photo):/.test((p.customData as { bethel?: { k?: string } })?.bethel?.k || "");

/** Put back the boxes that were moved, copied over or deleted before they were fixed, with the student's words in them. */
function mendBoard(api: Api, spec: BoardSpec) {
  const { change, add } = mend(spec, live(api));
  if (!change.size && !add.length) return;
  const plan = new Map(layout(spec).map((e) => [e.id, e]));
  const drawn = add.flatMap(({ id, place, boundElements }) => {
    const p = plan.get(id);
    return p ? finish([p], plan, new Map([[id, id.split(":")[0]]])).filter((e) => e.id === id).map((e) => newElementWith(e, { ...place, boundElements })) : [];
  });
  const next = live(api).flatMap((e) => {
    const c = change.get(e.id);
    if (c === null) return [];
    if (!c) return [e];
    const { middle, ...to } = c;
    return [newElementWith(e, { ...to, ...(middle ? { frameId: to.containerId!.split(":")[0], textAlign: "center", verticalAlign: "middle", customData: { ...e.customData, bethel: { s: to.containerId!.split(":")[0] } } } : {}) } as Partial<El>)];
  });
  // a box drawn again goes over the furniture it stands on (a trial's card, a table's headings) and under all the student wrote
  for (const box of drawn) {
    const under = next.findLastIndex((e) => e.type === "rectangle" && e.frameId === box.frameId && tagOf(e)?.own && /^(card|head|row|do|given)\b/.test(tagOf(e)?.k || "") && !!e.locked);
    next.splice(under + 1, 0, box);
  }
  api.updateScene({ elements: next, captureUpdate: CaptureUpdateAction.NEVER });
}

export default function BoardCanvas({ lessonId, by, fileName, title, kicker, exercise, notes, back, reading, unread, teach, panel, setPanel, door, setTodo, hand, marks, tally, setMarks, held }: CanvasProps) {
  const url = `/api/board/${lessonId}`;
  const [menu, setMenu] = useState(false);
  const [format, setFormat] = useState<"png" | "svg" | "excalidraw">("png");
  const [initial, setInitial] = useState<Initial | null>(null);
  const [spec, setSpec] = useState<BoardSpec | null>(null);
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<Saved>("saved");
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [api, setApi] = useState<Api | null>(null);
  const [rev, setRev] = useState(0);
  const [mapMode, setMapMode] = useState<MapMode>(null);
  const [pointed, setPointed] = useState<string | null>(null);
  // the board is looked at a section at a time: from the Briefing the first time, and after that from where the student left off
  const before = notes?.briefing ? "briefing" : !notes && exercise ? "exercise" : null;
  const slideKey = `bethel:slide:${lessonId}`;
  const [slide, setSlide] = useState<Slide>(() => ({ id: window.localStorage.getItem(slideKey) || before || "s1" }));
  const go = useCallback(
    (id: string | null, slow = false, on?: Box) => {
      setSlide({ id, slow, on });
      const lesson = lectureSlides(id);
      if (id) window.localStorage.setItem(slideKey, lesson ? lectureId([lesson[0]]) : id);
    },
    [slideKey],
  );
  const [arrived, setArrived] = useState(false);
  // a lecture that comes while the student is at work does not take the board from under their hand
  const came = () => {
    if (atFirst.current.unread && slide.id === (before || "s1")) go(lectureId([1]));
    else setArrived(true);
  };
  const { teacher, setLecture, pick, prepare, preparing, error: lectureErr, setError } = useLecture({ lessonId, api, ready: !!initial && !!spec, held: !!held, go, came });
  // (one that failed before this page was opened comes with the board, not from a request)
  useEffect(() => { if (lectureErr) noteSlip(lectureErr, `/api/lecture/${lessonId}`); }, [lectureErr, lessonId]);
  const [script, setScript] = useState(false);
  const router = useRouter();
  // the lesson counts as read once it has been heard, or read, to its end (the hand-in records it too)
  const counted = useRef(!unread);
  const read = useCallback(() => {
    if (counted.current) return;
    counted.current = true;
    fetch(`/api/lessons/${lessonId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: '{"step":"read"}' })
      .then((r) => (r.ok ? router.refresh() : Promise.reject()))
      .catch(() => (counted.current = false));
  }, [lessonId, router]);
  const over = teacher?.player.phase === "over";
  useEffect(() => {
    if (over) read();
  }, [over, read]);
  // how the lesson stood when it was opened decides what happens as it opens
  const atFirst = useRef({ unread, teach: teach && !held });
  const teacherRef = useRef(teacher);
  teacherRef.current = teacher;
  const host = useRef<HTMLDivElement>(null);
  // what the server holds, as a fingerprint of the scene; a change that leaves it alone is not saved again
  const kept = useRef<string | null>(null);
  // Excalidraw empties its scene as it closes, before the last save below runs: saves read this, never the live scene
  const snap = useRef<Snapshot | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const revTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const busy = useRef(false);
  const pictured = useRef(0);
  const fresh = useRef(false);
  const seenRef = useRef("");
  const maps = useMemo(() => (spec?.sections || []).filter((s) => s.kind === "map"), [spec]);

  // On the board the browser must never zoom the page: pinch, Ctrl/Cmd-scroll and Cmd/Ctrl +, - and 0 reach the canvas
  // (Excalidraw) or a map, which zoom themselves. Nothing is stopped from travelling, only the browser's own default.
  useEffect(() => {
    const wheel = (e: WheelEvent) => { if (e.ctrlKey) e.preventDefault(); };
    const key = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && ["+", "=", "-", "_", "0"].includes(e.key)) e.preventDefault(); };
    const gesture = (e: Event) => e.preventDefault();
    document.documentElement.setAttribute("data-board", "");
    window.addEventListener("wheel", wheel, { passive: false, capture: true });
    window.addEventListener("keydown", key);
    for (const n of ["gesturestart", "gesturechange", "gestureend"]) document.addEventListener(n, gesture);
    return () => {
      document.documentElement.removeAttribute("data-board");
      window.removeEventListener("wheel", wheel, true);
      window.removeEventListener("keydown", key);
      for (const n of ["gesturestart", "gesturechange", "gestureend"]) document.removeEventListener(n, gesture);
    };
  }, []);

  useEffect(() => {
    // Excalidraw fetches its fonts from here: Bethel's own copy (see scripts/copy-excalidraw-fonts.mjs)
    (window as unknown as { EXCALIDRAW_ASSET_PATH: string }).EXCALIDRAW_ASSET_PATH = "/excalidraw/";
    let gone = false;
    fetch(url, { cache: "no-store" })
      .then(async (r) => {
        if (!r.ok) throw new Error(tr("The board could not be opened ({status}).", { status: r.status }));
        return r.json() as Promise<{ spec: BoardSpec | null; scene: { elements?: El[]; appState?: Record<string, unknown>; files?: Record<string, unknown> } | null; marks?: MarksFile | null; lecture?: Lecture | null; lecturing?: boolean; lectureFailed?: string | null }>;
      })
      .then(({ spec, scene, marks: file, lecture, lecturing, lectureFailed }) => {
        if (gone) return;
        if (lecture) {
          setLecture(lecture);
          // the lesson begins with its lecture
          if (!window.localStorage.getItem(slideKey)) go(lectureId([1]));
        } else {
          // until its lecture is there, a new lesson opens with its text
          if (atFirst.current.unread) setScript(true);
          if (lecturing) void prepare(true);
          else if (spec && atFirst.current.teach) {
            // one that failed is not planned again by itself: that would spend the student's plan each time
            if (lectureFailed) setError(lectureFailed);
            else void prepare();
          }
        }
        setMarks(file?.marks?.length ? file.marks : null, file?.tally);
        setSpec(spec);
        // a board opened for the first time is laid out from the lesson's plan
        // (or one left with nothing on it: a planned board always has its furniture)
        fresh.current = !scene?.elements?.length && !!spec;
        // (the furniture is laid once Excalidraw has loaded its fonts, so the text is measured true: see below)
        const elements = scene?.elements || [];
        // the saved view is restored, but never a half-finished gesture or someone's open menu
        const { viewBackgroundColor, gridSize, gridStep, gridModeEnabled, scrollX, scrollY, zoom } = scene?.appState || {};
        const appState = Object.fromEntries(Object.entries({ viewBackgroundColor, gridSize, gridStep, gridModeEnabled, scrollX, scrollY, zoom }).filter(([, v]) => v !== undefined));
        // a live map shows through the board, so a board with a map has no paper colour of its own
        if (spec?.sections.some((s) => s.kind === "map")) appState.viewBackgroundColor = "transparent";
        setInitial({ elements, appState, files: (scene?.files || {}) as Initial extends { files?: infer F } ? F : never, scrollToContent: scrollX === undefined } as Initial);
      })
      .catch((e) => {
        if (gone) return;
        noteSlip(e, url);
        setLoadErr((e as Error).message);
      });
    return () => {
      gone = true;
    };
  }, [url, setMarks, setLecture, prepare, setError, go, slideKey]);

  // the Examiner's marks can be put aside to see the work alone; the choice is kept
  const [marksOn, setMarksOn] = useState(true);
  const wasHeld = useRef(held);
  // marks hidden earlier are shown again while the board is with the Examiner: he is writing on it now
  useEffect(() => {
    // the whole board comes into view as it is handed over, so the marks are seen arriving on it
    if (held && !wasHeld.current) {
      go(null);
      handed.current = true;
    }
    if (!held) handed.current = false;
    wasHeld.current = held;
    if (held) setMarksOn(true);
  }, [held, go]);
  /* A board handed in just now is marked before the student's eyes: from when it lies clean before the professor, every mark on it
     is written by their pen. One opened with its marks on it only shows them. */
  const handed = useRef(false);
  const [written, setWritten] = useState<Set<string> | null>(null);
  const [following, setFollowing] = useState(true);
  useEffect(() => {
    if (!held) setWritten(null);
    else if (handed.current && !marks?.length) {
      setWritten(new Set());
      setFollowing(true);
    }
  }, [held, marks]);
  const byHand = useCallback(
    (id: string | null) => {
      setFollowing(false);
      pick(id);
    },
    [pick],
  );
  const marking: Marking | null = written && {
    written,
    name: by ? shortName(by) : tr("The Examiner"),
    colour: by ? COLOURS[by.face.colour] : "#0f5e8c",
    slide: slide.id,
    first: before || spec?.sections[0]?.id || "s1",
    following,
    follow: () => setFollowing(true),
    go: (id, on) => go(id, true, on),
  };
  useEffect(() => setMarksOn(window.localStorage.getItem(MARKS_KEY) !== "hidden"), []);
  function showMarks(on: boolean) {
    setMarksOn(on);
    window.localStorage.setItem(MARKS_KEY, on ? "shown" : "hidden");
  }

  /* With the Examiner nothing on the board can be changed. Excalidraw is put in its view mode; Bethel's own controls over it are
     made inert (they go on being drawn, but take neither pointer nor keyboard; the exercise can still be unfolded and read). They come
     and go with their sections, so they are watched for. View mode still lets a file be dropped on the board: that is stopped too. */
  useEffect(() => {
    const el = host.current;
    if (!el || !held) return;
    setMapMode(null);
    const controls = () => el.querySelectorAll(".on-board > section, .map-sheet");
    const still = () => controls().forEach((c) => c.setAttribute("inert", ""));
    still();
    const watch = new MutationObserver(still);
    watch.observe(el, { childList: true, subtree: true });
    const refuse = (e: DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };
    el.addEventListener("drop", refuse, true);
    return () => {
      watch.disconnect();
      el.removeEventListener("drop", refuse, true);
      controls().forEach((c) => c.removeAttribute("inert"));
    };
  }, [held]);

  useEffect(() => (api && spec && host.current && !held ? letWrite(api, host.current) : undefined), [api, spec, held]);

  useEffect(() => {
    if (!api || !spec || !fresh.current) return;
    let gone = false;
    void (async () => {
      // wait for the two fonts the furniture is written in, but not for ever
      for (let i = 0; i < 40 && !gone; i++) {
        await Promise.all([document.fonts.load("16px Nunito", "Lab"), document.fonts.load("16px Excalifont", "Lab")]).catch(() => {});
        if (document.fonts.check("16px Nunito") && document.fonts.check("16px Excalifont")) break;
        await new Promise((r) => setTimeout(r, 100));
      }
      if (gone) return;
      api.updateScene({ elements: furnish(spec, notes ?? null), captureUpdate: CaptureUpdateAction.NEVER });
      // what the student carries in from earlier Labs is already on the map
      for (const s of spec.sections) for (const p of s.startPins) addPin(api, s, p.lon, p.lat, p.name);
    })();
    return () => {
      gone = true;
    };
    // the notes come with the page and do not change under it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, spec]);

  const print = useCallback(() => {
    const s = snap.current;
    if (!s) return null;
    return `${getSceneVersion(s.elements)}:${Object.keys(s.files).length}:${s.appState.viewBackgroundColor}`;
  }, []);

  /** The board as one picture, with the live maps underneath their windows; or one section of it, cut to its frame.
   *  `over`: the Examiner's marks to paint on top, for the student's own download only. What goes to the Examiner never has them. */
  const compose = useCallback(
    async (scale: number, section?: string, longest = 6000, over: Placed[] = []): Promise<HTMLCanvasElement | null> => {
      if (!api) return null;
      // what was jotted on the teacher's slides, above the board, is not part of the work
      const top = teacherRef.current?.box([teacherRef.current.lecture.slides.length]);
      const elements = live(api).filter((e) => e.opacity !== 0 && (!section || e.id === section || e.frameId === section) && !(top && !e.frameId && e.y + e.height < top.y + top.height + 60));
      const frame = section ? byId(api, section) : null;
      if (!elements.length || (section && !frame)) return null;
      const pad = frame ? 0 : 24;
      const [minX, minY, maxX, maxY] = frame ? [frame.x, frame.y, frame.x + frame.width, frame.y + frame.height] : getCommonBounds(elements);
      // read now: on leaving, the board has closed by the time the first picture is ready
      const windows = maps.filter((s) => !section || s.id === section).map((s) => ({ area: mapArea(api, s.id), ...getState(api, s.id) }));
      // keep the picture inside what a browser canvas (and the Examiner) will take
      // (marks stand in the margins too: the picture is widened to hold them)
      const [markL, markT, markR, markB] = over.length ? marksBounds(over) : [minX, minY, maxX, maxY];
      const more = { l: Math.max(0, minX - pad - markL), t: Math.max(0, minY - pad - markT), r: Math.max(0, markR - maxX - pad), b: Math.max(0, markB - maxY - pad) };
      const k = Math.min(scale, longest / Math.max(maxX - minX + more.l + more.r, maxY - minY + more.t + more.b));
      const ink = await exportToCanvas({ elements, appState: { ...api.getAppState(), exportBackground: false, exportWithDarkMode: false, viewBackgroundColor: "transparent" }, files: api.getFiles(), exportPadding: pad, exportingFrame: frame, getDimensions: (w: number, h: number) => ({ width: w * k, height: h * k, scale: k }) });
      // Excalidraw leaves room above for the frames' names: find out how much, so the maps land in their windows
      const extraX = ink.width / k - (maxX - minX) - 2 * pad;
      const extraY = ink.height / k - (maxY - minY) - 2 * pad;
      const out = document.createElement("canvas");
      out.width = ink.width + Math.ceil((more.l + more.r) * k);
      out.height = ink.height + Math.ceil((more.t + more.b) * k);
      const g = out.getContext("2d")!;
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, out.width, out.height);
      g.translate(more.l * k, more.t * k);
      for (const { area, view, relief = false } of windows) {
        if (!area || !view) continue;
        const pic = await mapPicture(view, area.width, area.height, false, relief, k);
        const MAP_CREDIT = credit((await loadStyle()).live, relief);
        const x = (area.x - minX + pad + extraX / 2) * k;
        const y = (area.y - minY + pad + extraY) * k;
        if (pic) {
          g.drawImage(pic, x, y, area.width * k, area.height * k);
          g.font = `${11 * k}px sans-serif`;
          g.fillStyle = "rgba(255,255,255,.8)";
          const w = g.measureText(MAP_CREDIT).width + 10 * k;
          g.fillRect(x + area.width * k - w, y + area.height * k - 18 * k, w, 18 * k);
          g.fillStyle = "#555";
          g.fillText(MAP_CREDIT, x + area.width * k - w + 5 * k, y + area.height * k - 5 * k);
        }
      }
      g.drawImage(ink, 0, 0);
      if (over.length) {
        g.scale(k, k);
        g.translate(pad + extraX / 2 - minX, pad + extraY - minY);
        paintMarks(g, over);
      }
      return out;
    },
    [api, maps],
  );

  const blob = (c: HTMLCanvasElement) => new Promise<Blob | null>((done) => c.toBlob(done, "image/png"));

  /** A picture small enough to go to Claude, which turns away any one image over about 5 MB. */
  const sendable = useCallback(
    async (scale: number, section?: string) => {
      for (let longest = 2000; ; longest *= 0.7) {
        const c = await compose(scale, section, longest);
        const b = c && (await blob(c));
        if (!b || b.size < 3_500_000 || longest < 800) return b;
      }
    },
    [compose],
  );

  /** The Examiner cannot open the board, so a picture of it is kept beside it. Not on every save: now and then, and on leaving. */
  const keepPicture = useCallback(
    async (force = false) => {
      if (!force && Date.now() - pictured.current < PICTURE_EVERY_MS) return;
      pictured.current = Date.now();
      try {
        // (Claude reads a picture at about this size; the maps and drawings also go one by one, larger)
        const b = await sendable(1);
        if (b) await fetch(`${url}?picture=1`, { method: "PUT", body: b, headers: { "Content-Type": "image/png" } });
      } catch {
        /* the picture is a courtesy; the board itself is saved */
      }
    },
    [sendable, url],
  );

  const save = useCallback(
    async (leaving = false) => {
      const s = snap.current;
      if (!s || busy.current) return;
      const now = print();
      if (now === kept.current) return setSaved("saved");
      busy.current = true;
      setSaved("saving");
      try {
        const body = serializeAsJSON(s.elements, s.appState, s.files, "local");
        // keepalive lets a small save finish while the page closes; a large one is refused by the browser, so only then
        const r = await fetch(url, { method: "PUT", body, headers: { "Content-Type": "application/json" }, keepalive: leaving && body.length < 60000 });
        if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { error?: string }).error || tr("The board could not be saved ({status}).", { status: r.status }));
        kept.current = now;
        setSaveErr(null);
        setSaved(print() === now ? "saved" : "unsaved");
        if (!leaving) void keepPicture();
      } catch (e) {
        noteSlip(e, url);
        setSaveErr((e as Error).message);
        setSaved("failed");
      } finally {
        busy.current = false;
      }
      // drawn on while that save was in flight: go again
      if (print() !== kept.current && !leaving) queue();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [print, url, keepPicture],
  );

  // saved a moment after the first unsaved change, however long the hand keeps moving
  const saveRef = useRef(save);
  saveRef.current = save;
  const queue = useCallback(() => {
    if (timer.current) return;
    timer.current = setTimeout(() => {
      timer.current = null;
      void saveRef.current();
    }, SAVE_AFTER_MS);
  }, []);

  const onChange = useCallback(() => {
    if (!api) return;
    if (maps.length) tagNewMarks(api, maps);
    if (spec) {
      settleTyped(api);
      if (kept.current !== null && !held) holdPlaces(api);
    }
    snap.current = { elements: api.getSceneElementsIncludingDeleted(), appState: api.getAppState(), files: api.getFiles() };
    // the controls on the board read it; let it catch up once the hand pauses
    const seen = `${getSceneVersion(api.getSceneElementsIncludingDeleted())}:${Object.keys(api.getAppState().selectedElementIds).join()}`;
    if (seen !== seenRef.current) {
      seenRef.current = seen;
      if (revTimer.current) clearTimeout(revTimer.current);
      revTimer.current = setTimeout(() => setRev((n) => n + 1), 200);
    }
    if (kept.current === null) {
      // the first call is Excalidraw settling the scene it was given (a new board is still empty then, and is saved once furnished)
      kept.current = print();
      // (after that, so that a board whose long answers ran out of their sections is saved again once mended)
      if (spec) {
        // (never while the Examiner has the board: nothing on it may move then)
        if (!held) mendBoard(api, spec);
        if (!held) holdPlaces(api);
        fitWritten(api);
      }
      return;
    }
    // the controls follow the section they stand in at once, not when the hand pauses
    if (spec && fitWritten(api)) setRev((n) => n + 1);
    if (print() === kept.current) return;
    setSaved((s) => (s === "saving" ? s : "unsaved"));
    queue();
  }, [api, maps, spec, held, print, queue]);

  useEffect(() => {
    const flush = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = null;
      void save(true);
    };
    const hide = () => document.visibilityState === "hidden" && flush();
    const warn = (e: BeforeUnloadEvent) => {
      if (kept.current !== null && print() !== kept.current) e.preventDefault();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hide);
    window.addEventListener("beforeunload", warn);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hide);
      window.removeEventListener("beforeunload", warn);
      flush();
    };
  }, [save, print]);

  // the panel beside the board knows what is still to do on it
  const told = useRef("");
  useEffect(() => {
    // (not while a new board is still being laid out: an empty one looks finished to no one)
    if (!api || !initial || (spec && !byId(api, spec.sections[0].id))) return;
    const todo = toDo(spec, { elements: live(api) });
    const now = JSON.stringify(todo);
    if (now === told.current) return;
    told.current = now;
    setTodo(todo);
  }, [api, initial, spec, rev, setTodo]);

  /** Give the board to the Examiner as it stands: saved, with a picture of it all and one of every map and drawing. */
  const handIn = useCallback(async () => {
    if (!api) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    for (let i = 0; i < 100 && busy.current; i++) await new Promise((r) => setTimeout(r, 100));
    await save();
    if (print() !== kept.current) throw new Error(tr("The board could not be saved, so it was not handed in. Try again."));
    const seen = readBoard(spec || NO_PLAN, { elements: live(api) }).filter((w) => !w.empty && PICTURED.includes(w.section.kind));
    await Promise.all([
      keepPicture(true),
      ...seen.map(async (w) => {
        const b = await sendable(1.5, w.section.id);
        const r = b && (await fetch(`${url}?picture=1&section=${w.section.id}`, { method: "PUT", body: b, headers: { "Content-Type": "image/png" } }));
        if (!r || !r.ok) throw new Error(tr("The picture of “{title}” could not be handed in. Try again.", { title: w.section.title }));
      }),
    ]);
  }, [api, save, print, spec, keepPicture, sendable, url]);

  /** The part of the lesson the student is at: what the professor is saying, the text if that is what they last touched, the
   *  section they have something picked in, or the slide they are looking at. */
  const at = (touched: Element | null): At => {
    if (teacher?.player.phase === "playing") return { id: `lecture:${teacher.player.slides[0]}`, live: true };
    if (script && touched?.closest(".transcript")) return { id: "reading" };
    const picked = api && Object.keys(api.getAppState().selectedElementIds).map((id) => byId(api, id)?.frameId).find((f) => spec?.sections.some((s) => s.id === f));
    if (picked) return { id: picked };
    const lecture = lectureSlides(slide.id);
    return { id: lecture ? `lecture:${lecture[0]}` : slide.id || "board" };
  };
  const atRef = useRef(at);
  atRef.current = at;

  useEffect(() => {
    hand.current = { at: (touched) => atRef.current(touched), leave: () => void keepPicture(true), show: (id) => { byHand(id); if (id) setPointed(id); }, handIn };
    return () => {
      hand.current = null;
    };
  }, [hand, byHand, keepPicture, handIn]);

  function download(b: Blob, name: string) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }

  async function picture(kind: "png" | "svg") {
    if (!api) return;
    if (kind === "png") {
      const c = await compose(2, undefined, undefined, spec && marks?.length && marksOn ? await marksForPicture(api, spec, marks) : []);
      const b = c && (await blob(c));
      if (b) download(b, `${fileName}.png`);
      return;
    }
    // the SVG holds the drawing only: a live map cannot be put inside one
    const scene = { elements: live(api).filter((e) => e.opacity !== 0), appState: { ...api.getAppState(), exportBackground: true, exportWithDarkMode: false, viewBackgroundColor: "#ffffff" }, files: api.getFiles() };
    download(new Blob([(await exportToSvg({ ...scene, exportPadding: 24 })).outerHTML], { type: "image/svg+xml" }), `${fileName}.svg`);
  }

  async function file() {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    await save();
    window.location.href = `${url}?download=1`;
  }

  const mapActions: MapActions = useMemo(
    () => ({
      zoom(sid, dz) {
        if (!api) return;
        const v = getState(api, sid).view;
        if (v) showView(api, sid, v, marksOf(api, sid), { ...v, z: Math.max(Z_MIN, Math.min(Z_MAX, v.z + dz)) }, true);
      },
      goTo(sid, lon, lat, z) {
        if (!api) return;
        const v = getState(api, sid).view;
        if (v) showView(api, sid, v, marksOf(api, sid), { lon, lat, z: z ?? v.z }, true);
      },
      async layerPictures(s: Section) {
        if (!api) return;
        // one sheet of tracing paper per layer: that layer's marks alone, on clear paper, all cut to the same window
        const window_ = (e: El) => e.id === `${s.id}:area`;
        const names = [{ name: "Base" }, ...s.layers];
        for (let i = -1; i < s.layers.length; i++) {
          const marks = live(api).filter((e) => e.frameId === s.id && !tagOf(e)?.own && (tagOf(e)?.layer ?? -1) === i);
          if (!marks.length) continue;
          // a mark far larger than the window (a circle drawn before zooming in) must not make a picture too big to draw
          const b = await exportToBlob({ elements: [...live(api).filter(window_), ...marks], appState: { ...api.getAppState(), exportBackground: false, viewBackgroundColor: "transparent" }, files: api.getFiles(), mimeType: "image/png", exportPadding: 0, maxWidthOrHeight: 4000 }).catch(() => null);
          if (!b) continue;
          download(b, `${fileName} - layer ${i + 1} ${names[i + 1].name}.png`);
          await new Promise((r) => setTimeout(r, 350));
        }
      },
    }),
    [api, fileName],
  );

  const onApi = useCallback((a: unknown) => {
    setApi(a as Api);
    // handy in the browser console, and what the browser tests steer by
    (window as unknown as { bethelBoard: unknown }).bethelBoard = a;
  }, []);
  const uiOptions = useMemo(() => ({ canvasActions: { loadScene: false, saveToActiveFile: false, export: false as const, saveAsImage: false, changeViewBackgroundColor: !maps.length } }), [maps.length]);
  const status = { saved: tr("Saved"), unsaved: tr("Not saved yet"), saving: tr("Saving…"), failed: tr("Not saved") }[saved];

  return (
    <>
      <header className="board-bar">
        <Link className="btn small alt" href={back} onClick={() => void keepPicture(true)}>{tr("‹ Course")}</Link>
        <span className="board-title" title={`${kicker} · ${title}`}><b>{title}</b></span>
        <span className="grow" />
        {held && <span className="lbl examined">{tr("Being examined")}</span>}
        <span className={`lbl board-status ${saved}`} aria-live="polite" title={saveErr || undefined}>{status}</span>
        {saved === "failed" && <button className="btn small" onClick={() => void save()}>{tr("Try again")}</button>}
        <div className="board-download">
          <button className={`btn small ${menu ? "" : "alt"}`} disabled={!api} onClick={() => setMenu(!menu)} aria-expanded={menu} aria-haspopup="true">{tr("Download ▾")}</button>
          {menu && (
            <div className="board-download-menu" role="group" aria-label={tr("Download the board")}>
              <label className="lbl" htmlFor="board-format">{tr("Format")}</label>
              <select id="board-format" className="input" value={format} onChange={(e) => setFormat(e.target.value as "png" | "svg" | "excalidraw")}>
                <option value="png">{tr("PNG, a picture")}</option>
                <option value="svg">{tr("SVG, the drawing only")}</option>
                <option value="excalidraw">{tr(".excalidraw, to open in Excalidraw or Obsidian")}</option>
              </select>
              <button className="btn small" disabled={!api} onClick={() => { setMenu(false); void (format === "excalidraw" ? file() : picture(format)); }}>{tr("Download")}</button>
            </div>
          )}
        </div>
        {!!marks?.length && <button className={`btn small ${marksOn ? "" : "alt"}`} onClick={() => showMarks(!marksOn)} aria-pressed={marksOn} title={tr("Show or hide the marks")}>{tr("Marks")}</button>}
        <button className={`btn small ${script ? "" : "alt"}`} onClick={() => setScript(!script)} aria-pressed={script}>{tr("Transcript")}</button>
        {arrived && teacher && !held && !lectureSlides(slide.id) && <button className="btn small" onClick={() => { setArrived(false); pick(lectureId([1])); }}>{tr("The lecture is ready")}</button>}
        {!teacher && <Prepare preparing={preparing} error={lectureErr} prepare={() => void prepare()} />}
        {spec && api && <Sections spec={spec} api={api} rev={rev} point={setPointed} show={byHand} />}
        <button className={`btn small viva-door ${door} ${panel || door === "ready" ? "" : "alt"}`} onClick={() => setPanel(!panel)} aria-expanded={panel} title={door === "shut" ? tr("Opens when everything on the board is done. Press to see what is left") : undefined}>{door === "past" ? "✓ " : ""}{tr("Viva Voce")}</button>
      </header>
      {saveErr && <div className="note err board-err">{tr("{saveErr} Your drawing is still here; keep this page open and try again.", { saveErr })}</div>}
      <div className="board-main">
        <div className={`board-canvas ${maps.length ? "see-through" : ""}`} ref={host}>
          {loadErr ? (
            <div className="note err" style={{ margin: 16 }}>{tr("{loadErr} Nothing has been changed. Reload to try again.", { loadErr })}</div>
          ) : initial ? (
            <>
              {api && maps.map((s) => <MapWindow key={s.id} api={api} section={s} host={host} mode={mapMode} setMode={setMapMode} />)}
              <Excalidraw
                excalidrawAPI={onApi}
                initialData={initial}
                onChange={onChange}
                name={fileName}
                langCode={uiLanguage() === "es" ? "es-ES" : "en"}
                UIOptions={uiOptions}
                viewModeEnabled={held || undefined}
              />
            </>
          ) : (
            <div className="board-wait">{tr("Laying out the board…")}</div>
          )}
          {/* (not on the top bar, which has no room to spare beside an open Viva) */}
          <ReportButton className="round-btn board-flag" view={[tr("Slide: {slide}", { slide: spec?.sections.find((s) => s.id === slide.id)?.title || slide.id || tr("the whole board") }), panel && tr("Viva Voce open")].filter(Boolean).join(", ")} />
        </div>
        {initial && api && <OnBoard paper={fileName} held={!!held} exercise={exercise} notes={notes ?? null} marks={marksOn && marks?.length ? marks : null} spec={spec || NO_PLAN} api={api} rev={rev} mapMode={mapMode} setMapMode={setMapMode} map={mapActions} pointed={pointed} setPointed={setPointed} />}
        {initial && api && spec && marksOn && !!marks?.length && <MarkLayer api={api} spec={spec} marks={marks} rev={rev} marking={marking} />}
        {initial && api && teacher && <Teacher t={teacher} api={api} host={host} here={!!lectureSlides(slide.id)} held={!!held} />}
        {script && <Transcript t={teacher} reading={reading} atEnd={read} close={() => setScript(false)} />}
      </div>
      {initial && api && spec && !!spec.sections.length && <Slides api={api} spec={spec} rev={rev} held={!!held} marks={marksOn ? marks : null} tally={tally} before={before} after={notes?.friction ? "friction" : null} slide={slide} go={byHand} teacher={teacher} wander={() => setFollowing(false)} viva={{ open: panel, toggle: () => setPanel(!panel) }} />}
    </>
  );
}

/** How the lecture is coming along, while there is none. */
function Prepare({ preparing, error, prepare }: { preparing: { chars: number; model: string } | null; error: string | null; prepare: () => void }) {
  if (preparing) return <span className="lbl" aria-live="polite" title={tr("{who} plans it once, which takes several minutes. You can carry on meanwhile.", { who: preparing.model || "Claude" })}>{tr("Preparing the lecture…")}</span>;
  if (!error) return null;
  return <button className="btn small alt" title={error} onClick={prepare}>{tr("The lecture failed: try again")}</button>;
}
