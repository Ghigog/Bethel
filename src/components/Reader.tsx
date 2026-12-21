"use client";
import { NeedsAgent } from "./Agent";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api, streamPost } from "@/lib/client/api";
import { renderMarkdown } from "@/lib/markdown";
import { play } from "@/lib/client/sound";
import { Mascot } from "./Mascot";

type Stage = "read" | "exercise" | "viva" | "done";

export function Reader(props: {
  lessonId: string;
  courseSlug: string;
  stage: Stage;
  pages: { title: string; html: string }[];
  moduleIntroHref?: string | null;
  exercises: { title: string; html: string }[];
  hasKey: boolean;
  nextLesson: { href: string; title: string; written: boolean } | null;
  vivaDone: boolean;
  board: boolean;
  opening: string;
  closing: string;
  reflections: { date: string; after: "read" | "exercise"; text: string }[];
}) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>(props.stage);
  const [tab, setTab] = useState<number>(props.stage === "exercise" && props.exercises.length ? props.exercises.length : 0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [writing, setWriting] = useState<string | null>(null);
  const [focus, setFocus] = useState("");
  // the closing reflection: offered once a step is marked, never required
  const [ask, setAsk] = useState<"read" | "exercise" | null>(null);
  const [said, setSaid] = useState("");
  const [kept, setKept] = useState(props.reflections);
  const top = useRef<HTMLDivElement>(null);
  // the lesson is read a page at a time; the page you were on is kept for when you come back
  const pageKey = `bethel:lesson-page:${props.lessonId}`;
  const last = props.pages.length - 1;
  const [page, setPage] = useState(0);
  useEffect(() => {
    const kept = Number(window.localStorage.getItem(pageKey));
    if (kept > 0 && kept <= last) setPage(kept);
  }, [pageKey, last]);
  const swipe = useRef<{ x: number; y: number } | null>(null);
  const exCount = props.exercises.length;
  const NEW = exCount + 1;

  const liveHtml = useMemo(() => (writing ? renderMarkdown(writing.replace(/^```(?:markdown)?\s*\n?/, "")) : ""), [writing]);

  function turn(i: number) {
    const to = Math.max(0, Math.min(last, i));
    if (to === page) return;
    setPage(to);
    window.localStorage.setItem(pageKey, String(to));
    play("tap");
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function pick(i: number) {
    setTab(i);
    play("tap");
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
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
      if (step === "read" && exCount) pick(exCount);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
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

  async function write() {
    setBusy(true);
    setErr(null);
    setWriting("");
    play("whoosh");
    try {
      await streamPost(`/api/lessons/${props.lessonId}/exercise`, { focus }, (e) => {
        if (e.type === "text") setWriting((w) => (w || "") + String(e.text));
      });
      play("correct");
      setFocus("");
      router.refresh();
      setTimeout(() => {
        setWriting(null);
        setTab(exCount + 1);
      }, 400);
    } catch (e) {
      setErr((e as Error).message);
      setWriting(null);
      play("notyet");
    } finally {
      setBusy(false);
    }
  }

  const tabs = ["Lesson", ...props.exercises.map((e) => e.title.replace(/^Exercise\s+([IVXLC]+).*/i, "Exercise $1"))];

  return (
    <div className="stack" ref={top}>
      <div className="tabs seg" role="tablist" style={{ gridAutoColumns: "max-content" }}>
        {tabs.map((t, i) => (
          <button key={i} role="tab" aria-selected={tab === i} className={tab === i ? "on" : ""} onClick={() => pick(i)} style={{ padding: "0 14px" }}>
            {t}
          </button>
        ))}
        {props.hasKey && (
          <button role="tab" aria-selected={tab === NEW} className={tab === NEW ? "on" : ""} onClick={() => pick(NEW)} style={{ padding: "0 14px" }}>
            + New exercise
          </button>
        )}
      </div>

      {(stage === "read" || stage === "exercise") && !ask && <p className="ora">{props.opening}</p>}

      {ask && (
        <div className="ora-close enter">
          <label className="field">
            <span className="ora">{props.closing}</span>
            <textarea className="textarea" rows={2} value={said} onChange={(e) => setSaid(e.target.value)} maxLength={1000} placeholder="A line is enough. Or leave it." />
          </label>
          {said.trim() && <button className="btn small alt" disabled={busy} onClick={keep}>Keep this with the lesson</button>}
        </div>
      )}

      {stage === "viva" && (
        <Link href={`/viva/${props.lessonId}`} className="note warm" style={{ color: "inherit" }}>
          <b>Ready for the Viva Voce.</b> The Examiner will ask about your exercise. Bring your work.
        </Link>
      )}
      {stage === "done" && (
        <div className="note warm">
          <b>Passed.</b> {props.vivaDone && <Link href={`/viva/${props.lessonId}`}>Read the Examiner's notes</Link>}
        </div>
      )}

      {tab === 0 && (
        <>
          {props.pages.length > 1 && (
            <nav className="pager-dots" aria-label="Lesson pages">
              {props.pages.map((p, i) => (
                <button key={i} className={i === page ? "on" : i < page ? "seen" : ""} aria-current={i === page ? "page" : undefined} onClick={() => turn(i)} title={p.title} aria-label={`Page ${i + 1}: ${p.title}`} />
              ))}
            </nav>
          )}
          {props.pages.length > 1 && (
            <div className="lbl">
              Page {page + 1} of {props.pages.length}
            </div>
          )}
          {page === 0 && props.moduleIntroHref && (
            <Link href={props.moduleIntroHref} className="note" style={{ color: "inherit" }}>
              This module's introduction is in the Library, with the module.
            </Link>
          )}
          {props.board && (
            <Link href={`/board/${props.lessonId}`} className="note" style={{ color: "inherit" }}>
              <b>The Lab board.</b> Do this lesson's Lab on its whiteboard. It saves as you draw and you can download it.
            </Link>
          )}
          <article
            key={page}
            className="prose enter"
            dangerouslySetInnerHTML={{ __html: props.pages[page].html }}
            onTouchStart={(e) => { swipe.current = { x: e.touches[0].clientX, y: e.touches[0].clientY }; }}
            onTouchEnd={(e) => {
              const s0 = swipe.current;
              swipe.current = null;
              if (!s0) return;
              const dx = e.changedTouches[0].clientX - s0.x;
              const dy = e.changedTouches[0].clientY - s0.y;
              if (Math.abs(dx) > 70 && Math.abs(dx) > 2 * Math.abs(dy)) turn(page + (dx < 0 ? 1 : -1));
            }}
          />
          <div className="pager">
            {page > 0 ? (
              <button className="btn alt" onClick={() => turn(page - 1)}>‹ Back</button>
            ) : <span />}
            {page < last ? (
              <button className="btn" onClick={() => turn(page + 1)}><span>Next: {props.pages[page + 1].title}</span> ›</button>
            ) : stage === "read" ? (
              // the last page turns like the others: on to the exercise, which marks the lesson read
              <button className="btn" disabled={busy} onClick={() => mark("read")}>
                <span>Next: {exCount ? props.exercises[exCount - 1].title : "The Exercise"}</span> ›
              </button>
            ) : exCount > 0 ? (
              <button className="btn alt" onClick={() => pick(exCount)}>Go to the exercise</button>
            ) : <span />}
          </div>
        </>
      )}

      {tab > 0 && tab <= exCount && (
        <>
          <article className="prose enter" key={tab}>
            <h1>{props.exercises[tab - 1].title}</h1>
            <div dangerouslySetInnerHTML={{ __html: props.exercises[tab - 1].html }} />
          </article>
          {(stage === "read" || stage === "exercise") && (
            <button className="btn" disabled={busy} onClick={() => mark("exercise")}>
              I've done the exercise
            </button>
          )}
          {stage === "viva" && <Link className="btn" href={`/viva/${props.lessonId}`}>Enter the Examination Hall</Link>}
        </>
      )}

      {tab === NEW && (
        <div className="stack enter">
          {writing === null ? (
            <>
              <div className="panel pad row">
                <Mascot kind="worm" size={64} />
                <div className="grow lbl">
                  Claude writes a fresh exercise for this lesson, in the same style as your others. It's saved into the lesson file.
                </div>
              </div>
              <label className="field">
                <span className="lbl">Anything to focus on? (optional)</span>
                <input className="input" name="exercise-focus" autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={focus} onChange={(e) => setFocus(e.target.value)} placeholder="e.g. something I can do at my desk in 30 minutes" maxLength={500} />
              </label>
              <button className="btn" disabled={busy} onClick={write}>Write Exercise {toRoman(exCount + 1)}</button>
            </>
          ) : (
            <div className="stream-box" aria-live="polite">
              {writing ? <div className="prose" dangerouslySetInnerHTML={{ __html: liveHtml }} /> : <span className="typing"><i /><i /><i /></span>}
            </div>
          )}
        </div>
      )}

      {!exCount && tab === 0 && stage !== "read" && stage !== "done" && (
        <div className="note">
          This lesson has no exercise yet.{" "}
          {props.hasKey ? <button className="btn small alt" onClick={() => pick(NEW)}>Write one</button> : <NeedsAgent className="btn small alt" />}{" "}
          <button className="btn small alt grey" disabled={busy} onClick={() => mark("exercise")}>I did my own</button>
        </div>
      )}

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

function toRoman(n: number): string {
  const t: [number, string][] = [[10, "X"], [9, "IX"], [5, "V"], [4, "IV"], [1, "I"]];
  let s = "";
  for (const [v, r] of t) while (n >= v) { s += r; n -= v; }
  return s;
}
