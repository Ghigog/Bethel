"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { laserAt, paint, type Pt, sheetSize } from "@/lib/lecture/draw";
import { drawFace, pose } from "@/lib/face";
import { COLOURS, shortName } from "@/lib/professor";
import type { Api } from "./scene";
import { NARROW_BAR, type Teacher as T } from "./useLecture";
import { tr } from "@/lib/i18n";

const clock = (t: number) => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;

/** The professor at the board: their face, their pen, the bar they are started and stopped by, and what they say. The drawing is a
 *  sheet of glass over the board: it takes no pointer, so the student can write on the board around it. */
export function Teacher({ t, api, host, here, held }: { t: T; api: Api; host: React.RefObject<HTMLDivElement | null>; /** a slide of the lecture is being looked at */ here: boolean; held: boolean; }) {
  const { player: p } = t;
  const { by } = p.lecture;
  const name = by ? shortName(by) : tr("Teacher");
  const the = by ? name : tr("the teacher");
  const face = useRef<SVGSVGElement>(null);
  const [root, setRoot] = useState<Element | null>(null);
  const [pane, setPane] = useState<Element | null>(null);
  const [width, setWidth] = useState(1200);
  const canvas = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLInputElement>(null);
  const time = useRef<HTMLSpanElement>(null);
  const heard = useRef(t.heard);
  heard.current = t.heard;
  const away = useRef(held);
  away.current = held;

  useEffect(() => {
    setRoot(host.current?.querySelector(".excalidraw") || null);
    const el = host.current;
    setPane(el);
    if (!el) return;
    const watch = new ResizeObserver(() => setWidth(el.clientWidth));
    watch.observe(el);
    return () => watch.disconnect();
  }, [host]);

  // one look a frame, and a new drawing only when the time or the view has changed
  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    const { corner } = t;
    let raf = 0;
    let last = "";
    const count = p.lecture.slides.length;
    const size = sheetSize(count);
    // where the pen is on the screen, while it is at work, and where the eyes are turned
    let pen: { x: number; y: number; when: number } | null = null;
    const eyes: [number, number] = [0, 0];
    const live = (when: number) => {
      const svg = face.current;
      if (!svg || !by) return;
      let to = [0, 0]; // at the student, when the pen rests
      if (pen && p.phase === "playing" && when - pen.when < 700) {
        const [b, o] = [svg.getBoundingClientRect(), el.getBoundingClientRect()];
        to = [(o.x + pen.x - b.x - b.width / 2) / 160, (o.y + pen.y - b.y - b.height * 0.54) / 160];
      }
      eyes[0] += (to[0] - eyes[0]) * 0.14;
      eyes[1] += (to[1] - eyes[1]) * 0.14;
      pose(svg, by.face, eyes, p.mouth, when % 4300 < 130);
    };
    const frame = (when: number) => {
      raf = requestAnimationFrame(frame);
      live(when);
      const a = api.getAppState();
      const c = corner();
      if (!c) return;
      const now = p.begun ? p.now : p.length;
      const z = a.zoom.value;
      const key = [a.scrollX, a.scrollY, z, a.width, a.height, now, p.begun, p.length, heard.current, away.current].join();
      if (key === last) return;
      last = key;
      const dpr = Math.min(2.5, window.devicePixelRatio || 1);
      const [w, h] = [Math.round(a.width * dpr), Math.round(a.height * dpr)];
      if (el.width !== w || el.height !== h) Object.assign(el, { width: w, height: h });
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, w, h);
      const [x, y] = [(c.x + a.scrollX) * z, (c.y + a.scrollY) * z];
      if (bar.current) bar.current.value = String((p.begun ? now / p.length : 0) * 1000);
      if (time.current) time.current.textContent = `${clock(p.begun ? now : 0)} / ${clock(p.length)}`;
      if (x > a.width || y > a.height || x + size.width * z < 0 || y + size.height * z < 0) return;
      // before it has been given, the finished drawing shows faintly what is to come
      el.style.opacity = p.begun || heard.current ? "1" : "0.35";
      g.setTransform(dpr * z, 0, 0, dpr * z, dpr * x, dpr * y);
      const tip = paint(g, p.scene, count, now);
      const laser = p.begun ? laserAt(p.scene, count, now) : null;
      // while the board is being marked their pen is down there, not here
      if (away.current) return;
      if (laser) shine(g, laser.at, laser.light, z);
      // one hand holds the pen or the pointer, never both
      else if (tip && p.begun) holdPen(g, tip, z, name, by ? COLOURS[by.face.colour] : "#0f5e8c");
      if (laser) pen = { x: x + laser.at[0] * z, y: y + laser.at[1] * z, when };
      else if (tip) pen = { x: x + tip[0] * z, y: y + tip[1] * z, when };
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [api, p, t, root, by, name]);

  const busy = p.phase === "playing" || p.phase === "waiting";
  const v = p.voice;
  const percent = (n: number) => `${Math.floor(n * 100)}%`;
  const wait = p.phase !== "waiting" ? null : v.fetching !== null && v.fetching < 1 ? tr("Fetching the voice, just this once: {percent}", { percent: percent(v.fetching) }) : v.pace === null ? tr("Getting the voice ready…") : tr("Preparing the voice: {percent}", { percent: percent(p.ready) });
  // before Start is pressed, how far what is being made beforehand has come
  const made = v.lines.filter(Boolean).length;
  const early = p.begun || v.failed || v.done ? null : v.fetching !== null && v.fetching < 1 ? tr("Fetching the voice: {percent}", { percent: percent(v.fetching) }) : made || v.pace !== null ? tr("Voice {percent} ready", { percent: percent(made / v.lines.length) }) : null;
  const line = p.lecture.lines[p.saying];
  const show = !held && (here || busy);
  return (
    <>
      {root && createPortal(<canvas ref={canvas} className="lecture-ink" role="img" aria-label={tr("Drawings by {the}: {slides}. What is said is in the transcript.", { the, slides: p.lecture.slides.join(", ") })} />, root)}
      {pane &&
        show &&
        createPortal(
          <div className={`teacher${width < NARROW_BAR ? " narrow" : ""}`}>
            {by && <svg ref={face} className="teacher-face" viewBox="0 0 200 200" role="img" aria-label={by.name} dangerouslySetInnerHTML={{ __html: drawFace(by.face) }} />}
            {busy && !t.following && <button className="btn small" onClick={t.follow}>{tr("Follow {the}", { the })}</button>}
            {v.failed && busy && line && <p className="teacher-caption" aria-live="polite">{line.text}</p>}
            {v.failed && (!busy || p.saying === 0) && (
              <p className="teacher-say">{tr("The voice could not be made on this device, so the lecture is silent.")}{" "}<button className="linkish" onClick={() => v.retry()}>{tr("Try again")}</button>
              </p>
            )}
            {!p.begun ? (
              <div className="teacher-first">
                <button className="btn small teacher-start" onClick={t.play}>{t.heard ? tr("Hear it again") : tr("Start the lecture")}</button>
                {early && <span className="lbl">{early}</span>}
              </div>
            ) : (
              <div className="teacher-bar" role="group" aria-label={tr("The lecture")}>
                <button className="btn small" onClick={t.play}>{busy ? tr("Pause") : p.phase === "over" ? tr("Again") : tr("Play")}</button>
                {wait && <span className="lbl teacher-wait" aria-live="polite">{wait}</span>}
                <input ref={bar} hidden={!!wait} type="range" min={0} max={1000} step={1} defaultValue={0} aria-label={tr("Place in the lecture")} onInput={(e) => t.seek((Number(e.currentTarget.value) / 1000) * p.length)} />
                <span ref={time} className="lbl" hidden={!!wait} />
                <select className="input" value={p.rate} onChange={(e) => p.setRate(Number(e.target.value))} aria-label={tr("Speed")}>
                  {[0.8, 1, 1.2, 1.5].map((r) => <option key={r} value={r}>{r}×</option>)}
                </select>
              </div>
            )}
          </div>,
          pane,
        )}
    </>
  );
}

