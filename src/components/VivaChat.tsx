"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, streamPost } from "@/lib/client/api";
import type { Mark } from "@/lib/board/marks";
import { play } from "@/lib/client/sound";
import { rankName, SEALS } from "@/lib/game";
import { renderMarkdown } from "@/lib/markdown";
import { parts, transcript, type ChatItem, type VivaView } from "@/lib/viva/chat";
import { confetti, useReward } from "./Reward";
import { clearDraft, Writer } from "./Writer";
import { tr } from "@/lib/i18n";

const SEAL_NAMES: Record<string, string> = Object.fromEntries(SEALS.map((s) => [s.id, s.name]));
const md = (s: string) => ({ __html: renderMarkdown(s || "") });

/** One key for each thing asked, so a half-written answer is kept with its own question. */
const draftOf = (v: VivaView) => {
  const q = v.questions[v.current];
  return `viva:${v.id}:${v.current}:${q?.followUp ? "f" : q ? q.turns.length : "v"}`;
};

/** The examination itself: begin it, answer, start over. The one place that talks to the server about it. */
export function useViva({ lessonId, open, capstone = false }: { lessonId: string; open: VivaView | null; capstone?: boolean }) {
  const router = useRouter();
  const [viva, setViva] = useState<VivaView | null>(open);
  /** what the Examiner is doing: reading the work, or an answer */
  const [busy, setBusy] = useState<"begin" | "answer" | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [answer, setAnswer] = useState("");
  const [toast, fire] = useReward();
  // the verdict arrives with a stamp and a drum roll once, not each time it is looked at again
  const stamped = useRef("");

  /** `before` runs first (saving the board, say); if it fails, nothing is begun. True once the Viva Voce is open. */
  async function begin({ evidence = "", files = [], unfinished = false, before, onMark }: { evidence?: string; files?: File[]; unfinished?: boolean; before?: () => Promise<void>; /** each mark, as the Examiner writes it on the board */ onMark?: (index: number, mark: Mark) => void } = {}) {
    if (busy) return false;
    setBusy("begin");
    setError(null);
    play("desk");
    try {
      await before?.();
      const f = new FormData();
      f.set("lesson", lessonId);
      f.set("evidence", evidence);
      if (unfinished) f.set("unfinished", "1");
      files.forEach((x) => f.append("files", x));
      const r = await streamPost("/api/viva/start", f, (e) => void (e.type === "mark" && onMark?.(e.index as number, e.mark as Mark)));
      if (!r.viva) throw new Error(tr("No answer came back. Try again."));
      setViva(r.viva as VivaView);
      play("pop");
      router.refresh();
      return true;
    } catch (e) {
      setError((e as Error).message);
      play("notyet");
      return false;
    } finally {
      setBusy(null);
    }
  }

  /** Send the answer; the last one brings the verdict with it. With every answer already in, ask for the verdict alone. */
  async function send() {
    const due = !!viva && viva.current >= viva.questions.length;
    const text = due ? "" : answer.trim();
    if (!viva || (!text && !due) || busy) return;
    let kept = false; // the answer has been graded and saved, so it is not given back if the verdict fails
    setBusy("answer");
    setError(null);
    setPending(text || null);
    setAnswer("");
    play("tap");
    try {
      const r = await streamPost(`/api/viva/${viva.id}/answer`, { answer: text }, (e) => {
        if (e.type !== "graded") return;
        // the feedback on the last answer, ahead of the verdict
        kept = true;
        setPending(null);
        setViva(e.viva as VivaView);
      });
      if (!r.viva) throw new Error(tr("No answer came back. Send it again."));
      const v = r.viva as VivaView;
      setViva(v);
      if (v.status === "done") {
        const failed = v.verdict === "Re-examine";
        if (failed) play("notyet");
        else {
          play("fanfare");
          confetti(v.verdict === "Pass with Distinction" ? 70 : 40);
        }
        const newRank = (r.newRank as string | null) || null;
        const notes: { title: string; glyph: string; sub?: string }[] = [
          { title: failed ? tr("Back to the bench") : capstone ? tr("Capstone defended") : tr("Viva Voce passed"), glyph: failed ? "↺" : "✦" },
          ...(newRank ? [{ title: tr("New rank: {rank}", { rank: rankName(newRank) }), glyph: "⚑", sub: tr("Earned by examined work") }] : []),
          ...((r.newSeals as string[]) || []).map((s) => ({ title: tr("New seal: {seal}", { seal: tr(SEAL_NAMES[s] || s) }), glyph: "★", sub: tr("Added to your cabinet in the Study") })),
        ];
        notes.forEach((n, i) => setTimeout(() => fire(n.title, { glyph: n.glyph, sub: n.sub }), 1200 + i * 3400));
      } else {
        const turns = v.questions.flatMap((x) => x.turns);
        play(turns[turns.length - 1]?.mood === "unconvinced" ? "notyet" : "correct");
      }
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      if (!kept) setAnswer(text);
    } finally {
      setPending(null);
      setBusy(null);
    }
  }

  /** Give up the open Viva Voce. True once it is gone. */
  async function abandon() {
    if (!viva || busy) return false;
    setError(null);
    try {
      await api(`/api/viva/${viva.id}`, "DELETE");
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
    clearDraft(draftOf(viva));
    close();
    router.refresh();
    return true;
  }

  /** Put a finished examination away. */
  function close() {
    setViva(null);
    setAnswer("");
    setError(null);
  }

  return { viva, busy, pending, error, answer, setAnswer, begin, send, abandon, close, toast, stamped };
}

/** The Viva Voce as a chat, in the panel beside a board and in the Examination Hall alike. */
export function VivaChat({
  chat,
  lesson,
  onAbandon,
  capstone = null,
  board = null,
  after,
  who = tr("The Examiner"),
}: {
  /** who examines */
  who?: string;
  chat: ReturnType<typeof useViva>;
  lesson: { id: string; numeral: string; number: number };
  onAbandon: () => void;
  capstone?: { back: string } | null;
  /** the work is on a board: its sections, so that a line of the tally can show its own */
  board?: { sections: { id: string; title: string }[]; show: (section: string) => void } | null;
  /** what stands at the foot of the verdict */
  after?: React.ReactNode;
}) {
  const { viva, busy, pending } = chat;
  const done = viva?.status === "done";
  const due = !!viva && !done && viva.current >= viva.questions.length;
  const end = useRef<HTMLDivElement>(null);
  const verdict = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  // straight to the latest on the way in; after that, each new message slides into view
  const here = useRef(false);
  useLayoutEffect(() => {
    if (done) verdict.current?.scrollIntoView({ behavior: here.current ? "smooth" : "auto", block: "start" });
    else end.current?.scrollIntoView({ behavior: here.current ? "smooth" : "auto", block: "end" });
    here.current = true;
  }, [viva, pending, done]);

  // back to the answer box once the Examiner has spoken
  const waited = useRef(false);
  useEffect(() => {
    if (waited.current && !busy) box.current?.focus({ preventScroll: true });
    waited.current = !!busy;
  }, [busy]);

  if (!viva) return null;
  return (
    <div className="viva-chat">
      {chat.toast}
      <Messages viva={viva} pending={pending} busy={!!busy} who={who} sections={board?.sections} show={board?.show} />
      {done && (
        <div ref={verdict} className="viva-verdict">
          <VerdictCard viva={viva} lesson={lesson} capstone={capstone} onBoard={!!board} stamped={chat.stamped} who={who} after={after} />
        </div>
      )}
      {!done && (
        <div className="composer">
          {chat.error && <div className="note err" role="alert">{chat.error}</div>}
          {due ? (
            !busy && (
              <div className="stack">
                <div className="lbl">{tr("Every answer is in. Only the verdict is left.")}</div>
                <button className="btn small" onClick={chat.send}>{tr("Ask for the verdict")}</button>
              </div>
            )
          ) : (
          <Writer
            label={tr("Your answer")}
            boxRef={box}
            value={chat.answer}
            onChange={chat.setAnswer}
            draftKey={draftOf(viva)}
            minHeight="86px"
            disabled={!!busy}
            onSubmit={chat.send}
            placeholder={busy ? tr("{who} is reading…", { who }) : tr("Your answer")}
            footer={<button className="btn small" disabled={!!busy || !chat.answer.trim()} onClick={chat.send}>{tr("Send")}</button>}
          />
          )}
          <StartOver onAbandon={onAbandon} disabled={!!busy} />
        </div>
      )}
      <div ref={end} />
    </div>
  );
}

function StartOver({ onAbandon, disabled }: { onAbandon: () => void; disabled: boolean }) {
  const [sure, setSure] = useState(false);
  return (
    <div className="start-over">
      {sure ? (
        <>
          <button className="really" disabled={disabled} onClick={onAbandon}>{tr("Really start over")}</button>
          <button disabled={disabled} onClick={() => setSure(false)}>{tr("Keep going")}</button>
        </>
      ) : (
        <button disabled={disabled} onClick={() => setSure(true)}>{tr("Start over")}</button>
      )}
    </div>
  );
}

/** The Examiner at work on something: three dots. */
function Typing({ who = tr("The Examiner") }: { who?: string }) {
  return (
    <div className="msg ex" role="status" aria-label={tr("{who} is reading", { who })}>
      <span className="typing"><i /><i /><i /></span>
    </div>
  );
}

/** Everything said so far. Kept apart from the answer box, so that typing does not lay it out again. */
const Messages = memo(function Messages({ viva, pending, busy, who, sections, show }: { who: string; viva: VivaView; pending: string | null; busy: boolean; sections?: { id: string; title: string }[]; show?: (section: string) => void }) {
  const items = useMemo<ChatItem[]>(() => [...transcript(viva), ...(pending ? [{ kind: "say" as const, from: "student" as const, md: pending }] : [])], [viva, pending]);
  return (
    <div className="chat" aria-live="polite">
      {/* the run only grows at its end, so a message keeps its place in it */}
      {items.map((item, i) => {
        if (item.kind === "say") return item.from === "student" ? <Bubble key={i} who="me" text={item.md} /> : <Said key={i} text={item.md} tone={item.tone} />;
        if (item.kind === "aside") return <div key={i} className="lbl">{item.text}</div>;
        if (item.kind === "card") return <Attachment key={i} tone={item.tone} title={item.title} text={item.md} folded={item.folded} />;
        if (item.kind === "tally")
          return (
            <section key={i} className="attach">
              <div className="attach-title"><span className="attach-icon" aria-hidden>▦</span><b>{tr("What the board shows")}</b></div>
              <div className="tally">
                {item.rows.map((r) => {
                  const id = show && sections?.find((s) => s.title === r.title)?.id;
                  const line = <><span>{r.title}</span><span className={`pen-${r.pen}`}>{r.finding}</span></>;
                  return id ? <button key={r.title} title={tr("Show it on the board")} onClick={() => show(id)}>{line}</button> : <div key={r.title}>{line}</div>;
                })}
              </div>
            </section>
          );
        return null; // the verdict is laid after the chat, by itself
      })}
      {busy && <Typing who={who} />}
    </div>
  );
});

/** One of the Examiner's messages: the words in a bubble, each table and callout as a card of its own beneath. */
function Said({ text, tone }: { text: string; tone?: "ok" | "meh" }) {
  return (
    <>
      {parts(text).map((p, i) =>
        p.kind === "prose" ? <Bubble key={i} who="ex" tone={tone} text={p.md} /> : p.kind === "table" ? <Attachment key={i} title={tr("Table")} icon="▦" text={p.md} /> : <Attachment key={i} tone={p.tone} title={p.title} text={p.md} />,
      )}
    </>
  );
}

function Bubble({ who, text, tone = "" }: { who: "ex" | "me"; text: string; tone?: string }) {
  return (
    <div className={`msg ${who} ${tone}`}>
      <div className="prose" dangerouslySetInnerHTML={md(text)} />
    </div>
  );
}

const ICONS: Record<string, string> = { tip: "✦", important: "✦", question: "?", warning: "!", danger: "!", failure: "✕", bug: "✕", check: "✓", success: "✓", quote: "❝", abstract: "≡", info: "i", example: "◆" };

/** A card in the chat. The callout's own colour comes with its class; its frame is this card's. */
function Attachment({ title, text, tone = "", icon, folded = false }: { title: string; text: string; tone?: string; icon?: string; folded?: boolean }) {
  const head = (
    <>
      <span className="attach-icon" aria-hidden>{icon || ICONS[tone] || "✎"}</span>
      {/* a title may hold *emphasis* or a formula, but no blocks */}
      <b dangerouslySetInnerHTML={{ __html: renderMarkdown(title).replace(/^<p>|<\/p>$/g, "") }} />
    </>
  );
  const body = text.trim() && <div className="attach-body prose" dangerouslySetInnerHTML={md(text)} />;
  const look = `attach ${tone ? `toned callout-${tone}` : ""}`;
  return folded ? (
    <details className={look}>
      <summary className="attach-title">{head}</summary>
      {body}
    </details>
  ) : (
    <section className={look}>
      <div className="attach-title">{head}</div>
      {body}
    </section>
  );
}

/** The last thing said: the seal, the mark for each question, and the way on. */
function VerdictCard({ viva, lesson, capstone, onBoard, stamped, after, who }: { who: string; viva: VivaView; lesson: { id: string; numeral: string; number: number }; capstone: { back: string } | null; onBoard: boolean; stamped: React.RefObject<string>; after?: React.ReactNode }) {
  const n = viva.questions.length;
  const [fresh] = useState(stamped.current !== viva.id);
  const [rows, setRows] = useState(fresh ? 0 : n);
  // the dotted-leader tally fills in one row at a time
  useEffect(() => {
    if (!fresh) return;
    stamped.current = viva.id;
    let i = 0;
    const t = setInterval(() => {
      i++;
      setRows(i);
      play("tick");
      if (i >= n) clearInterval(t);
    }, 260);
    return () => clearInterval(t);
  }, [fresh, n, stamped, viva.id]);

  const again = viva.verdict === "Re-examine";
  return (
    <div className="panel pad stack enter" style={{ position: "relative", overflow: "hidden" }}>
      {fresh && <div className="shock" style={{ top: 18 }} />}
      <div className={`seal slam ${again ? "blue" : ""}`}>
        <b style={{ fontSize: 13, letterSpacing: ".1em" }}>{tr("VIVA VOCE")}</b>
        <b style={{ fontSize: viva.verdict === "Pass with Distinction" ? 17 : 22, lineHeight: 1.1, margin: "4px 8px" }}>{viva.verdict === "Pass with Distinction" ? tr("Distinction") : tr(viva.verdict!)}</b>
        <span className="lbl">{capstone ? tr("Capstone") : `${lesson.numeral}.${lesson.number}`}</span>
      </div>
      {viva.summary && <div className="verdict-summary prose" dangerouslySetInnerHTML={md(viva.summary)} />}
      {/* the Hall says it in its header */}
      {onBoard && viva.closing && <div className="verdict-summary prose" dangerouslySetInnerHTML={md(viva.closing)} />}
      <div className="stack" style={{ gap: 6 }}>
        {viva.questions.map((x, i) => {
          const m = x.turns[x.turns.length - 1]?.mood;
          return (
            <div key={i} className={`trow ${rows > i ? "in" : ""}`}>
              <span>{x.kind === "probe" ? tr("Probe") : tr("Question {n}", { n: i + 1 })}</span>
              <span className="lead" />
              <span style={{ color: m === "unconvinced" ? "var(--gold-ink)" : "var(--green)" }}>{m === "impressed" ? tr("Impressed") : m === "satisfied" ? tr("Sound~answer") : tr("Not yet")}</span>
            </div>
          );
        })}
      </div>
      {(viva.resolved || []).map((b) => (
        <div key={b.lesson} className="note warm"><b>{tr("Blind spot resolved:")}</b>{" "}{tr("{title}. It was named in {from}.", { title: b.title, from: b.from })}</div>
      ))}
      {(viva.putRight || []).map((f) => (
        <div key={f.id} className="note warm"><b>{tr("Put right:")}</b>{" "}{tr("{title}. It was marked in {from}.", { title: f.title, from: f.from })}</div>
      ))}
      {again && (
        <div className="note">{tr("Back to the bench. Do the work {examiner} found missing or wrong, then {next}.", { examiner: who === tr("The Examiner") ? tr("the Examiner") : who, next: capstone ? tr("defend the Capstone again") : onBoard ? tr("hand the board in again") : tr("sit the Viva Voce again") })}</div>
      )}
      {capstone && !again && <div className="note warm"><b>{tr("The course is complete.")}</b>{" "}{tr("The work is finished and defended.")}</div>}
      {after}
      {onBoard ? (
        <Link className="btn even" href="/">{tr("Back to Study")}</Link>
      ) : (
        <div className="row2">
          <Link className="btn even" href="/">{tr("Back to Study")}</Link>
          <Link className="btn alt even" href={capstone ? capstone.back : `/lesson/${lesson.id}`}>{capstone ? tr("Course") : tr("Lesson")}</Link>
        </div>
      )}
    </div>
  );
}
