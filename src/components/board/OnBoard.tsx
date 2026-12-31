"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CaptureUpdateAction, newElementWith } from "@excalidraw/excalidraw";
import type { BoardSpec, Section } from "@/lib/board/spec";
import { checkAnswer, clock, durationColumn, isCheck, words } from "@/lib/board/spec";
import { gapNames, readBoard, type SectionWork } from "@/lib/board/extract";
import { distanceKm, kmPerPx, niceCoord, niceKm, project, unproject } from "@/lib/board/geo";
import { FONT_HAND, shownAsk } from "@/lib/board/layout";
import type { Mark } from "@/lib/board/marks";
import type { BoardNotes } from "../Board";
import { Notes } from "./Notes";
import { WritingPage } from "./WritingPage";
import { addPhotos, addPin, type Api, boxText, byId, CONTROL_GAP, edit, type El, getState, giveRoom, growSection, live, make, mapArea, midGesture, photosIn, refitPages, removeLastPin, removePhoto, rewordFurniture, setBoxText, setCheck, setLayerHidden, setState, setText, tagOf } from "./scene";
import { msg, tr, trn, uiLocale } from "@/lib/i18n";

export type MapMode = { sid: string; mode: "move" | "pin" } | null;
export type MapActions = { zoom: (sid: string, dz: number) => void; goTo: (sid: string, lon: number, lat: number, z?: number) => void; layerPictures: (s: Section) => void };

const HINT: Partial<Record<Section["kind"], string>> = {
  excerpt: msg("Paste the passage into the dashed box (double-click it first), then highlight and annotate with the pencil."),
  slots: msg("Double-click a dashed box to write in it."),
  table: msg("Double-click a cell to write in it."),
  drawing: msg("Draw in this area with the pencil and shapes."),
  figure: msg("Pick the pieces up, move them, and turn them with the round handle above a selected piece."),
  cards: msg("Double-click a card to write on it. Drag the cards into order and join them with arrows."),
};

/** Where some or all of the places are yes/no checks, the hint says so. */
function hintFor(s: Section): string {
  const asked = s.kind === "slots" ? s.items : s.kind === "table" ? s.columns : [];
  const checks = asked.filter(isCheck).length;
  if (!checks) return tr(HINT[s.kind]!);
  return checks === asked.length ? tr("Tick the box for yes.") : `${tr(HINT[s.kind]!)} ${tr("Tick a checkbox for yes.")}`;
}

/** The controls of the Lab, on the whiteboard itself: each section's buttons, ticks and tools sit inside its frame, next to the
 *  work they belong to, and scroll and zoom with it. They are real buttons laid over the drawing, not part of it. */