/** The lesson in words, beside the board: what the professor says, line by line, and the whole lesson as it is written. */
export function Transcript({ t, reading, atEnd, close }: { t: T | null; reading: React.ReactNode; /** the lesson has been read to its end */ atEnd: () => void; close: () => void }) {
  const [whole, setWhole] = useState(false);
  return (
    <aside className={`transcript ${whole || !t ? "whole" : ""}`} aria-label={t ? tr("Transcript") : tr("The lesson")}>
      <header>
        {t ? (
          <div className="seg" role="tablist" aria-label={tr("Transcript")}>
            <button role="tab" aria-selected={!whole} className={whole ? "" : "on"} onClick={() => setWhole(false)}>{tr("Transcript")}</button>
            <button role="tab" aria-selected={whole} className={whole ? "on" : ""} onClick={() => setWhole(true)}>{tr("Whole lesson")}</button>
          </div>
        ) : <b>{tr("The lesson")}</b>}
        <button className="btn small alt" onClick={close}>{tr("Close")}</button>
      </header>
      {t && !whole ? <Lines t={t} /> : <Whole atEnd={atEnd}>{reading}</Whole>}
    </aside>
  );
}

function Whole({ children, atEnd }: { children: React.ReactNode; atEnd: () => void }) {
  const end = useRef<HTMLDivElement>(null);
  const done = useRef(atEnd);
  done.current = atEnd;
  useEffect(() => {
    const watch = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && done.current());
    if (end.current) watch.observe(end.current);
    return () => watch.disconnect();
  }, []);
  return <div className="stack whole-lesson">{children}<div ref={end} style={{ height: 1 }} /></div>;
}

