"use client";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { streamPost } from "@/lib/client/api";
import { drawFace, pose } from "@/lib/face";
import { Voice } from "@/lib/lecture/voice";
import type { Face, Professor } from "@/lib/professor";
import { tr } from "@/lib/i18n";

/** How long after the last sound the eyes stay on the student, in milliseconds: longer than any pause inside a speech. */
const HOLD = 2000;

/** A professor's face. `alive`: it blinks and its eyes follow the pointer; `mouth` is asked, many times a second, how far
 *  the mouth is open (0 to 1). */
export function ProfessorFace({ face, size = 96, alive = false, mouth, name }: { face: Face; size?: number; alive?: boolean; mouth?: () => number; /** said by a screen reader; without it the face is only for show */ name?: string }) {
  const svg = useRef<SVGSVGElement>(null);
  const ask = useRef(mouth);
  ask.current = mouth;
  useEffect(() => {
    const el = svg.current;
    if (!alive || !el) return;
    let raf = 0;
    let at: [number, number] = [0, 0];
    const now: [number, number] = [0, 0];
    let spoke = -Infinity;
    const move = (e: PointerEvent) => {
      const b = el.getBoundingClientRect();
      at = [(e.clientX - b.x - b.width / 2) / 220, (e.clientY - b.y - b.height * 0.54) / 220];
    };
    const away = () => void (at = [0, 0]);
    const frame = (t: number) => {
      raf = requestAnimationFrame(frame);
      const open = ask.current?.() ?? 0;
      if (open > 0) spoke = t;
      // whoever is spoken to is looked at, through the silences between words and sentences too
      const to = t - spoke < HOLD ? [0, 0] : at;
      now[0] += (to[0] - now[0]) * 0.15;
      now[1] += (to[1] - now[1]) * 0.15;
      pose(el, face, now, open, t % 4300 < 130);
    };
    raf = requestAnimationFrame(frame);
    window.addEventListener("pointermove", move, { passive: true });
    document.addEventListener("pointerleave", away);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", move);
      document.removeEventListener("pointerleave", away);
    };
  }, [alive, face]);
  return <svg ref={svg} className="professor-face" width={size} height={size} viewBox="0 0 200 200" {...(name ? { role: "img", "aria-label": name } : { "aria-hidden": true })} dangerouslySetInnerHTML={{ __html: drawFace(face) }} />;
}

/** The professor on the course's page: who they are, and what they say when first met. An older course
 *  has none until the student asks, since appointing one uses their Claude plan. */
export function ProfessorCard({ slug, p, hasKey, appointing, failed, may }: { slug: string; p: Professor | null; hasKey: boolean; /** being appointed now */ appointing: boolean; failed: string | null; /** someone else can still be asked for */ may: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(appointing);
  const [err, setErr] = useState(failed);
  const ctl = useRef<AbortController | null>(null);

  async function appoint(another = false) {
    ctl.current?.abort();
    const c = (ctl.current = new AbortController());
    setBusy(true);
    setErr(null);
    try {
      await streamPost(`/api/courses/${slug}/professor${another ? "?another=1" : ""}`, null, () => {}, { signal: c.signal });
      router.refresh();
    } catch (e) {
      if (!c.signal.aborted) setErr((e as Error).message);
    }
    if (!c.signal.aborted) setBusy(false);
  }
  useEffect(() => {
    if (appointing) void appoint(); // follow the one under way
    return () => ctl.current?.abort(); // the work goes on without us
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  if (busy) return <div className="proctor professor" aria-live="polite"><p className="lbl" style={{ margin: 0 }}>{p ? tr("Looking for someone else to teach this course…") : tr("Your professor is on the way: a moment…")}</p></div>;
  if (!p)
    return hasKey ? (
      <div className="proctor professor">
        <p className="lbl" style={{ margin: 0 }}>{err ? tr("Your professor could not be appointed: {err}", { err }) : tr("This course has no professor yet: someone to give its lectures and examine you.")}</p>
        <button className="btn small alt" onClick={() => void appoint()}>{err ? tr("Try again") : tr("Meet your professor")}</button>
      </div>
    ) : null;
  return (
    <div className="proctor professor">
      <Hello p={p} />
      {err && <p className="lbl" role="alert" style={{ margin: 0 }}>{err}</p>}
      {may && hasKey && <button className="linkish professor-other" onClick={() => void appoint(true)}>{tr("Ask for someone else")}</button>}
    </div>
  );
}

function Hello({ p }: { p: Professor }) {
  const voice = useRef<Voice | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);
  const [state, setState] = useState<"still" | "making" | "speaking">("still");
  const [part, setPart] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const stop = () => {
    audio.current?.pause();
    voice.current?.close();
    voice.current = null;
  };
  useEffect(() => stop, [p]);

  function hear() {
    if (state !== "still") {
      stop();
      return setState("still");
    }
    setFailed(false);
    setState("making");
    const a = (audio.current = new Audio());
    const v: Voice = new Voice({ version: 2, language: p.language, say: [], slides: [""], values: [], by: p, lines: [{ text: p.hello, slide: 1, draw: [] }] }, () => {
      if (voice.current !== v) return;
      setPart(v.fetching);
      const said = v.lines[0];
      if (v.failed) {
        setFailed(true);
        setState("still");
      } else if (said && !a.src) {
        a.src = said.url;
        a.onended = () => setState("still");
        a.play().then(() => setState("speaking"), () => setState("still"));
      }
    }, 1);
    voice.current = v;
    void v.make();
  }
  const mouth = () => {
    const a = audio.current;
    const said = voice.current?.lines[0];
    return state === "speaking" && a && said ? Number(said.loud[Math.floor(a.currentTime * 25)] || 0) / 9 : 0;
  };
  return (
    <div className="professor-row">
      <ProfessorFace face={p.face} size={104} alive mouth={mouth} name={p.name} />
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="kicker">{tr("Your professor")}</div>
        <b className="professor-name">{p.name}</b>
        {p.about && <p className="lbl" style={{ margin: "2px 0 0" }}>{p.about}</p>}
        {p.hello && <p className="professor-hello">“{p.hello}”</p>}
        {p.hello && (
          <button className="btn small alt" onClick={hear} aria-live="polite">
            {state === "speaking" ? tr("Stop") : state === "making" ? (part !== null && part < 1 ? tr("Fetching the voice, just this once: {percent}", { percent: `${Math.floor(part * 100)}%` }) : tr("Clearing my throat…")) : tr("Hear it")}
          </button>
        )}
        {failed && <p className="lbl" style={{ margin: "6px 0 0" }}>{tr("The voice could not be made on this device.")}</p>}
      </div>
    </div>
  );
}
