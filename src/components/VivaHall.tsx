"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { Verdict, VivaView } from "@/lib/viva/chat";
import { NeedsAgent } from "./Agent";
import { Room } from "./Room";
import { type Professor, shortName } from "@/lib/professor";
import { Mascot } from "./Mascot";
import { ProfessorFace } from "./Professor";
import { questionPart } from "@/lib/times";
import { useMeter } from "./useMeter";
import { useViva, VivaChat } from "./VivaChat";
import { Writer, clearDraft } from "./Writer";
import { tr } from "@/lib/i18n";

type LessonInfo = { id: string; title: string; number: number; numeral: string; course: string; hours: number; verdict: Verdict | null };

/** Where a lesson without a board, and the Capstone, are examined; and where any lesson's past examination is read.
 *  (With a board, the examination itself is held in the panel beside it.) */
export function VivaHall({ lesson, stage, open, past, hasKey, capstone = null, board = false, by }: { /** the course's professor, who examines */ by: Professor | null; lesson: LessonInfo; stage: string; open: VivaView | null; past: string | null; hasKey: boolean; /** the work is on the lesson's board, and is examined there */ board?: boolean; capstone?: { brief: string; back: string } | null }) {
  const router = useRouter();
  const who = by ? shortName(by) : tr("The Examiner");
  const chat = useViva({ lessonId: lesson.id, open, capstone: !!capstone });
  const { viva } = chat;
  const busy = !!chat.busy;
  const [mode, setMode] = useState<"intro" | "past">(past && !open ? "past" : "intro");
  const [evidence, setEvidence] = useState("");
  const [files, setFiles] = useState<File[]>([]);

  // (a lesson opened here first has no reading or exercise counted, so it is never one measured whole)
  useMeter(lesson.id, false, () => ({ id: busy ? null : viva ? questionPart(viva) : mode === "intro" ? "evidence" : null }));

  const done = viva?.status === "done";
  const lastMood = (() => {
    if (!viva) return "neutral";
    if (done) return viva.verdict === "Re-examine" ? "unconvinced" : "proud";
    const turns = viva.questions.flatMap((q) => q.turns);
    return busy ? "neutral" : turns.length ? turns[turns.length - 1].mood : "neutral";
  })();

  async function begin() {
    if (await chat.begin({ evidence, files })) clearDraft(`evidence:${lesson.id}`);
  }

  async function abandon() {
    if (await chat.abandon()) setMode("intro");
  }

  const status = done
    ? viva.closing
    : viva
      ? busy ? viva.current >= viva.questions.length ? tr("Weighing it all up…") : tr("Reading your answer…") : tr("Your examination is under way.")
      : busy ? tr("Reading your work…") : mode === "past" ? tr("Your last examination is on file.") : capstone ? tr("Bring me the finished Capstone. We'll go through the whole course.") : tr("Bring me your work, and we'll talk it through.");

  const top = (
    <div className="examiner-wrap">
      {by ? <ProfessorFace face={by.face} size={120} alive name={by.name} /> : <Mascot kind="examiner" size={128} mood={lastMood} busy={busy} />}
      <div className="grow" style={{ minWidth: 0 }}>
        <div className="kicker">{lesson.course} · {capstone ? tr("Capstone Defence") : `${lesson.numeral}.${lesson.number}`}</div>
        <div className="title-l" style={{ fontSize: 18 }}>{lesson.title}</div>
        <div className="q" style={{ marginTop: 8 }}>{status}</div>
      </div>
    </div>
  );

  return (
    <Room name={tr("The Examination Hall")} doodles="viva" top={top} roomy>
      {!viva && mode === "past" && past && (
        <div className="stack enter">
          {lesson.verdict && <div className="pill gold" style={{ alignSelf: "flex-start" }}>{tr(lesson.verdict)}</div>}
          <article className="prose" dangerouslySetInnerHTML={{ __html: past }} />
          <button className="btn alt" onClick={() => (board ? router.push(`/lesson/${lesson.id}`) : setMode("intro"))}>{tr("Sit it again")}</button>
        </div>
      )}

      {!viva && mode === "intro" && (
        <div className="stack enter">
          {stage === "read" && <div className="note">{tr("You haven't marked this lesson read yet. You can still sit the Viva Voce if you've done the work.")}</div>}
          {capstone && (
            <details className="module">
              <summary><span className="mnum">★</span><b className="grow">{tr("The Capstone, as the syllabus sets it")}</b></summary>
              <div className="pad prose" dangerouslySetInnerHTML={{ __html: capstone.brief }} />
            </details>
          )}
            <div className="field">
              <span className="lbl">{tr("Your evidence of work: what you did, what you found, what went wrong.")}</span>
              <Writer
                label={tr("Your evidence of work")}
                value={evidence}
                onChange={setEvidence}
                draftKey={`evidence:${lesson.id}`}
                minHeight="55vh"
                disabled={busy}
                placeholder={tr("## What I did\nI tried the exercise at the kitchen table. First I…\n\n## What went wrong\n…")}
              />
            </div>
            <label className="drop" style={{ cursor: "pointer" }}>
              <input type="file" multiple accept="image/*,application/pdf,.md,.txt" hidden onChange={(e) => setFiles([...(e.target.files || [])])} />
              {files.length ? files.map((f) => f.name).join(", ") : tr("Attach photos, a PDF or notes (optional)")}
            </label>
            {hasKey ? (
              <button className="btn" disabled={busy || (!evidence.trim() && !files.length)} onClick={begin}>
                {busy ? tr("{who} is reading…", { who }) : tr("Begin the Viva Voce")}
              </button>
            ) : (
              <NeedsAgent />
            )}
          {chat.error && <div className="note err">{chat.error}</div>}
        </div>
      )}

      {viva && <VivaChat who={who} chat={chat} lesson={lesson} capstone={capstone} onAbandon={abandon} />}
    </Room>
  );
}