function Lines({ t }: { t: T }) {
  const { player: p } = t;
  const list = useRef<HTMLOListElement>(null);
  const at = p.begun ? p.saying : -1;
  useEffect(() => {
    // (a newer Chrome gives back a promise here, which an effect must not return)
    list.current?.children[at]?.scrollIntoView({ block: "nearest" });
  }, [at]);
  return (
    <ol ref={list}>
      {p.lecture.lines.map((l, i) => (
        <li key={i}>
          <button aria-current={i === at ? "true" : undefined} onClick={() => t.line(i)}>{l.text}</button>
          {!!l.from?.length && (
            <details>
              <summary>{tr("In the lesson")}</summary>
              <p>{l.from.join(" ")}</p>
            </details>
          )}
        </li>
      ))}
    </ol>
  );
}

/** The laser pointer's red spot, the same size however far away the board is. */
function shine(g: CanvasRenderingContext2D, [x, y]: Pt, light: number, zoom: number) {
  g.save();
  g.translate(x, y);
  g.scale(1 / zoom, 1 / zoom);
  g.globalAlpha = Math.max(0, light);
  const glow = g.createRadialGradient(0, 0, 3, 0, 0, 22);
  glow.addColorStop(0, "rgba(255, 30, 30, 0.6)");
  glow.addColorStop(1, "rgba(255, 30, 30, 0)");
  g.fillStyle = glow;
  g.beginPath();
  g.arc(0, 0, 22, 0, 7);
  g.fill();
  g.fillStyle = "#ff1f1f";
  g.beginPath();
  g.arc(0, 0, 6.5, 0, 7);
  g.fill();
  g.fillStyle = "#ffd9d9";
  g.beginPath();
  g.arc(0, 0, 2.4, 0, 7);
  g.fill();
  g.restore();
}

/** The professor's pen, with their name on it, near enough the same size however far away the board is. */
function holdPen(g: CanvasRenderingContext2D, [x, y]: Pt, zoom: number, name: string, colour: string) {
  const s = Math.max(0.5, Math.min(1.1, zoom * 1.15)) / zoom;
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.save();
  g.rotate(-0.75);
  g.fillStyle = colour;
  g.strokeStyle = "#fff";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(0, 0);
  g.lineTo(13, -6);
  g.lineTo(50, -6);
  g.lineTo(50, 6);
  g.lineTo(13, 6);
  g.closePath();
  g.stroke();
  g.fill();
  g.fillStyle = "#fff";
  g.fillRect(13, -6, 3, 12);
  g.restore();
  g.font = '700 15px "M PLUS Rounded 1c", system-ui, sans-serif';
  const w = g.measureText(name).width + 18;
  g.fillStyle = colour;
  g.beginPath();
  g.roundRect(36, -62, w, 25, 12);
  g.fill();
  g.fillStyle = "#fff";
  g.fillText(name, 45, -44);
  g.restore();
}
