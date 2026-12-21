"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import { useBoard } from "./Board";

type Stage = "read" | "exercise" | "viva" | "done";

export function Reader(props: {
  lessonId: string;
  stage: Stage;
  /** the exercise is on the board beside this, so it has no tab here */
  onBoard: boolean;
  /** an examination already under way */
  vivaOpen: boolean;
  pages: { title: string; html: string }[];
  exercises: { title: string; html: string }[];
  nextLesson: { href: string; title: string; written: boolean } | null;
  vivaDone: boolean;
  /** what stands above the first page beside the board (a lesson without a board has it in the room's header) */
  intro?: React.ReactNode;
  verdict?: string;
  closing: string;
  reflections: { date: string; after: "read" | "exercise"; text: string }[];
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>(props.stage);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  // the closing reflection: offered once a step is marked, never required
  const [ask, setAsk] = useState<"read" | "exercise" | null>(null);
  const [said, setSaid] = useState("");
  const [kept, setKept] = useState(props.reflections);
  const top = useRef<HTMLDivElement>(null);
  // the lesson is read a page at a time; the page you were on is kept for when you come back
  const pageKey = `bethel:lesson-page:${props.lessonId}`;
  // one run of tabs: the lesson's pages, then the Exercise (unless it is on the board), then the Viva Voce
  const PAGES = props.pages.length;
  const EXERCISE = props.onBoard ? -1 : PAGES;
  const VIVA = props.onBoard ? PAGES : PAGES + 1;
  const [page, setPage] = useState(props.stage === "exercise" ? (props.onBoard ? 0 : EXERCISE) : props.stage === "read" ? 0 : VIVA);
  // beside a board, the Viva Voce stays shut until everything on the board is done and ticked
  const board = useBoard();
  const finished = board?.todo?.length === 0;
  const shut = props.onBoard && stage !== "done" && !props.vivaOpen && !finished;
  const shown = page === VIVA && shut ? 0 : page;
  useEffect(() => {
    const kept = Number(window.localStorage.getItem(pageKey));
    if ((props.stage === "read" || (props.onBoard && props.stage === "exercise")) && kept > 0 && kept < PAGES) setPage(kept);
    // only on the way in: marking a step turns the page itself
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pageKey]);
  const swipe = useRef<{ x: number; y: number } | null>(null);

  // from the foot of a page, go back up to its start; with the start already in view, the page stays still
  function backToTop() {
    const el = top.current;
    const panel = el?.closest(".lesson-panel");
    if (panel) return panel.scrollTo({ top: 0 });
    if (el && el.getBoundingClientRect().top < 0) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function turn(i: number) {
    const to = Math.max(0, Math.min(VIVA, i));
    if (to === shown || (to === VIVA && shut)) return;
    setPage(to);
    if (to < PAGES) window.localStorage.setItem(pageKey, String(to));
    play("tap");
    backToTop();
  }

  async function mark(step: "read" | "exercise") {
    setBusy(true);
    setErr(null);
    try {
      await api(`/api/lessons/${props.lessonId}`, "POST", { step });
      play("stamp");
      setStage(step === "read" ? "exercise" : "viva");
      setAsk(step);
      setSaid("");
      if (!props.onBoard) turn(step === "read" ? EXERCISE : VIVA);
      else if (finished) turn(VIVA);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Straight from the board to the Examiner: nothing is written up or uploaded a second time. */
  async function begin() {
    setBusy(true);
    setErr(null);
    try {
      if (ask && said.trim()) await api(`/api/lessons/${props.lessonId}`, "POST", { step: "reflect", after: ask, text: said });
      await board!.handIn();
      if (stage === "read") await api(`/api/lessons/${props.lessonId}`, "POST", { step: "read" });
      if (stage === "read" || stage === "exercise") await api(`/api/lessons/${props.lessonId}`, "POST", { step: "exercise" });
      router.push(`/viva/${props.lessonId}?begin=1`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  async function keep() {
    if (!ask || !said.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ reflection: { date: string; after: "read" | "exercise"; text: string } }>(`/api/lessons/${props.lessonId}`, "POST", { step: "reflect", after: ask, text: said });
      setKept((k) => [...k, { ...r.reflection, date: "Today" }]);
      setAsk(null);
      play("tap");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const at = { read: 0, exercise: 1, viva: 2, done: 3 }[stage];
  const next = shown + 1 === EXERCISE ? "Exercise" : shown + 1 === VIVA ? "Viva Voce" : props.pages[shown + 1]?.title;
  const tab = (i: number, label: string, title: string, done: boolean) => (
    <button key={i} role="tab" aria-selected={shown === i} aria-label={title} title={i === VIVA && shut ? "Opens when everything on the board is done and ticked" : title} disabled={i === VIVA && shut} className={`${shown === i ? "on" : ""} ${done ? "past" : ""} ${i === VIVA && props.onBoard && finished && stage !== "done" ? "glow" : ""}`} onClick={() => turn(i)}>
      {done && i >= PAGES ? "✓ " : ""}{label}
    </button>
  );

  return (
    <div className="stack" ref={top}>
      <div className="seg lesson-tabs" role="tablist" aria-label="The lesson">
        {props.pages.map((p, i) => tab(i, String(i + 1), `Page ${i + 1}: ${p.title}`, at > 0))}
        {!props.onBoard && tab(EXERCISE, "Exercise", "Exercise", at > 1)}
        {tab(VIVA, "Viva Voce", "Viva Voce", at > 2)}
      </div>

      {ask && (
        <div className="ora-close enter">
          <label className="field">
            <span className="ora">{props.closing}</span>
            <textarea className="textarea" rows={2} value={said} onChange={(e) => setSaid(e.target.value)} maxLength={1000} placeholder="A line is enough. Or leave it." />
          </label>
          {said.trim() && <button className="btn small alt" disabled={busy} onClick={keep}>Keep this with the lesson</button>}
        </div>
      )}

      {shown < PAGES && (
        <>
          {shown === 0 && props.intro}
          <article
            key={shown}
            className="prose enter"
            dangerouslySetInnerHTML={{ __html: props.pages[shown].html }}
            onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
            onTouchEnd={(e) => {
              const s0 = swipe.current;
              swipe.current = null;
              if (!s0) return;
              const dx = e.changedTouches[0].clientX - s0.x;
              const dy = e.changedTouches[0].clientY - s0.y;
              if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) turn(shown + (dx < 0 ? 1 : -1));
            }}
          />
        </>
      )}

      {shown === EXERCISE && (
        <>
          {props.exercises.map((e, i) => (
            <article className="prose enter" key={i}>
              <h1>{e.title}</h1>
              <div dangerouslySetInnerHTML={{ __html: e.html }} />
            </article>
          ))}
          {!props.exercises.length && <div className="note">This lesson has no exercise written for it. Do its Lab Protocol, then say so below.</div>}
        </>
      )}

      {shown === VIVA && (
        <div className="stack enter">
          {stage === "done" && (
            <div className="note warm">
              <b>Passed.</b> {props.verdict} {props.vivaDone && <Link href={`/viva/${props.lessonId}`}>Read the Examiner's notes</Link>}
            </div>
          )}
          {props.vivaOpen ? (
            <Link className="btn" href={`/viva/${props.lessonId}`}>Go on with the Viva Voce</Link>
          ) : props.onBoard ? (
            finished && (
              <>
                {stage !== "done" && <div className="note warm"><b>Your board is complete.</b> The Examiner reads it as it stands, with every photo, map and drawing on it, and asks you about it.</div>}
                <button className={`btn ${stage === "done" ? "alt" : ""}`} disabled={busy} onClick={begin}>{busy ? "Handing in your board…" : stage === "done" ? "Sit it again" : "Begin the Viva Voce"}</button>
              </>
            )
          ) : stage === "viva" ? (
            <>
              <div className="note warm"><b>Ready for the Viva Voce.</b> The Examiner will ask about your work. Bring it with you.</div>
              <Link className="btn" href={`/viva/${props.lessonId}`}>Enter the Examination Hall</Link>
            </>
          ) : (
            stage !== "done" && <div className="note">The Viva Voce comes after the exercise. The Examiner reads your work and asks you about it.</div>
          )}
        </div>
      )}

      {shut && !!board?.todo && (
        <details className="todo">
          <summary>The Viva Voce opens when the board is complete: {board.todo.length} {board.todo.length === 1 ? "section" : "sections"} to go</summary>
          <ul>
            {board.todo.map((t) => (
              <li key={t.id}><button onClick={() => board.show(t.id)}>{t.title}</button> <span className="lbl">{t.what.join(", ")}</span></li>
            ))}
          </ul>
        </details>
      )}

      <div className="pager">
        {shown > 0 ? <button className="btn alt" onClick={() => turn(shown - 1)}>‹ Back</button> : <span />}
        {shown === PAGES - 1 && stage === "read" ? (
          // the last page turns like the others: on to the exercise, and that marks the lesson read
          <button className="btn" disabled={busy} onClick={() => mark("read")}><span>{props.onBoard ? "I've read it" : "Next: Exercise"}</span> {!props.onBoard && "›"}</button>
        ) : shown === EXERCISE && at < 2 ? (
          <button className="btn" disabled={busy} onClick={() => mark("exercise")}><span>I've done the exercise</span></button>
        ) : shown < VIVA && !(shown + 1 === VIVA && shut) ? (
          <button className="btn" onClick={() => turn(shown + 1)}><span>Next: {next}</span> ›</button>
        ) : <span />}
      </div>

      {kept.length > 0 && (
        <details className="module">
          <summary><span className="mnum">¶</span><b className="grow">Your reflections</b><span className="pill">{kept.length}</span></summary>
          <div className="pad stack" style={{ gap: 8 }}>
            {kept.map((x, i) => (
              <div key={i}>
                <div className="lbl">{x.date} · {x.after === "read" ? "after reading" : "after the exercise"}</div>
                <div>{x.text}</div>
              </div>
            ))}
            <div className="lbl">Kept beside the lesson in your vault. The Examiner reads them at the Viva Voce.</div>
          </div>
        </details>
      )}

      {err && <div className="note err">{err}</div>}

      {props.nextLesson && stage === "done" && (
        <Link href={props.nextLesson.href} className="sess">
          <i style={{ background: "var(--blue)" }} />
          <div className="grow">
            <b>Next: {props.nextLesson.title}</b>
            {!props.nextLesson.written && <div className="lbl">Being written</div>}
          </div>
          <span aria-hidden>›</span>
        </Link>
      )}
    </div>
  );
}
