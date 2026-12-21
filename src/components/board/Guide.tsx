"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { newElementWith } from "@excalidraw/excalidraw";
import type { BoardSpec, Section } from "@/lib/board/spec";
import { clock, words } from "@/lib/board/spec";
import { readBoard } from "@/lib/board/extract";
import { distanceKm, kmPerPx, niceCoord, niceKm, project, unproject } from "@/lib/board/geo";
import { FONT_HAND } from "@/lib/board/layout";
import { addPhoto, addPin, type Api, byId, edit, type El, getState, growSection, live, make, mapArea, removeLastPin, setBoxText, setLayerHidden, setState, setText, showSection, tagOf } from "./scene";

export type MapMode = { sid: string; mode: "move" | "pin" } | null;
export type MapActions = { zoom: (sid: string, dz: number) => void; goTo: (sid: string, lon: number, lat: number, z?: number) => void; layerPictures: (s: Section) => void };

const HINT: Partial<Record<Section["kind"], string>> = {
  excerpt: "Paste the passage into the dashed box (double-click it first), then highlight and annotate with the pencil.",
  slots: "Double-click a dashed box to write in it.",
  table: "Double-click a cell to write in it.",
  drawing: "Draw in this area with the pencil and shapes.",
  figure: "Pick the pieces up, move them, and turn them with the round handle above a selected piece.",
  cards: "Double-click a card to write on it. Drag the cards into order and join them with arrows.",
};

