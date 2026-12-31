"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import type { VivaView } from "@/lib/viva/chat";
import { type Professor, shortName } from "@/lib/professor";
import { NeedsAgent } from "./Agent";
import { ProfessorFace } from "./Professor";
import { useBoard } from "./Board";
import type { Mark, TallyRow } from "@/lib/board/marks";
import { questionPart } from "@/lib/times";
import { useMeter } from "./useMeter";
import { useViva, VivaChat } from "./VivaChat";
import { tr, trn } from "@/lib/i18n";

/** May a board be handed in with work still to do on it? The Examiner marks what is missing. */
const ALLOW_UNFINISHED = true;

type Stage = "read" | "exercise" | "viva" | "done";

export function Reader(props: {
  lessonId: string;
  /** the course's professor, who examines */
  by: Professor | null;
  stage: Stage;
  /** the lesson is a board: it is taught and read there, and this is only its Viva Voce, beside it */
  onBoard: boolean;
  /** nothing has been done on the lesson yet */
  untouched: boolean;
  numeral: string;
  number: number;
  /** an examination already under way */
  openViva: VivaView | null;
  /** the board's sections, so that the Examiner's tally can show them */
  sections: { id: string; title: string }[];
  /** an agent is connected, so there is an Examiner to hand the board to */
  hasKey: boolean;
  pages: { title: string; html: string }[];
  exercises: { title: string; html: string }[];
  nextLesson: { href: string; title: string; written: boolean } | null;
  vivaDone: boolean;
  verdict?: string;
  closing: string;
  /** the lesson's name, at the head of the panel beside a board */
  heading?: { kicker: string; title: string };
  reflections: { date: string; after: "read" | "exercise"; text: string }[];
}) {
  const router = useRouter();
  const who = props.by ? shortName(props.by) : tr("The Examiner");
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
  // one run of tabs: the lesson's pages, then the Exercise, then the Viva Voce (which beside a board is all there is)
  const PAGES = props.pages.length;
  const EXERCISE = props.onBoard ? -1 : PAGES;
  const VIVA = props.onBoard ? PAGES : PAGES + 1;
  const [page, setPage] = useState(props.onBoard ? VIVA : props.stage === "exercise" ? EXERCISE : props.stage === "read" ? 0 : VIVA);
  // beside a board, the Viva Voce stays shut until everything on the board is done
  const board = useBoard();
  const finished = board?.todo?.length === 0;
  // beside a board the examination is held here, as a chat; without one it has a room of its own
  const chat = useViva({ lessonId: props.lessonId, open: props.onBoard ? props.openViva : null });
  const { viva } = chat;
  // whose time it is, for the count of how long each part of the lesson takes (with a board, the board keeps the count)
  if (board) board.asking.current = chat.busy ? null : viva ? (questionPart(viva) ?? undefined) : undefined;
  useMeter(props.lessonId, props.untouched, () => ({ id: props.onBoard || page === VIVA ? null : page === EXERCISE ? "exercise" : "reading" }));
  const shut = props.onBoard && stage !== "done" && !viva && !chat.busy && !chat.error && !finished;
  const shown = page;
  const chatting = shown === VIVA && !!viva;
  const [warned, setWarned] = useState(false);
  // the board follows the examination: it shows the marks, and stays with the Examiner until the verdict
  useEffect(() => {
    if (!viva || !board) return;
    board.setMarks(viva.marks ?? null, viva.tally);
    board.setHeld(viva.status === "open");
    if (viva.status === "done") setStage(viva.verdict === "Re-examine" ? "exercise" : "done");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viva]);
  // the button that opens this stands on the board's bar, and says how things are
  const door = stage === "done" ? "past" : shut ? "shut" : finished && !viva ? "ready" : "open";
  const setDoor = board?.setDoor;
  useEffect(() => setDoor?.(door), [setDoor, door]);
  // putting away a finished examination, so that the next look is at where things stand
  const put = props.onBoard && !board?.panel && viva?.status === "done";
  useEffect(() => {
    if (put) chat.close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [put]);
  useEffect(() => {
    if (props.onBoard) return;
    const kept = Number(window.localStorage.getItem(pageKey));
    if (props.stage === "read" && kept > 0 && kept < PAGES) setPage(kept);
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
    if (to === shown) return;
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
      turn(step === "read" ? EXERCISE : VIVA);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  /** Straight from the board to the Examiner: nothing is written up or uploaded a second time. */
  async function handIn() {
    const unfinished = ALLOW_UNFINISHED && !finished;
    setPage(VIVA);
    setWarned(false);
    backToTop();
    // the Examiner's pen is seen at work: each mark lands on the board as he writes it, before he says a word
    let written: Mark[] = [];
    const began = await chat.begin({
      unfinished,
      onMark: (i, mark) => {
        written = [...written.slice(0, i), mark];
        board!.setMarks(written);
      },
      before: async () => {
        if (ask && said.trim()) {
          await api(`/api/lessons/${props.lessonId}`, "POST", { step: "reflect", after: ask, text: said });
          setKept((k) => [...k, { date: tr("Today"), after: ask, text: said }]);
        }
        setAsk(null);
        // held from this moment: what the Examiner reads and what is on the board must be the same thing
        board!.setHeld(true);
        await board!.handIn();
        // a board handed in again is clean until he marks it
        board!.setMarks(null);
        // an unfinished board is no exercise done, so it earns nothing on the way in
        if (unfinished) return;
        if (stage === "read") await api(`/api/lessons/${props.lessonId}`, "POST", { step: "read" });
        if (stage === "read" || stage === "exercise") {
          await api(`/api/lessons/${props.lessonId}`, "POST", { step: "exercise" });
          setStage("viva");
        }
      },
    });
    if (!began) {
      board!.setHeld(false);
      await marksBack();
    }
  }

  /** The marks kept beside the board: those of the last examination that was finished, if there was one. */
  async function marksBack() {
    const kept = await fetch(`/api/board/${props.lessonId}?marks=1`, { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<{ marks: { marks: Mark[]; tally?: TallyRow[] } | null }>) : null)).catch(() => null);
    board!.setMarks(kept?.marks?.marks?.length ? kept.marks.marks : null, kept?.marks?.tally);
  }

  async function startOver() {
    if (!(await chat.abandon())) return;
    board!.setHeld(false);
    await marksBack();
  }

  async function keep() {
    if (!ask || !said.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ reflection: { date: string; after: "read" | "exercise"; text: string } }>(`/api/lessons/${props.lessonId}`, "POST", { step: "reflect", after: ask, text: said });
      setKept((k) => [...k, { ...r.reflection, date: tr("Today") }]);
      setAsk(null);
      play("tap");
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const at = { read: 0, exercise: 1, viva: 2, done: 3 }[stage];
  const next = shown + 1 === EXERCISE ? tr("Exercise") : shown + 1 === VIVA ? tr("Viva Voce") : props.pages[shown + 1]?.title;
  const tab = (i: number, label: string, title: string, done: boolean) => (
    <button key={i} role="tab" aria-selected={shown === i} aria-label={title} title={title} className={`${shown === i ? "on" : ""} ${done ? "past" : ""}`} onClick={() => turn(i)}>
      {done && i >= PAGES ? "✓ " : ""}{label}
    </button>
  );

  return (
    <div className="stack" ref={top}>
      {props.onBoard && props.heading && (
        <div className="lesson-head">
          {props.by ? (
            <div className="panel-professor">
              <ProfessorFace face={props.by.face} size={72} alive />
              <div><b>{props.by.name.replace(/^Professor\s+/i, "")}</b><div className="lbl">{tr("Professor")}</div></div>
            </div>
          ) : (
            <>
              <div className="kicker">{props.heading.kicker}</div>
              <b>{tr("Viva Voce")}</b>
            </>
          )}
        </div>
      )}
      {!props.onBoard && <div className="lesson-bar">
        <div className="seg lesson-tabs" role="tablist" aria-label={tr("The lesson")}>
        {props.pages.map((p, i) => tab(i, String(i + 1), tr("Page {n}: {title}", { n: i + 1, title: p.title }), at > 0))}
        {tab(EXERCISE, tr("Exercise"), tr("Exercise"), at > 1)}
        {tab(VIVA, tr("Viva Voce"), tr("Viva Voce"), at > 2)}
        </div>
      </div>}

      {ask && !chatting && (
        <div className="ora-close enter">
          <label className="field">
            <span className="ora">{props.closing}</span>
            <textarea className="textarea" rows={2} value={said} onChange={(e) => setSaid(e.target.value)} maxLength={1000} placeholder={tr("A line is enough. Or leave it.")} />
          </label>
          {said.trim() && <button className="btn small alt" disabled={busy} onClick={keep}>{tr("Keep this with the lesson")}</button>}
        </div>
      )}

      {shown < PAGES && (
        <>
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
          {!props.exercises.length && <div className="note">{tr("This lesson has no exercise written for it. Do its Lab Protocol, then say so below.")}</div>}
        </>
      )}

      {chatting && (
        <VivaChat
          who={who}
          chat={chat}
          lesson={{ id: props.lessonId, numeral: props.numeral, number: props.number }}
          onAbandon={startOver}
          board={{ sections: props.sections, show: board!.show }}
        />
      )}

      {shut && !board?.todo && <div className="lbl">{tr("The board is still opening…")}</div>}

      {shown === VIVA && shut && !!board?.todo && (
        <details className="todo" open>
          <summary>{trn(board.todo.length, "The Viva Voce opens when the board is complete: {n} section to go", "The Viva Voce opens when the board is complete: {n} sections to go")}</summary>
          <ul>
            {board.todo.map((t) => (
              <li key={t.id}><button onClick={() => board.show(t.id)}>{t.title}</button> <span className="lbl">{t.what.join(", ")}{t.names ? `: ${t.names}` : ""}</span></li>
            ))}
          </ul>
          {ALLOW_UNFINISHED && (
            <div className="stack" style={{ marginTop: 10 }}>
              {!props.hasKey ? (
                <NeedsAgent className="btn small alt" />
              ) : warned ? (
                <>
                  <div>{tr("{who} will see every empty section and unticked box, and will mark them.", { who })}</div>
                  <button className="btn small alt" disabled={busy} onClick={handIn}>{tr("Hand it in as it is")}</button>
                </>
              ) : (
                <button className="btn small alt grey" onClick={() => setWarned(true)}>{tr("Hand it in unfinished")}</button>
              )}
            </div>
          )}
        </details>
      )}

      {shown === VIVA && !viva && (
        <div className="stack enter">
          {stage === "done" && !chat.busy && (
            <div className="note warm">
              <b>{tr("Passed.")}</b> {props.verdict && tr(props.verdict)} {props.vivaDone && <Link href={`/viva/${props.lessonId}`}>{tr("Read {examiner}'s notes", { examiner: props.by ? who : tr("the Examiner") })}</Link>}
            </div>
          )}
          {props.onBoard ? (
            chat.busy ? (
              <div className="lbl" role="status">{tr("Reading your board…")}</div>
            ) : chat.error ? (
              <>
                <div className="note err" role="alert">{chat.error}</div>
                <button className="btn" onClick={handIn}>{tr("Try again")}</button>
              </>
            ) : (
              finished && (
                <>
                  {stage !== "done" && <div className="note warm"><b>{tr("Your board is complete.")}</b>{" "}{tr("{who} reads it as it stands, with every photo, map and drawing on it, and asks you about it.", { who })}</div>}
                  {props.hasKey ? <button className={`btn ${stage === "done" ? "alt" : ""}`} disabled={busy} onClick={handIn}>{stage === "done" ? tr("Sit it again") : tr("Begin the Viva Voce")}</button> : <NeedsAgent />}
                </>
              )
            )
          ) : props.openViva ? (
            <Link className="btn" href={`/viva/${props.lessonId}`}>{tr("Go on with the Viva Voce")}</Link>
          ) : stage === "viva" ? (
            <>
              <div className="note warm"><b>{tr("Ready for the Viva Voce.")}</b>{" "}{tr("{who} will ask about your work. Bring it with you.", { who })}</div>
              <Link className="btn" href={`/viva/${props.lessonId}`}>{tr("Enter the Examination Hall")}</Link>
            </>
          ) : (
            stage !== "done" && <div className="note">{tr("The Viva Voce comes after the exercise. {who} reads your work and asks you about it.", { who })}</div>
          )}
        </div>
      )}

      {!chatting && !props.onBoard && <div className="pager">
        {shown > 0 ? <button className="btn alt" onClick={() => turn(shown - 1)}>{tr("‹ Back")}</button> : <span />}
        {shown === PAGES - 1 && stage === "read" ? (
          // the last page turns like the others: on to the exercise, and that marks the lesson read
          <button className="btn" disabled={busy} onClick={() => mark("read")}><span>{tr("Next: Exercise")}</span> ›</button>
        ) : shown === EXERCISE && at < 2 ? (
          <button className="btn" disabled={busy} onClick={() => mark("exercise")}><span>{tr("I've done the exercise")}</span></button>
        ) : shown < VIVA ? (
          <button className="btn" onClick={() => turn(shown + 1)}><span>{tr("Next: {next}", { next })}</span> ›</button>
        ) : <span />}
      </div>}

      {!chatting && kept.length > 0 && (
        <details className="module">
          <summary><span className="mnum">¶</span><b className="grow">{tr("Your reflections")}</b><span className="pill">{kept.length}</span></summary>
          <div className="pad stack" style={{ gap: 8 }}>
            {kept.map((x, i) => (
              <div key={i}>
                <div className="lbl">{x.date} · {x.after === "read" ? tr("after reading") : tr("after the exercise")}</div>
                <div>{x.text}</div>
              </div>
            ))}
            <div className="lbl">{tr("Kept beside the lesson in your vault. {who} reads them at the Viva Voce.", { who })}</div>
          </div>
        </details>
      )}

      {err && <div className="note err">{err}</div>}

      {props.nextLesson && stage === "done" && (
        <Link href={props.nextLesson.href} className="sess">
          <i style={{ background: "var(--blue)" }} />
          <div className="grow">
            <b>{tr("Next: {title}", { title: props.nextLesson.title })}</b>
            {!props.nextLesson.written && <div className="lbl">{tr("Being written")}</div>}
          </div>
          <span aria-hidden>›</span>
        </Link>
      )}
    </div>
  );
}