export function OnBoard({ paper, held, exercise, notes, marks, spec, api, rev, mapMode, setMapMode, map, pointed, setPointed }: { paper: string; held: boolean; exercise: string | null; notes: BoardNotes | null; /** the Examiner's marks, when they are shown */ marks: Mark[] | null; spec: BoardSpec; api: Api; rev: number; mapMode: MapMode; setMapMode: (m: MapMode) => void; map: MapActions; /** the section whose empty places are outlined */ pointed: string | null; setPointed: (sid: string | null) => void }) {
  const [page, setPage] = useState<Section | null>(null);
  const [now, setNow] = useState(0);
  const [root, setRoot] = useState<Element | null>(null);
  const [phone] = useState(() => window.innerWidth <= 760);
  const sheet = useRef<HTMLDivElement>(null);
  const again = () => setNow((n) => n + 1);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const work = useMemo(() => readBoard(spec, { elements: live(api) }), [spec, api, rev, now]);
  const anyRunning = spec.sections.some((s) => s.kind === "trials" && ((getState(api, s.id).timers || []).some((t) => t?.start) || getState(api, s.id).waitFrom));
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(again, 1000);
    return () => clearInterval(t);
  }, [anyRunning]);

  // inside Excalidraw's own box, the controls lie over the drawing and under its toolbars and menus
  useEffect(() => setRoot(document.querySelector(".board-canvas .excalidraw")), [api]);
  const laid = spec.sections.some((s) => byId(api, s.id));
  useEffect(() => {
    if (laid) rewordFurniture(api);
  }, [api, laid]);
  // pages of writing put down when they were narrower than their section, once the letters they are written in have arrived
  // (never while the Examiner has the board: nothing on it may move then)
  useEffect(() => {
    if (!laid || held) return;
    let gone = false;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const fit = () => {
      if (gone) return;
      if (midGesture(api)) return void (wait = setTimeout(fit, 300));
      refitPages(api);
    };
    void Promise.all([document.fonts.load("16px Excalifont", "Lab"), document.fonts.load("16px Nunito", "Lab")]).catch(() => {}).then(fit);
    return () => {
      gone = true;
      clearTimeout(wait);
    };
  }, [api, laid, held]);

  // moved every frame to match where the board has been scrolled and zoomed
  useEffect(() => {
    if (!root) return;
    let raf = 0;
    let last = "";
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const a = api.getAppState();
      const z = a.zoom.value;
      const t = `translate(${a.scrollX * z}px, ${a.scrollY * z}px) scale(${z})`;
      if (t !== last && sheet.current) sheet.current.style.transform = last = t;
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [api, root]);

  // the wheel over a button scrolls the board, as it does everywhere else on it
  useEffect(() => {
    const el = sheet.current;
    if (!el || !root) return;
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      root.querySelector("canvas.interactive")?.dispatchEvent(new WheelEvent("wheel", e));
    };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [root]);

  if (!root) return null;
  // his remarks on the whole board stand beside the folded title of the note at its top
  const remarked = !!marks?.some((m) => !m.section);
  const first = byId(api, spec.sections[0]?.id);
  return (
    <>
      {createPortal(
        // anything pressed here changes the board at once: show it at once, not when the board next reports in
        <div ref={sheet} className="on-board" onClickCapture={() => setTimeout(again, 0)} onChangeCapture={() => setTimeout(again, 0)}>
          {notes && <Notes notes={notes} spec={spec} api={api} rev={rev} marked={!!marks} remarked={remarked} held={held} />}
          {exercise && (first || !spec.sections.length) && <Exercise html={exercise} x={first?.x ?? 40} y={first?.y ?? 200} phone={phone} folded={remarked || !spec.sections.length} free={spec.sections.length ? null : api} />}
          {spec.sections.map((s, n) => {
            const f = byId(api, s.id);
            if (!f) return null;
            const w = work[n];
            const typed = (w.lines[0] || "").replace(/\n\(\d+ words.*\)$/, "").replace(/^\(empty\)$/, "");
            // on a phone a wide section is shown small: its controls are drawn larger to stay pressable
            const k = phone ? Math.max(1, f.width / (window.innerWidth - 20)) : 1;
            const foot = (
              <>
                {HINT[s.kind] && <p className="lbl">{hintFor(s)}</p>}
                {s.kind === "prediction" && <Prediction s={s} api={api} text={w.lines[0] || ""} />}
                {s.kind === "statement" && <Count text={typed} limit={s.words} hint={tr("Double-click the dashed box to write.")} />}
                {s.kind === "writing" && (
                  <div className="row" style={{ gap: 10 }}>
                    <button className="btn small" onClick={() => setPage(s)}>{tr("Open the page")}</button>
                    <Count text={getState(api, s.id).text || ""} limit={s.words} />
                  </div>
                )}
                {s.kind === "table" && s.feed && <p className="lbl">{tr("Some cells fill themselves from “{title}”.", { title: spec.sections.find((x) => x.id === s.feed)?.title })}</p>}
                {s.kind === "trials" && s.waitMinutes > 0 && <Wait s={s} api={api} />}
                {s.kind === "map" && <MapPins s={s} api={api} spec={spec} />}
                {s.success.length > 0 && <DoneWhen s={s} />}
                {s.kind !== "instruction" && <Left w={w} on={pointed === s.id} point={(on) => setPointed(on ? s.id : null)} />}
              </>
            );
            const hasFoot = s.kind !== "instruction" || s.success.length > 0;
            const area = s.kind === "map" ? mapArea(api, s.id) : null;
            return (
              <section key={s.id} aria-label={`${n + 1} · ${s.title}`} data-controls={s.id}>
                {area && (
                  <Strip api={api} sid={s.id} where="head" x={area.x} width={area.width} edge={area.y - CONTROL_GAP} k={k}>
                    <MapTools s={s} api={api} mode={mapMode?.sid === s.id ? mapMode.mode : null} setMode={(m) => setMapMode(m ? { sid: s.id, mode: m } : null)} map={map} />
                  </Strip>
                )}
                {s.kind === "checklist" && <Checklist s={s} api={api} />}
                {(s.kind === "slots" || s.kind === "table") && <Checks s={s} api={api} />}
                {s.kind === "trials" && s.timer && <Watches s={s} api={api} spec={spec} />}
                {s.kind === "trials" && s.items.map((item, i) => s.photos.map((p, j) => <PhotoButton key={`${i}:${j}`} api={api} sid={s.id} slot={`photo:${i}:${j}`} label={`${item}, ${p}`} />))}
                {s.kind === "photos" && s.items.map((item, j) => <PhotoButton key={j} api={api} sid={s.id} slot={`photo:0:${j}`} label={item} />)}
                {pointed === s.id && w.gaps.map((g) => <Outline key={g.key} api={api} sid={s.id} at={g.key} />)}
                {hasFoot && (
                  <Strip api={api} sid={s.id} where="foot" x={f.x + 16} width={f.width - 32} edge={f.y + f.height - CONTROL_GAP} k={k}>
                    {foot}
                  </Strip>
                )}
              </section>
            );
          })}
        </div>,
        root,
      )}
      {page && <WritingPage s={page} api={api} paper={paper} onClose={() => setPage(null)} />}
    </>
  );
}

