"use client";
import { NeedsAgent } from "./Agent";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Room } from "./Room";
import { Mascot } from "./Mascot";
import { useReward, confetti } from "./Reward";
import { streamPost, api } from "@/lib/client/api";
import { renderMarkdown } from "@/lib/markdown";
import { play } from "@/lib/client/sound";
import { SEALS } from "@/lib/game";
import { Writer, clearDraft } from "./Writer";

type Mood = "impressed" | "satisfied" | "unconvinced";
type Verdict = "Pass with Distinction" | "Pass" | "Re-examine";
export type VivaView = {
  id: string;
  status: "open" | "done";
  lessonId: string;
  opening: string;
  carried?: { lesson: string; from: string; title: string }[];
  resolved?: { lesson: string; from: string; title: string }[];
  precision: string;
  deviation: string;
  blindSpot: { title: string; body: string };
  questions: { title: string; text: string; kind: "stress" | "probe"; turns: { ask: string; answer: string; feedback: string; mood: Mood }[]; followUp: string | null }[];
  current: number;
  timing: { ask: string; answer: string | null; note: string | null };
  verdict: Verdict | null;
  summary: string | null;
  closing: string | null;
  attachments: { name: string }[];
};

type LessonInfo = { id: string; title: string; number: number; numeral: string; course: string; hours: number; verdict: Verdict | null };

const SEAL_NAMES: Record<string, string> = Object.fromEntries(SEALS.map((s) => [s.id, s.name]));

const md = (s: string) => renderMarkdown(s || "");