export function Guide({ protocol, spec, api, rev, mapMode, setMapMode, map }: { protocol: string | null; spec: BoardSpec; api: Api; rev: number; mapMode: MapMode; setMapMode: (m: MapMode) => void; map: MapActions }) {
  const [open, setOpen] = useState<string | null>(spec.sections.find((s) => s.kind !== "instruction")?.id ?? null);
  const [page, setPage] = useState<Section | null>(null);
  const [now, setNow] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const work = useMemo(() => readBoard(spec, { elements: live(api) }), [spec, api, rev, now]);
  const anyRunning = spec.sections.some((s) => s.kind === "trials" && ((getState(api, s.id).timers || []).some((t) => t?.start) || getState(api, s.id).waitFrom));
  useEffect(() => {
    if (!anyRunning) return;
    const t = setInterval(() => setNow((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [anyRunning]);

  const kpiTotal = spec.sections.reduce((n, s) => n + s.success.length, 0);
  const kpiMet = spec.sections.reduce((n, s) => n + s.success.filter((_, i) => getState(api, s.id).met?.[i]).length, 0);

  function show(s: Section) {
    setOpen(open === s.id ? null : s.id);
    const f = byId(api, s.id);
    if (f) showSection(api, s.id);
  }

  return (
    // anything pressed in the guide changes the board at once: show it at once, not when the board next reports in
    <aside className="guide" aria-label="Lab guide" onClickCapture={() => setTimeout(() => setNow((n) => n + 1), 0)} onChangeCapture={() => setTimeout(() => setNow((n) => n + 1), 0)}>
      <div className="guide-head">
        <b>Lab guide</b>
        {kpiTotal > 0 && <span className="lbl guide-kpi">KPI {kpiMet} of {kpiTotal}</span>}
        <span className="lbl">{work.filter((w) => !w.empty && w.section.kind !== "instruction").length} of {spec.sections.filter((s) => s.kind !== "instruction").length} begun</span>
      </div>
      {protocol && (
        <details className="guide-sec guide-protocol">
          <summary className="guide-title"><span className="guide-dot na" /><span className="grow">The Lab Protocol in full</span></summary>
          <div className="guide-body prose" dangerouslySetInnerHTML={{ __html: protocol }} />
        </details>
      )}
      {spec.sections.map((s, n) => {
        const w = work[n];
        return (
          <section key={s.id} className={`guide-sec ${open === s.id ? "open" : ""}`}>
            <button className="guide-title" onClick={() => show(s)} aria-expanded={open === s.id}>
              <span className={`guide-dot ${s.kind === "instruction" ? "na" : w.empty ? "" : "on"}`} />
              <span className="grow">{n + 1} · {s.title}</span>
              <span aria-hidden>{open === s.id ? "▾" : "▸"}</span>
            </button>
            {open === s.id && (
              <div className="guide-body">
                {s.instructions && <p className="guide-do">{s.instructions}</p>}
                {s.given.map((g, i) => (
                  <p key={i} className="guide-given"><b>{g.from}</b>{"\n"}{g.text}</p>
                ))}
                {HINT[s.kind] && <p className="lbl">{HINT[s.kind]}</p>}
                {s.kind === "checklist" && <Checklist s={s} api={api} />}
                {s.kind === "prediction" && <Prediction s={s} api={api} text={w.lines[0] || ""} />}
                {s.kind === "statement" && <Count text={(w.lines[0] || "").replace(/\n\(\d+ words.*\)$/, "").replace(/^\(empty\)$/, "")} limit={s.words} hint="Double-click the dashed box to write." />}
                {s.kind === "writing" && (
                  <>
                    <Count text={getState(api, s.id).text || ""} limit={s.words} />
                    <button className="btn small" onClick={() => setPage(s)}>Open the page</button>
                  </>
                )}
                {s.kind === "table" && s.feed && <p className="lbl">Some cells fill themselves from “{spec.sections.find((x) => x.id === s.feed)?.title}”.</p>}
                {s.kind === "trials" && <Trials s={s} api={api} spec={spec} />}
                {s.kind === "photos" && s.items.map((item, j) => <PhotoButton key={j} api={api} sid={s.id} slot={`photo:0:${j}`} label={item} />)}
                {s.success.length > 0 && <Success s={s} api={api} />}
                {s.kind === "map" && <MapPanel s={s} api={api} spec={spec} mode={mapMode?.sid === s.id ? mapMode.mode : null} setMode={(m) => setMapMode(m ? { sid: s.id, mode: m } : null)} map={map} />}
              </div>
            )}
          </section>
        );
      })}
      {page && <Page s={page} api={api} onClose={() => setPage(null)} />}
    </aside>
  );
}

function Count({ text, limit, hint }: { text: string; limit: number; hint?: string }) {
  const n = words(text);
  return (
    <p className="lbl">
      <b style={{ color: limit && n > limit ? "#b3261e" : undefined }}>{n}{limit ? ` / ${limit}` : ""} words</b>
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
  return (
    <div className="stack" style={{ gap: 4 }}>
      {s.items.map((item, i) => (
        <label key={i} className="guide-check">
          <input type="checkbox" checked={!!ticks[i]} onChange={() => toggle(i)} /> {item}
        </label>
      ))}
    </div>
  );
}

// the lesson's KPI items met in this section: the student ticks each one off as they reach it
function Success({ s, api }: { s: Section; api: Api }) {
  const met = getState(api, s.id).met || [];
  function toggle(i: number) {
    setState(api, s.id, { met: s.success.map((_, j) => (j === i ? !met[j] : !!met[j])) });
  }
  return (
    <div className="guide-success">
      <span className="lbl">KPI met here</span>
      {s.success.map((item, i) => (
        <label key={i} className="guide-check">
          <input type="checkbox" checked={!!met[i]} onChange={() => toggle(i)} /> {item}
        </label>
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
  }
  if (st.locked) return <p className="lbl">🔒 Locked {new Date(st.locked).toLocaleString()}. The Examiner sees that you wrote it before you began.</p>;
  return (
    <>
      <p className="lbl">Double-click the dashed box, write your prediction, then lock it. It cannot be changed afterwards.</p>
      <button className="btn small" disabled={empty} onClick={lock}>Lock my prediction</button>
    </>
  );
}

function PhotoButton({ api, sid, slot, label }: { api: Api; sid: string; slot: string; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const has = live(api).some((e) => tagOf(e)?.s === sid && tagOf(e)?.k === `${slot}:shot`);
  return (
    <>
      <input ref={input} type="file" accept="image/*" hidden data-slot={`${sid}:${slot}`} onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (!f) return;
        setBusy(true);
        try { await addPhoto(api, sid, slot, f); } finally { setBusy(false); }
      }} />
      <button className="btn small alt" disabled={busy} onClick={() => input.current?.click()}>{busy ? "Adding…" : `${has ? "Replace" : "Add"} photo: ${label}`}</button>
    </>
  );
}

function Trials({ s, api, spec }: { s: Section; api: Api; spec: BoardSpec }) {
  const st = getState(api, s.id);
  const timers = s.items.map((_, i) => st.timers?.[i] || null);
  function put(i: number, t: { start?: number; ms?: number } | null) {
    setState(api, s.id, { timers: timers.map((x, j) => (j === i ? t : x)) });
    setText(api, `${s.id}:time:${i}`, t?.ms != null ? `⏱ ${clock(t.ms)}` : t?.start ? `⏱ started ${new Date(t.start).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "⏱ not started");
    // a stopped watch writes its time into any table that asked for it
    if (t?.ms == null) return;
    for (const table of spec.sections.filter((x) => x.kind === "table" && x.feed === s.id)) {
      const col = Math.max(0, table.columns.findIndex((c) => /time|durat|separat|minute|second|how long/i.test(c)));
      setBoxText(api, `${table.id}:cell:${i}:${col}`, clock(t.ms));
    }
  }
  const left = st.waitFrom && s.waitMinutes ? st.waitFrom + s.waitMinutes * 60000 - Date.now() : null;
  const told = useRef(false);
  useEffect(() => {
    if (left !== null && left <= 0 && !told.current) {
      told.current = true;
      try { new Audio("data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=").play().catch(() => {}); } catch {}
      if (typeof Notification !== "undefined" && Notification.permission === "granted") new Notification("The wait is over", { body: s.title });
    }
  }, [left, s.title]);
  return (
    <div className="stack" style={{ gap: 8 }}>
      {s.items.map((item, i) => {
        const t = timers[i];
        return (
          <div key={i} className="guide-trial">
            <b>{item}</b>
            {s.timer && (
              <div className="row" style={{ gap: 6 }}>
                <span className={`guide-clock ${t?.start ? "run" : ""}`}>{t?.ms != null ? clock(t.ms) : t?.start ? clock(Date.now() - t.start) : "0:00"}</span>
                {!t && <button className="btn small" onClick={() => put(i, { start: Date.now() })}>Start</button>}
                {t?.start && <button className="btn small" onClick={() => put(i, { ms: Date.now() - t.start! })}>Stop</button>}
                {t?.ms != null && <button className="btn small alt grey" onClick={() => put(i, null)}>Reset</button>}
              </div>
            )}
            {s.photos.map((p, j) => <PhotoButton key={j} api={api} sid={s.id} slot={`photo:${i}:${j}`} label={p} />)}
          </div>
        );
      })}
      {s.waitMinutes > 0 &&
        (left === null ? (
          <button className="btn small alt" onClick={() => { if (typeof Notification !== "undefined" && Notification.permission === "default") void Notification.requestPermission(); told.current = false; setState(api, s.id, { waitFrom: Date.now() }); }}>
            Start the {s.waitMinutes}-minute wait
          </button>
        ) : left > 0 ? (
          <p className="lbl"><b>{clock(left)}</b> of the wait left. Keep this page open and Bethel will tell you.</p>
        ) : (
          <p className="note warm">The {s.waitMinutes}-minute wait is over.</p>
        ))}
    </div>
  );
}

function Page({ s, api, onClose }: { s: Section; api: Api; onClose: () => void }) {
  const [text, setTextValue] = useState(getState(api, s.id).text || "");
  function keep() {
    const t = byId(api, `${s.id}:text`);
    const pageEl = byId(api, `${s.id}:page`);
    if (t && pageEl) {
      const before = pageEl.height;
      edit(api, (e) => (e.id === t.id ? newElementWith(e, { fontFamily: FONT_HAND, strokeColor: "#3a4047" }) : undefined), [], false);
      setText(api, t.id, text.trim() || "Open this page from the Lab guide to write.", pageEl.width - 48);
      const need = Math.max(300, (byId(api, t.id)?.height || 0) + 44);
      edit(api, (e) => (e.id === pageEl.id ? newElementWith(e, { height: need }) : undefined));
      growSection(api, s.id, need - before);
    }
    setState(api, s.id, { text });
    onClose();
  }
  return (
    <div className="page-veil" role="dialog" aria-label={s.title}>
      <div className="page-sheet">
        <div className="row" style={{ justifyContent: "space-between" }}>
          <b>{s.title}</b>
          <Count text={text} limit={s.words} />
        </div>
        {s.instructions && <p className="guide-do">{s.instructions}</p>}
        <textarea autoFocus value={text} onChange={(e) => setTextValue(e.target.value)} placeholder="Write here." spellCheck />
        <div className="row" style={{ justifyContent: "flex-end", gap: 8 }}>
          <button className="btn small alt grey" onClick={onClose}>Discard changes</button>
          <button className="btn small" onClick={keep}>Put it on the board</button>
        </div>
      </div>
    </div>
  );
}

function MapPanel({ s, api, spec, mode, setMode, map }: { s: Section; api: Api; spec: BoardSpec; mode: "move" | "pin" | null; setMode: (m: "move" | "pin" | null) => void; map: MapActions }) {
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
  function feed(i: number, p: { lon: number; lat: number; name: string }) {
    for (const table of spec.sections.filter((x) => x.kind === "table" && x.feed === s.id)) {
      const coord = table.columns.findIndex((c) => /coord|gps|location|lat/i.test(c));
      const name = table.columns.findIndex((c) => /name|point|place|site|landmark/i.test(c));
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
    if (!navigator.geolocation) return setFound("This device cannot tell Bethel where it is.");
    setFound("Finding you…");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setFound(null);
        map.goTo(s.id, pos.coords.longitude, pos.coords.latitude, Math.max(st.view?.z || 0, 14));
        if (pin) addPin(api, s, pos.coords.longitude, pos.coords.latitude);
      },
      () => setFound("Bethel could not get your position. Drop the pin by hand."),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  }
  async function search() {
    const m = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
    if (m) return map.goTo(s.id, Number(m[2]), Number(m[1]), (st.view?.z ?? 0) < 8 ? 11 : undefined);
    if (!q.trim()) return;
    setFound("Looking…");
    try {
      // OpenStreetMap's place search: one request, only when the student asks for it
      const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(q.trim())}`);
      const hit = ((await r.json()) as { lon: string; lat: string; display_name: string }[])[0];
      if (!hit) return setFound("No place by that name. Try latitude, longitude (31.32, 45.64).");
      setFound(hit.display_name);
      // from a view of the whole world, come down to the place itself
      map.goTo(s.id, Number(hit.lon), Number(hit.lat), (st.view?.z ?? 0) < 8 ? 11 : undefined);
    } catch {
      setFound("The place search could not be reached. Type latitude, longitude instead (31.32, 45.64).");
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
    <div className="stack" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
        <button className={`btn small ${mode === "move" ? "" : "alt"}`} onClick={() => setMode(mode === "move" ? null : "move")}>{mode === "move" ? "Done moving" : "Move the map"}</button>
        <button className="btn small alt" onClick={() => map.zoom(s.id, 1)} aria-label="Zoom the map in">＋</button>
        <button className="btn small alt" onClick={() => map.zoom(s.id, -1)} aria-label="Zoom the map out">－</button>
      </div>
      {mode === "move" && <p className="lbl">Drag the map; scroll or pinch to zoom. Your marks stay on the ground they were drawn on.</p>}
      <div className="row" style={{ gap: 6 }}>
        <input className="input" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder="Find a place, or 31.32, 45.64" aria-label="Find a place" />
        <button className="btn small alt" onClick={() => void search()}>Go</button>
      </div>
      <button className="btn small alt" onClick={() => here(false)}>Where I am</button>
      {found && <p className="lbl">{found}</p>}

      <div className="guide-layers">
        <div className="lbl"><b>Layers</b> · you draw on the lit one, in its colour</div>
        {layers.map((l, k) => {
          const i = k - 1;
          const hidden = (st.hidden || []).includes(i);
          return (
            <div key={k} className={`guide-layer ${lit === i ? "on" : ""}`}>
              <button className="grow" onClick={() => light(i)} aria-pressed={lit === i}>
                <i style={{ background: l.colour }} /> {k ? `${k} · ` : ""}{l.name}
              </button>
              <button onClick={() => setLayerHidden(api, s.id, i, !hidden)} aria-label={`${hidden ? "Show" : "Hide"} ${l.name}`} title={hidden ? "Show" : "Hide"}>{hidden ? "◌" : "👁"}</button>
            </div>
          );
        })}
        {s.layers.length > 0 && <button className="btn small alt" onClick={() => map.layerPictures(s)}>Download each layer</button>}
      </div>

      {(s.pins > 0 || pins.length > 0) && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="lbl"><b>Pins</b> · {pins.length}{s.pins ? ` of ${s.pins}` : ""}</div>
          <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
            <button className={`btn small ${mode === "pin" ? "" : "alt"}`} onClick={() => setMode(mode === "pin" ? null : "pin")}>{mode === "pin" ? "Click the map…" : "Pin a site"}</button>
            <button className="btn small alt" onClick={() => here()}>Pin where I stand</button>
            {pins.length > 0 && <button className="btn small alt grey" onClick={() => removeLastPin(api, s.id)}>Remove last</button>}
          </div>
          {pins.map((p, i) => (
            <label key={i} className="guide-pin">
              <span className="guide-pin-n">{i + 1}</span>
              <span className="grow">
                <input className="input" defaultValue={p.name} placeholder="Name this place" onBlur={(e) => e.target.value !== p.name && rename(i, e.target.value.trim())} />
                <span className="lbl">{niceCoord(p.lon, p.lat)}</span>
              </span>
            </label>
          ))}
        </div>
      )}
      {s.circlesKm.length > 0 && (
        <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
          <span className="lbl"><b>Compass</b></span>
          {s.circlesKm.map((km) => (
            <button key={km} className="btn small alt" disabled={!pins.length} title={pins.length ? "" : "Pin a site first"} onClick={() => compass(km)}>{niceKm(km)} circle</button>
          ))}
        </div>
      )}
      <div className="lbl">
        <b>Ruler</b> · {length === null ? "draw a line on the map and select it to read its length." : <>the selected line is <b>{niceKm(length)}</b> on the ground. <button className="btn small alt" onClick={label}>Label it</button></>}
      </div>
    </div>
  );
}