/** A band of controls inside a section, its lower edge at `edge`. The section is stretched to hold it. */
function Strip({ api, sid, where, x, width, edge, k, children }: { api: Api; sid: string; where: "head" | "foot"; x: number; width: number; edge: number; k: number; children: React.ReactNode }) {
  const el = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const strip = el.current;
    if (!strip) return;
    let gone = false;
    let wait: ReturnType<typeof setTimeout> | undefined;
    const fit = () => {
      if (gone) return;
      clearTimeout(wait);
      // never move the board under a hand that is drawing on it
      if (midGesture(api)) return void (wait = setTimeout(fit, 300));
      giveRoom(api, sid, where, Math.ceil(strip.offsetHeight * k));
      setReady(true);
    };
    const watch = new ResizeObserver(fit);
    // measured once the letters it is written in have arrived
    void document.fonts.ready.then(() => !gone && watch.observe(strip));
    return () => {
      gone = true;
      clearTimeout(wait);
      watch.disconnect();
    };
  }, [api, sid, where, k]);
  // it hangs from the top of the room kept for it
  const top = edge - (getState(api, sid)[where] ?? 0);
  return (
    <div ref={el} className={`strip ${where}`} style={{ left: x, top, width: width / k, transform: k === 1 ? undefined : `scale(${k})`, visibility: ready ? undefined : "hidden" }}>
      {children}
    </div>
  );
}

/** The exercise as it was written, folded above the first section, which carries it out step by step. It opens upwards, off the work. */
function Exercise({ html, x, y, phone, folded, free }: { html: string; x: number; y: number; phone: boolean; folded: boolean; /** the board, when it has no slides to bring this into view */ free: Api | null }) {
  const [open, setOpen] = useState(!folded);
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => setOpen(!folded), [folded]);
  function toggle() {
    setOpen(!open);
    // bring its first line under the drawing tools
    if (free) requestAnimationFrame(() => free.updateScene({ appState: { scrollY: 112 / free.getAppState().zoom.value - (y - 34 - (el.current?.offsetHeight || 0)) } as unknown as Parameters<Api["updateScene"]>[0]["appState"], captureUpdate: CaptureUpdateAction.NEVER }));
  }
  return (
    <div ref={el} className="exercise" style={{ left: x, top: y - 34, width: phone ? 460 : open ? 760 : 460 }}>
      <button className="exercise-title" onClick={toggle} aria-expanded={open}>
        <span className="grow">{tr("The exercise in full")}</span>
        <span aria-hidden>{open ? "▾" : "▸"}</span>
      </button>
      {open && <div className="prose" dangerouslySetInnerHTML={{ __html: html }} />}
    </div>
  );
}