export function VivaHall({ lesson, stage, open, past, hasKey, capstone = null, board = false, begin: atOnce = false }: { lesson: LessonInfo; stage: string; open: VivaView | null; past: string | null; hasKey: boolean; /** the work is on the lesson's board, so there is no hand-in */ board?: boolean; /** come straight from the board: start */ begin?: boolean; capstone?: { brief: string; back: string } | null }) {
  const router = useRouter();
  const [viva, setViva] = useState<VivaView | null>(open);
  const [mode, setMode] = useState<"intro" | "past">(past && !open && !atOnce ? "past" : "intro");
  const [evidence, setEvidence] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [answer, setAnswer] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [rows, setRows] = useState(0);
  const [toast, fire] = useReward();
  const end = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);

  const done = viva?.status === "done";
  const lastMood = (() => {
    if (!viva) return "neutral";
    if (done) return viva.verdict === "Re-examine" ? "unconvinced" : "proud";
    const turns = viva.questions.flatMap((q) => q.turns);
    return busy ? "neutral" : turns.length ? turns[turns.length - 1].mood : "neutral";
  })();
  const q = viva && viva.current < viva.questions.length ? viva.questions[viva.current] : null;
  const asking = viva && !done ? (q ? q.followUp || q.text : viva.timing.ask) : null;
  const askTitle = viva && !done ? (q ? (q.followUp ? "Follow-up" : q.title) : "Timing audit") : null;

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [viva, pending]);

  // the dotted-leader tally fills in one row at a time
  useEffect(() => {
    if (!done || !viva) return;
    setRows(0);
    const n = viva.questions.length + 1;
    let i = 0;
    const t = setInterval(() => {
      i++;
      setRows(i);
      play("tick");
      if (i >= n) clearInterval(t);
    }, 260);
    return () => clearInterval(t);
  }, [done, viva]);

  async function begin() {
    setBusy(true);
    setErr(null);
    play("desk");
    const f = new FormData();
    f.set("lesson", lesson.id);
    f.set("evidence", evidence);
    files.forEach((x) => f.append("files", x));
    try {
      const r = await streamPost("/api/viva/start", f, () => {});
      setViva(r.viva as VivaView);
      clearDraft(`evidence:${lesson.id}`);
      play("pop");
    } catch (e) {
      setErr((e as Error).message);
      play("notyet");
    } finally {
      setBusy(false);
    }
  }

  // from the board the examination begins by itself, once: a reload must not start a second one
  const begun = useRef(false);
  useEffect(() => {
    if (!atOnce || begun.current || !hasKey) return;
    begun.current = true;
    window.history.replaceState(null, "", window.location.pathname);
    void begin();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function send() {
    if (!viva || !answer.trim() || busy) return;
    const text = answer.trim();
    setBusy(true);
    setErr(null);
    setPending(text);
    setAnswer("");
    play("tap");
    try {
      const r = await streamPost(`/api/viva/${viva.id}/answer`, { answer: text }, () => {});
      const v = r.viva as VivaView;
      setViva(v);
      if (v.status === "done") {
        if (v.verdict === "Re-examine") play("notyet");
        else {
          play("fanfare");
          confetti(v.verdict === "Pass with Distinction" ? 70 : 40);
        }
        const seals = (r.newSeals as string[]) || [];
        const newRank = (r.newRank as string | null) || null;
        const notes: { title: string; glyph: string; sub?: string }[] = [
          { title: v.verdict === "Re-examine" ? "Back to the bench" : capstone ? "Capstone defended" : "Viva Voce passed", glyph: v.verdict === "Re-examine" ? "↺" : "✦" },
          ...(newRank ? [{ title: `New rank: ${newRank}`, glyph: "⚑", sub: "Earned by examined work" }] : []),
          ...seals.map((s) => ({ title: `New seal: ${SEAL_NAMES[s] || s}`, glyph: "★", sub: "Added to your cabinet in the Study" })),
        ];
        notes.forEach((n, i) => setTimeout(() => fire(n.title, { glyph: n.glyph, sub: n.sub }), 1200 + i * 3400));
        router.refresh();
      } else {
        const turns = v.questions.flatMap((x) => x.turns);
        const m = turns[turns.length - 1]?.mood;
        play(m === "unconvinced" ? "notyet" : "correct");
      }
    } catch (e) {
      setErr((e as Error).message);
      setAnswer(text);
    } finally {
      setPending(null);
      setBusy(false);
      setTimeout(() => box.current?.focus(), 50);
    }
  }

  async function abandon() {
    if (!viva) return;
    await api(`/api/viva/${viva.id}`, "DELETE").catch(() => {});
    if (board) return router.push(`/lesson/${lesson.id}`);
    setViva(null);
    setMode("intro");
  }

  const top = (
    <>
      <div className="examiner-wrap">
        <Mascot kind="examiner" size={128} mood={lastMood} busy={busy} />
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="kicker">{lesson.course} · {capstone ? "Capstone Defence" : `${lesson.numeral}.${lesson.number}`}</div>
          <div className="title-l" style={{ fontSize: 18 }}>{lesson.title}</div>
          {asking ? (
            <>
              <div className="lbl" style={{ marginTop: 8, fontWeight: 800, color: "var(--blue)" }}>{askTitle}</div>
              <div className="q" key={asking}>
                {asking.split(/\s+/).map((w, i) => (
                  <span key={i} className="w" style={{ animationDelay: `${Math.min(i, 40) * 0.03}s` }}>{w}&nbsp;</span>
                ))}
              </div>
            </>
          ) : done ? (
            <div className="q" style={{ marginTop: 8 }}>{viva?.closing}</div>
          ) : (
            <div className="q" style={{ marginTop: 8 }}>{busy ? "Reading your work…" : mode === "past" ? "Your last examination is on file." : board ? "Let me see your board." : capstone ? "Bring me the finished Capstone. We'll go through the whole course." : "Bring me your work, and we'll talk it through."}</div>
          )}
        </div>
      </div>
      {viva && !done && (
        <div className="steps" style={{ gridTemplateColumns: `repeat(${viva.questions.length + 1}, minmax(0,1fr))` }}>
          {viva.questions.map((x, i) => (
            <div key={i} className={`step ${i < viva.current ? "done" : i === viva.current ? "now" : ""}`}>{x.kind === "probe" ? "Probe" : `Q${i + 1}`}</div>
          ))}
          <div className={`step ${viva.current >= viva.questions.length ? "now" : ""}`}>Time</div>
        </div>
      )}
    </>
  );

  return (
    <Room name="The Examination Hall" doodles="viva" top={top} roomy>
      {toast}
      {!viva && mode === "past" && past && (
        <div className="stack enter">
          {lesson.verdict && <div className="pill gold" style={{ alignSelf: "flex-start" }}>{lesson.verdict}</div>}
          <article className="prose" dangerouslySetInnerHTML={{ __html: past }} />
          <button className="btn alt" onClick={() => (board ? router.push(`/lesson/${lesson.id}`) : setMode("intro"))}>Sit it again</button>
        </div>
      )}

      {!viva && mode === "intro" && board && (
        <div className="stack enter">
          {!hasKey ? <NeedsAgent /> : err ? (
            <>
              <div className="note err">{err}</div>
              <button className="btn" onClick={begin}>Try again</button>
            </>
          ) : (
            <p className="lbl" style={{ textAlign: "center" }}>The Examiner is reading your board.</p>
          )}
          <Link className="btn alt" href={`/lesson/${lesson.id}`}>Back to the board</Link>
        </div>
      )}

      {!viva && mode === "intro" && !board && (
        <div className="stack enter">
          {stage === "read" && <div className="note">You haven't marked this lesson read yet. You can still sit the Viva Voce if you've done the work.</div>}
          {capstone && (
            <details className="module">
              <summary><span className="mnum">★</span><b className="grow">The Capstone, as the syllabus sets it</b></summary>
              <div className="pad prose" dangerouslySetInnerHTML={{ __html: capstone.brief }} />
            </details>
          )}
            <div className="field">
              <span className="lbl">Your evidence of work: what you did, what you found, what went wrong.</span>
              <Writer
                label="Your evidence of work"
                value={evidence}
                onChange={setEvidence}
                draftKey={`evidence:${lesson.id}`}
                minHeight="55vh"
                disabled={busy}
                placeholder={"## What I did\nI tried the exercise at the kitchen table. First I…\n\n## What went wrong\n…"}
              />
            </div>
            <label className="drop" style={{ cursor: "pointer" }}>
              <input type="file" multiple accept="image/*,application/pdf,.md,.txt" hidden onChange={(e) => setFiles([...(e.target.files || [])])} />
              {files.length ? files.map((f) => f.name).join(", ") : "Attach photos, a PDF or notes (optional)"}
            </label>
            {hasKey ? (
              <button className="btn" disabled={busy || (!evidence.trim() && !files.length)} onClick={begin}>
                {busy ? "The Examiner is reading…" : "Begin the Viva Voce"}
              </button>
            ) : (
              <NeedsAgent />
            )}
          {err && <div className="note err">{err}</div>}
        </div>
      )}

      {viva && (
        <div className="stack">
          <div className="chat" aria-live="polite">
            <Ex html={md(viva.opening)} />
            {(viva.carried || []).length > 0 && (
              <div className="lbl">The Examiner has your earlier blind spots to hand: {viva.carried!.map((b) => b.title).join(", ")}.</div>
            )}
            <Ex who="Critique" html={md(`**Precision.** ${viva.precision}\n\n**Deviation.** ${viva.deviation}`)} />
            {viva.questions.slice(0, Math.min(viva.current + 1, viva.questions.length)).map((x, i) => (
              <div key={i} className="chat">
                <Ex who={x.title} html={md(x.text)} />
                {x.turns.map((t, j) => (
                  <div key={j} className="chat">
                    {j > 0 && <Ex who="Follow-up" html={md(t.ask)} />}
                    <Me text={t.answer} />
                    <Ex who={t.mood === "impressed" ? "Impressed" : t.mood === "satisfied" ? "Satisfied" : "Not yet"} html={md(t.feedback)} cls={t.mood === "unconvinced" ? "meh" : "ok"} />
                  </div>
                ))}
                {x.followUp && <Ex who="Follow-up" html={md(x.followUp)} />}
              </div>
            ))}
            {viva.current >= viva.questions.length && (
              <>
                <Ex who="Blind spot" html={md(`**${viva.blindSpot.title}.** ${viva.blindSpot.body}`)} />
                <Ex who="Timing audit" html={md(viva.timing.ask)} />
                {viva.timing.answer && <Me text={viva.timing.answer} />}
                {viva.timing.note && <Ex html={md(viva.timing.note)} />}
              </>
            )}
            {pending && <Me text={pending} />}
            {busy && (
              <div className="msg ex">
                <span className="typing"><i /><i /><i /></span>
              </div>
            )}
          </div>

          {done && viva.verdict && (
            <div className="panel pad stack enter" style={{ position: "relative", overflow: "hidden" }}>
              <div className="shock" style={{ top: 18 }} />
              <div className={`seal slam ${viva.verdict === "Re-examine" ? "blue" : ""}`}>
                <b style={{ fontSize: 13, letterSpacing: ".1em" }}>VIVA VOCE</b>
                <b style={{ fontSize: viva.verdict === "Pass with Distinction" ? 17 : 22, lineHeight: 1.1, margin: "4px 8px" }}>{viva.verdict === "Pass with Distinction" ? "Distinction" : viva.verdict === "Pass" ? "Pass" : "Re-examine"}</b>
                <span className="lbl">{lesson.numeral}.{lesson.number}</span>
              </div>
              <p style={{ textAlign: "center", margin: 0 }}>{viva.summary}</p>
              <div className="stack" style={{ gap: 6 }}>
                {viva.questions.map((x, i) => {
                  const m = x.turns[x.turns.length - 1]?.mood;
                  return (
                    <div key={i} className={`trow ${rows > i ? "in" : ""}`}>
                      <span>{x.kind === "probe" ? "Probe" : `Question ${i + 1}`}</span>
                      <span className="lead" />
                      <span style={{ color: m === "unconvinced" ? "var(--gold-ink)" : "var(--green)" }}>{m === "impressed" ? "Impressed" : m === "satisfied" ? "Sound" : "Not yet"}</span>
                    </div>
                  );
                })}
                <div className={`trow ${rows > viva.questions.length ? "in" : ""}`}><span>Timing</span><span className="lead" /><span>Noted</span></div>
              </div>
              {(viva.resolved || []).map((b) => (
                <div key={b.lesson} className="note warm"><b>Blind spot resolved:</b> {b.title}. The Examiner named it in {b.from}.</div>
              ))}
              {viva.verdict === "Re-examine" && <div className="note">{capstone ? "Back to the bench: take the Capstone further with the blind spot in mind, then defend it again. Nothing lost." : "Back to the bench: redo the exercise with the blind spot in mind, then defend it again. Nothing lost."}</div>}
              {capstone && viva.verdict && viva.verdict !== "Re-examine" && <div className="note warm"><b>The course is complete.</b> You finished the work and defended it.</div>}
              <div className="row2">
                <Link className="btn" href="/">Back to Study</Link>
                <Link className="btn alt" href={capstone ? capstone.back : `/lesson/${lesson.id}`}>{capstone ? "Course" : "Lesson"}</Link>
              </div>
            </div>
          )}

          {!done && (
            <>
              <div className="field">
                <span className="lbl">{askTitle ? `Your answer: ${askTitle}` : "Your answer"}</span>
                <Writer
                  label="Your answer"
                  boxRef={box}
                  value={answer}
                  onChange={setAnswer}
                  draftKey={`viva:${viva.id}:${viva.current}:${q?.followUp ? "f" : q ? q.turns.length : "t"}`}
                  minHeight="38vh"
                  disabled={busy}
                  onSubmit={send}
                  placeholder={busy ? "The Examiner is thinking…" : "Take the room you need. Headings, lists and **bold** all work."}
                  footer={
                    <button className="btn small" disabled={busy || !answer.trim()} onClick={send}>
                      {busy ? "The Examiner is reading…" : "Send answer"}
                    </button>
                  }
                />
              </div>
              <div className="row" style={{ justifyContent: "flex-end" }}>
                <button className="btn small alt grey" onClick={abandon} disabled={busy}>Start over</button>
              </div>
              {err && <div className="note err">{err}</div>}
            </>
          )}
          <div ref={end} />
        </div>
      )}
    </Room>
  );
}

function Me({ text }: { text: string }) {
  return (
    <div className="msg me">
      <div className="prose" style={{ fontSize: 15 }} dangerouslySetInnerHTML={{ __html: md(text) }} />
    </div>
  );
}

function Ex({ who, html, cls = "" }: { who?: string; html: string; cls?: string }) {
  return (
    <div className={`msg ex ${cls}`}>
      {who && <div className="who">{who}</div>}
      <div className="prose" style={{ fontSize: 15 }} dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}