/** The way around a large board, in the bar above it: every section by name, and what each still lacks. */
export function Sections({ spec, api, rev, point, show }: { spec: BoardSpec; api: Api; rev: number; point: (sid: string) => void; show: (sid: string) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const work = useMemo(() => readBoard(spec, { elements: live(api) }), [spec, api, rev]);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) && setOpen(false);
    document.addEventListener("pointerdown", away, true);
    document.addEventListener("keydown", away);
    return () => {
      document.removeEventListener("pointerdown", away, true);
      document.removeEventListener("keydown", away);
    };
  }, [open]);
  const doing = work.filter((w) => w.section.kind !== "instruction");
  return (
    <div ref={box} className="sections">
      <button className="btn small alt" onClick={() => setOpen(!open)} aria-expanded={open}>{tr("Sections")}</button>
      {open && (
        <div className="sections-list">
          <span className="lbl">{tr("{done} of {total} complete", { done: doing.filter((w) => !w.missing.length).length, total: doing.length })}</span>
          {spec.sections.map((s, n) => (
            <button key={s.id} onClick={() => { show(s.id); point(s.id); setOpen(false); }}>
              <span className={`sections-dot ${s.kind === "instruction" ? "na" : !work[n].missing.length ? "on" : work[n].empty ? "" : "half"}`} />
              <span className="sections-name">
                {n + 1} · {s.title}
                {work[n].missing.length > 0 && <span className="lbl">{lacking(work[n])}</span>}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Count({ text, limit, hint }: { text: string; limit: number; hint?: string }) {
  const n = words(text);
  return (
    <p className="lbl">
      <b style={{ color: limit && n > limit ? "#b3261e" : undefined }}>{limit ? tr("{n} / {limit} words", { n, limit }) : trn(n, "{n} word", "{n} words")}</b>
      {hint ? ` · ${hint}` : ""}
    </p>
  );
}

function Checklist({ s, api }: { s: Section; api: Api }) {
  const ticks = getState(api, s.id).ticks || [];
  function toggle(i: number) {
    const next = s.items.map((_, j) => (j === i ? !ticks[j] : !!ticks[j]));
    setState(api, s.id, { ticks: next });
    const el = byId(api, `${s.id}:check:${i}`);
    setText(api, `${s.id}:check:${i}`, `${next[i] ? "☑" : "☐"}  ${s.items[i]}`, el?.autoResize === false ? el.width : undefined);
  }
  // the box and its words are already on the board: pressing them ticks them
  return s.items.map((item, i) => {
    const el = byId(api, `${s.id}:check:${i}`);
    return el && <button key={i} className="tick" role="checkbox" aria-checked={!!ticks[i]} aria-label={item} onClick={() => toggle(i)} style={{ left: el.x - 6, top: el.y - 4, width: el.width + 12, height: el.height + 8 }} />;
  });
}

/** A checkbox in every slot or cell that asks for a yes or a no. What was typed there before still counts: "yes" shows as
 *  ticked, and any other words are left as they are, with no checkbox over them. */
function Checks({ s, api }: { s: Section; api: Api }) {
  const places = s.kind === "table"
    ? s.rows.flatMap((r, i) => s.columns.flatMap((c, j) => (isCheck(c) ? [{ key: `cell:${i}:${j}`, label: `${r || tr("Row {n}", { n: i + 1 })}: ${shownAsk(c)}` }] : [])))
    : s.items.flatMap((item, i) => (isCheck(item) ? [{ key: `slot:${i}`, label: shownAsk(item) }] : []));
  if (!places.length) return null;
  const editing = (api.getAppState().editingTextElement as El | null)?.containerId;
  // words or pictures laid loose over the place are the student's answer too
  const loose = live(api).filter((e) => e.frameId === s.id && !tagOf(e)?.own && !e.containerId && (e.type === "text" || e.type === "image"));
  return places.map(({ key, label }) => {
    const box = byId(api, `${s.id}:${key}`);
    if (!box || editing === box.id) return null;
    const answer = checkAnswer(boxText(api, box.id));
    const over = loose.some((e) => e.x + e.width / 2 >= box.x && e.x + e.width / 2 <= box.x + box.width && e.y + e.height / 2 >= box.y && e.y + e.height / 2 <= box.y + box.height);
    if (answer === null || over) return null;
    // it stands just left of the middle, where the word is written
    return (
      <label key={key} className="yes-no" style={{ left: box.x + box.width / 2 - 52, top: box.y + box.height / 2 - 17 }}>
        <input type="checkbox" checked={answer === "yes"} aria-label={label} onChange={(e) => setCheck(api, box.id, e.target.checked)} />
      </label>
    );
  });
}

/** What a section still lacks: how much, and by name when it is only a few things. An untouched section lacks everything, so there the count will do. */
function lacking(w: SectionWork): string {
  const names = w.empty ? "" : gapNames(w.gaps);
  return `${w.missing.join(", ")}${names ? `: ${names}` : ""}`;
}

/** One line under the work: what is still missing, and a button that outlines it. */
function Left({ w, on, point }: { w: SectionWork; on: boolean; point: (on: boolean) => void }) {
  if (!w.missing.length) return <p className="left done">{tr("✓ Section complete")}</p>;
  return (
    <div className="left">
      <span title={gapNames(w.gaps, 40)}>{tr("Still missing: {lacking}", { lacking: lacking(w) })}</span>
      <button className="linkish" onClick={() => point(!on)} aria-pressed={on}>{on ? tr("Hide") : tr("Show me")}</button>
    </div>
  );
}

/** An outline round a place that is still empty. */
function Outline({ api, sid, at }: { api: Api; sid: string; at: string }) {
  const e = byId(api, `${sid}:${at}`);
  return e ? <div className="gap" style={{ left: e.x - 1, top: e.y - 1, width: e.width + 2, height: e.height + 2 }} /> : null;
}

/** The lesson's KPI items met in this section, to read: the board itself knows when the section is complete. */
function DoneWhen({ s }: { s: Section }) {
  return (
    <div className="kpi">
      <span className="lbl">{tr("Done when")}</span>
      {s.success.map((item, i) => (
        <p key={i}>{item}</p>
      ))}
    </div>
  );
}

function Prediction({ s, api, text }: { s: Section; api: Api; text: string }) {
  const st = getState(api, s.id);
  const empty = !text || text === "(empty)";
  function lock() {
    const box = `${s.id}:slot:0`;
    edit(api, (e) => (e.id === box || e.containerId === box ? newElementWith(e, { locked: true }) : undefined));
    setState(api, s.id, { locked: new Date().toISOString() });
    api.updateScene({ appState: { selectedElementIds: {} } });
  }
  if (st.locked) return <p className="lbl">{tr("🔒 Locked {when}. The Examiner sees that you wrote it before you began.", { when: new Date(st.locked).toLocaleString(uiLocale()) })}</p>;
  return (
    <div className="row" style={{ gap: 10, flexWrap: "nowrap" }}>
      <button className="btn small" style={{ flex: "none" }} disabled={empty} onClick={lock}>{tr("Lock my prediction")}</button>
      <p className="lbl">{tr("Double-click the dashed box to write. Once locked it cannot be changed.")}</p>
    </div>
  );
}

/** A place for photographs: as many as it takes to show the work. */
function PhotoButton({ api, sid, slot, label }: { api: Api; sid: string; slot: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [unread, setUnread] = useState(0);
  const box = byId(api, `${sid}:${slot}`);
  if (!box) return null;
  const shots = photosIn(api, sid, slot);
  const has = shots.length > 0;
  // in the middle of an empty slot; out of the pictures' way, in the corner, once there are some
  return (
    <>
      <div className={`slot-photo ${has ? "has" : ""}`} style={{ left: box.x, top: box.y, width: box.width, height: box.height }}>
        <input ref={input} type="file" accept="image/*" multiple hidden data-slot={`${sid}:${slot}`} onChange={async (e) => {
          const files = [...(e.target.files || [])];
          e.target.value = "";
          if (!files.length) return;
          setBusy(true);
          setUnread(0);
          try { setUnread(await addPhotos(api, sid, slot, files)); } finally { setBusy(false); }
        }} />
        <div className="slot-photo-add">
          {unread > 0 && <span role="alert">{trn(unread, "One file could not be opened. Try JPEG or PNG.", "{n} files could not be opened. Try JPEG or PNG.")}</span>}
          <button className="btn small alt" disabled={busy} onClick={() => input.current?.click()} aria-label={has ? tr("Add more photos: {label}", { label }) : tr("Add photos: {label}", { label })}>{busy ? tr("Adding…") : has ? tr("＋ Add") : tr("＋ Photos")}</button>
        </div>
      </div>
      {shots.map((e, i) => (
        <button key={e.id} className="slot-photo-x" style={{ left: e.x + e.width - 22, top: e.y + 2 }} disabled={busy} onClick={(ev) => {
          // the button goes with its photo: hand the keyboard back to the board, so that Ctrl+Z works at once
          ev.currentTarget.closest<HTMLElement>(".excalidraw")?.focus({ preventScroll: true });
          removePhoto(api, sid, slot, e.id);
        }} title={tr("Remove this photo")} aria-label={tr("Remove photo {n} of {total}: {label}", { n: i + 1, total: shots.length, label })}>×</button>
      ))}
    </>
  );
}

/** The stopwatch on each trial's card. */
function Watches({ s, api, spec }: { s: Section; api: Api; spec: BoardSpec }) {
  const st = getState(api, s.id);
  const timers = s.items.map((_, i) => st.timers?.[i] || null);
  function put(i: number, t: { start?: number; ms?: number } | null) {
    setState(api, s.id, { timers: timers.map((x, j) => (j === i ? t : x)) });
    setText(api, `${s.id}:time:${i}`, t?.ms != null ? `⏱ ${clock(t.ms)}` : t?.start ? tr("⏱ started {when}", { when: new Date(t.start).toLocaleTimeString(uiLocale(), { hour: "2-digit", minute: "2-digit" }) }) : tr("⏱ not started"));
    // a stopped watch writes its time into any table that asked for it, in the column that holds a duration
    if (t?.ms == null) return;
    for (const table of spec.sections.filter((x) => x.kind === "table" && x.feed === s.id)) {
      const col = durationColumn(table.columns);
      if (col >= 0) setBoxText(api, `${table.id}:cell:${i}:${col}`, clock(t.ms));
    }
  }
  return s.items.map((item, i) => {
    const t = timers[i];
    const el = byId(api, `${s.id}:time:${i}`);
    const card = byId(api, `${s.id}:card:${i}`);
    if (!el || !card) return null;
    return (
      <div key={i} className="watch" role="group" aria-label={tr("Stopwatch: {item}", { item })} style={{ left: card.x + 8, top: el.y - 5, width: card.width - 16 }}>
        <span className={`watch-clock ${t?.start ? "run" : ""}`}>⏱ {t?.ms != null ? clock(t.ms) : t?.start ? clock(Date.now() - t.start) : "0:00"}</span>
        {!t && <button className="btn small" onClick={() => put(i, { start: Date.now() })}>{tr("Start")}</button>}
        {t?.start && <button className="btn small" onClick={() => put(i, { ms: Date.now() - t.start! })}>{tr("Stop")}</button>}
        {t?.ms != null && <button className="btn small alt grey" onClick={() => put(i, null)}>{tr("Reset")}</button>}
      </div>
    );
  });
}

/** The wait a Lab asks for between looks, counted down. */
function Wait({ s, api }: { s: Section; api: Api }) {
  const st = getState(api, s.id);
  const left = st.waitFrom && s.waitMinutes ? st.waitFrom + s.waitMinutes * 60000 - Date.now() : null;
  const told = useRef(false);
  useEffect(() => {
    if (left !== null && left <= 0 && !told.current) {
      told.current = true;
      try { new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=").play().catch(() => {}); } catch {}
      if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification(tr("The wait is over"), { body: s.title });
    }
  }, [left, s.title]);
  if (left === null)
    return (
      <button className="btn small alt" onClick={() => { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); told.current = false; setState(api, s.id, { waitFrom: Date.now() }); }}>{tr("Start the {waitMinutes}-minute wait", { waitMinutes: s.waitMinutes })}</button>
    );
  if (left > 0) return <p className="lbl"><b>{clock(left)}</b>{" "}{tr("of the wait left. Keep this page open and Bethel will tell you.")}</p>;
  return <p className="note warm">{tr("The {waitMinutes}-minute wait is over.", { waitMinutes: s.waitMinutes })}</p>;
}

/** The map's tools, in a band along its top edge. */
function MapTools({ s, api, mode, setMode, map }: { s: Section; api: Api; mode: "move" | "pin" | null; setMode: (m: "move" | "pin" | null) => void; map: MapActions }) {
  const st = getState(api, s.id);
  const pins = st.pins || [];
  const [q, setQ] = useState("");
  const [found, setFound] = useState<string | null>(null);
  const area = mapArea(api, s.id);
  const lit = st.layer ?? -1;
  const layers = [{ name: "Base", colour: "#1e1e1e" }, ...s.layers];

  function light(i: number) {
    setState(api, s.id, { layer: i }, false);
    api.updateScene({ appState: { currentItemStrokeColor: layers[i + 1].colour } });
  }
  function compass(km: number) {
    const p = pins[pins.length - 1];
    if (!p || !area || !st.view) return;
    const r = km / kmPerPx(p.lat, st.view.z);
    const at = project(st.view, area, p.lon, p.lat);
    const id = `${s.id}:c${Date.now().toString(36)}`;
    const els = make([
      { type: "ellipse", id, x: at.x - r, y: at.y - r, width: 2 * r, height: 2 * r, strokeColor: "#1e1e1e", backgroundColor: "transparent", strokeWidth: 2, roughness: 0 },
      { type: "text", id: `${id}:t`, x: at.x + r * 0.2, y: at.y - r - 24, text: `${niceKm(km)} · ${(Math.PI * km * km).toFixed(km < 3 ? 2 : 1)} km²`, fontSize: 16, fontFamily: FONT_HAND, strokeColor: "#1e1e1e" },
    ]).map((e) => newElementWith(e, { frameId: s.id, customData: { bethel: { s: s.id, layer: -1 } } }));
    edit(api, () => undefined, els);
  }
  function here(pin = true) {
    if (!navigator.geolocation) return setFound(tr("This device cannot tell Bethel where it is."));
    setFound(tr("Finding you…"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFound(null);
        map.goTo(s.id, pos.coords.longitude, pos.coords.latitude, Math.max(st.view?.z || 0, 14));
        if (pin) addPin(api, s, pos.coords.longitude, pos.coords.latitude);
      },
      () => setFound(tr("Bethel could not get your position. Drop the pin by hand.")),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  async function search() {
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return map.goTo(s.id, Number(m[2]), Number(m[1]), (st.view?.z ?? 0) < 8 ? 11 : undefined);
    if (!q.trim()) return;
    setFound(tr("Looking…"));
    try {
      // OpenStreetMap's place search: one request, only when the student asks for it
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q.trim())}`);
      const hit = ((await r.json()) as { lon: string; lat: string; display_name: string }[])[0];
      if (!hit) return setFound(tr("No place by that name. Try latitude, longitude (31.32, 45.64)."));
      setFound(hit.display_name);
      // from a view of the whole world, come down to the place itself
      map.goTo(s.id, Number(hit.lon), Number(hit.lat), (st.view?.z ?? 0) < 8 ? 11 : undefined);
    } catch {
      setFound(tr("The place search could not be reached. Type latitude, longitude instead (31.32, 45.64)."));
    }
  }
  // the ruler: select a line or arrow drawn on the map and read its length off the ground
  const picked = Object.keys(api.getAppState().selectedElementIds || {});
  const line: El | undefined = picked.length === 1 ? live(api).find((e) => e.id === picked[0] && e.frameId === s.id && (e.type === "line" || e.type === "arrow") && Array.isArray(e.points)) : undefined;
  const length = line && area && st.view ? line.points.slice(1).reduce((sum: number, p: number[], i: number) => sum + distanceKm(unproject(st.view!, area, line.x + line.points[i][0], line.y + line.points[i][1]), unproject(st.view!, area, line.x + p[0], line.y + p[1])), 0) : null;
  function label() {
    if (!line || length === null) return;
    const mid = line.points[Math.floor(line.points.length / 2)];
    const [t] = make([{ type: "text", id: `${s.id}:r${Date.now().toString(36)}`, x: line.x + mid[0] / (line.points.length === 2 ? 2 : 1) + 6, y: line.y + mid[1] / (line.points.length === 2 ? 2 : 1) - 22, text: niceKm(length), fontSize: 16, fontFamily: FONT_HAND, strokeColor: line.strokeColor }]);
    edit(api, () => undefined, [newElementWith(t, { frameId: s.id, customData: { bethel: { s: s.id, layer: tagOf(line)?.layer ?? -1 } } })]);
  }

  return (
    <>
      <div className="tools">
        <button className={`btn small ${mode === "move" ? "" : "alt"}`} onClick={() => setMode(mode === "move" ? null : "move")}>{mode === "move" ? tr("Done moving") : tr("Move the map")}</button>
        <button className="btn small alt" onClick={() => map.zoom(s.id, 1)} aria-label={tr("Zoom the map in")}>＋</button>
        <button className="btn small alt" onClick={() => map.zoom(s.id, -1)} aria-label={tr("Zoom the map out")}>－</button>
        <span className="find">
          <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder={tr("Find a place, or 31.32, 45.64")} aria-label={tr("Find a place")} />
          <button className="btn small alt" onClick={() => void search()}>{tr("Go")}</button>
        </span>
        <button className="btn small alt" onClick={() => here(false)}>{tr("Where I am")}</button>
      </div>
      <div className="tools">
        {(s.pins > 0 || pins.length > 0) && (
          <>
            <span className="lbl"><b>{tr("Pins")}</b> {pins.length}{s.pins ? tr(" of {pins}", { pins: s.pins }) : ""}</span>
            <button className={`btn small ${mode === "pin" ? "" : "alt"}`} onClick={() => setMode(mode === "pin" ? null : "pin")}>{mode === "pin" ? tr("Click the map…") : tr("Pin a site")}</button>
            <button className="btn small alt" onClick={() => here()}>{tr("Pin where I stand")}</button>
            <button className="btn small alt grey" disabled={!pins.length} onClick={() => removeLastPin(api, s.id)}>{tr("Remove last")}</button>
          </>
        )}
        {s.circlesKm.length > 0 && <span className="lbl"><b>{tr("Compass")}</b></span>}
        {s.circlesKm.map((km) => (
          <button key={km} className="btn small alt" disabled={!pins.length} title={pins.length ? "" : tr("Pin a site first")} onClick={() => compass(km)}>{tr("{niceKm} circle", { niceKm: niceKm(km) })}</button>
        ))}
      </div>
      <div className="tools">
        <span className="lbl"><b>{tr("Layers")}</b></span>
        {layers.map((l, n) => {
          const i = n - 1;
          const hidden = (st.hidden || []).includes(i);
          return (
            <span key={n} className={`layer ${lit === i ? "on" : ""}`}>
              <button onClick={() => light(i)} aria-pressed={lit === i} title={tr("Draw on this layer, in its colour")}>
                <i style={{ background: l.colour }} /> {n ? `${n} · ` : ""}{l.name}
              </button>
              <button onClick={() => setLayerHidden(api, s.id, i, !hidden)} aria-label={`${hidden ? tr("Show") : tr("Hide")} ${l.name}`} title={hidden ? tr("Show") : tr("Hide")}>{hidden ? "◌" : "👁"}</button>
            </span>
          );
        })}
        {s.layers.length > 0 && <button className="btn small alt" onClick={() => map.layerPictures(s)}>{tr("Download each layer")}</button>}
      </div>
      {/* one line, always there, so the map does not shift when it has something to say */}
      <div className="lbl say">
        {length !== null ? <><b>{tr("Ruler")}</b>{" "}{tr("· the selected line is")}{" "}<b>{niceKm(length)}</b>{" "}{tr("on the ground.")}{" "}<button className="linkish" onClick={label}>{tr("Label it")}</button></> : found ? <span title={found}>{found}</span> : <><b>{tr("Ruler")}</b>{" "}{tr("· draw a line on the map and select it to read its length.")}</>}
      </div>
    </>
  );
}

/** The places pinned on the map, to be named, under it. */
function MapPins({ s, api, spec }: { s: Section; api: Api; spec: BoardSpec }) {
  const pins = getState(api, s.id).pins || [];
  function feed(i: number, p: { lon: number; lat: number; name: string }) {
    for (const table of spec.sections.filter((x) => x.kind === "table" && x.feed === s.id)) {
      const coord = table.columns.findIndex((c) => /coord|gps|location|lat/i.test(c));
      const name = table.columns.findIndex((c) => /name|point|place|site|landmark|nombre|punto|lugar|sitio/i.test(c));
      if (coord >= 0) setBoxText(api, `${table.id}:cell:${i}:${coord}`, niceCoord(p.lon, p.lat));
      if (name >= 0 && p.name) setBoxText(api, `${table.id}:cell:${i}:${name}`, p.name);
    }
  }
  // a pin dropped on the map (by the overlay) is fed to the tables once it exists
  const fed = useRef(pins.length);
  useEffect(() => {
    for (let i = fed.current; i < pins.length; i++) feed(i, pins[i]);
    fed.current = pins.length;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins.length]);

  function rename(i: number, name: string) {
    const next = pins.map((p, j) => (j === i ? { ...p, name } : p));
    setState(api, s.id, { pins: next });
    feed(i, next[i]);
  }
  if (!pins.length) return null;
  return (
    <div className="pins">
      {pins.map((p, i) => (
        <label key={i} className="pin">
          <span className="pin-n">{i + 1}</span>
          <span className="grow">
            <input className="input" defaultValue={p.name} placeholder={tr("Name this place")} onBlur={(e) => e.target.value !== p.name && rename(i, e.target.value.trim())} />
            <span className="lbl">{niceCoord(p.lon, p.lat)}</span>
          </span>
        </label>
      ))}
    </div>
  );
}
