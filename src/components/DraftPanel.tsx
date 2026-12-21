import type { ReactNode } from "react";
import Link from "next/link";
import { CourseCover, shade } from "@/components/Room";
import { DraftStopped, NewCourseForm } from "@/components/Drafting";
import { ModuleBrief } from "@/components/ModuleBrief";
import { ModulePath, type PathStop } from "@/components/ModulePath";
import { ScrollHere } from "@/components/ScrollHere";
import { DRAFT_MODULES } from "@/lib/draft";
import { renderMarkdown } from "@/lib/markdown";
import { claudeReady } from "@/lib/server/claude";
import type { Draft } from "@/lib/server/drafts";
import { DEPTHS } from "@/lib/server/generate";
import { STEP_MODEL, type Step } from "@/lib/server/models";
import { uniqueBooks } from "@/lib/server/reading";
import { toRoman } from "@/lib/server/roman";
import { parseSyllabus, proctorStatement } from "@/lib/server/vault";

/** The model that does a step, by the name the student knows it by. */
const writer = (step: Step) => STEP_MODEL[step][0].toUpperCase() + STEP_MODEL[step].slice(1);

/** The new course screen, on the Study's touch screen in place of the open course. */
export function NewCoursePanel() {
  return (
    <Sheet color="#2FA9DE" label="New course">
      <h1 className="enter" style={{ fontSize: 28 }}>New course</h1>
      <NewCourseForm depths={DEPTHS} hasKey={claudeReady()} />
    </Sheet>
  );
}

/** A course still being drafted, laid out as the course page will be: its module bar, the Proctor's Statement, and each
    module's menu and books. What isn't written yet is greyed out, with the model that writes it. */
export function DraftPanel({ draft }: { draft: Draft }) {
  const opus = writer("syllabus");
  const running = draft.status === "running";
  return (
    <Sheet color={draft.color} label={draft.name}>
      <div className="row enter">
        <CourseCover color={draft.color} icon={draft.icon} size={64} />
        <div className="grow" style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 28 }}>{draft.name}</h1>
          <div className="lbl" style={{ fontSize: 13 }} aria-live="polite">{running ? `${opus} is ${draft.label}…` : "Not finished"}</div>
        </div>
      </div>
      {running ? <DraftBody draft={draft} by={opus} /> : <DraftStopped slug={draft.slug} error={draft.error} hasKey={claudeReady()} />}
    </Sheet>
  );
}

function DraftBody({ draft, by }: { draft: Draft; by: string }) {
  const { part, text } = draft;
  const { modules, capstone } = parseSyllabus(text);
  const proctor = proctorStatement(text);
  const modulesDone = part === "capstone" || part === "hours";
  // the places still to fill: at least as many as this depth has, and always one more until the modules are finished
  const places = modulesDone ? modules.length : Math.max(DRAFT_MODULES[draft.depth] || 0, modules.length + 1);

  const stops: PathStop[] = Array.from({ length: places }, (_, i) => {
    const m = modules[i];
    const numeral = m?.numeral || toRoman(i + 1);
    const writing = part === "module" && i === modules.length - 1;
    const books = m ? uniqueBooks(m.references.map((r) => r.text)) : [];
    return {
      key: `m${i + 1}`,
      label: numeral,
      cls: !m ? "missing" : writing ? "now" : "",
      title: m ? `Module ${numeral}: ${m.title}` : `Module ${numeral}: not written yet`,
      head: (
        <>
          <span className={`mnum ${m ? "" : "missing"}`}>{numeral}</span>
          <span className="grow" style={{ minWidth: 0 }}>
            <b style={{ display: "block" }}>{m ? m.title : `Module ${numeral}`}</b>
            {m?.subtitle && <span className="lbl">{m.subtitle}</span>}
          </span>
          <Mark by={by} state={!m ? "next" : writing ? "now" : "done"} />
        </>
      ),
      body: (
        <div className="pad stack">
          {m && (m.anchor || m.challenge) && <ModuleBrief anchor={m.anchor} challenge={m.challenge} />}
          {!m?.anchor && <Missing title="Anchor" />}
          {!m?.challenge && <Missing title="Challenge" />}
          {m?.apparatus ? (
            <div className="apparatus">
              <div className="kicker">Apparatus</div>
              <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(m.apparatus) }} />
            </div>
          ) : (
            (!m || writing) && <Missing title="Apparatus" />
          )}
          <Missing title="Lessons" note={`${writer("lesson")} writes these when you unlock the module, and ${writer("grandChallenge")} the last one`} />
        </div>
      ),
      foot: (
        <div className="sheet-books">
          <div className="sheet-books-head">
            <span className="kicker">Books for Module {numeral}</span>
          </div>
          {books.map((b) => (
            <div key={b.key} className="sheet-book still">
              <span className="sheet-book-spine" aria-hidden="true" />
              <span className="grow" style={{ minWidth: 0 }}>
                <b>{b.title}</b>
                {b.author && <span className="lbl">{b.author}</span>}
              </span>
            </div>
          ))}
          {!books.length && (
            <div className="sheet-book still missing">
              <span className="sheet-book-spine" aria-hidden="true" />
              <Lines n={1} />
            </div>
          )}
        </div>
      ),
    };
  });

  stops.push({
    key: "capstone",
    label: "★",
    cls: !capstone ? "cap missing" : part === "capstone" ? "cap now" : "cap",
    title: capstone ? "Capstone" : "Capstone: not written yet",
    head: (
      <>
        <span className={`mnum ${capstone ? "" : "missing"}`}>★</span>
        <b className="grow">Capstone</b>
        <Mark by={by} state={part === "capstone" ? "now" : capstone ? "done" : "next"} />
      </>
    ),
    body: <div className="pad stack">{capstone ? <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(capstone) }} /> : <Lines n={3} />}</div>,
  });

  return (
    <ModulePath
      stops={stops}
      idle={
        <div className={`proctor ${proctor ? "" : "missing"}`}>
          <div className="row" style={{ justifyContent: "space-between" }}>
            <div className="kicker">The Proctor's Statement</div>
            {(part === "plan" || part === "proctor") && <Mark by={by} state={part === "plan" ? "next" : "now"} />}
          </div>
          {proctor ? <div className="prose" dangerouslySetInnerHTML={{ __html: renderMarkdown(proctor) }} /> : <Lines n={4} />}
        </div>
      }
    />
  );
}

/** Who writes a piece, and whether they are at it now. A finished piece has no mark. */
function Mark({ by, state }: { by: string; state: "next" | "now" | "done" }) {
  if (state === "done") return null;
  return <span className={`pill ${state === "now" ? "blue" : ""}`}>{state === "now" ? `${by} is writing` : `${by} writes this`}</span>;
}

/** A piece that isn't written yet, in its place on the page. */
function Missing({ title, note }: { title: string; note?: string }) {
  return (
    <div className="apparatus missing">
      <div className="kicker">{title}</div>
      {note ? <div className="lbl">{note}</div> : <Lines n={2} />}
    </div>
  );
}

function Lines({ n }: { n: number }) {
  return (
    <span className="lines" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => <i key={i} />)}
    </span>
  );
}

function Sheet({ color, label, children }: { color: string; label: string; children: ReactNode }) {
  const style = { "--c": color, background: `linear-gradient(180deg, ${shade(color, 16)}, ${color} 140px, ${shade(color, -8)})` } as React.CSSProperties;
  return (
    <section className="course-sheet enter" style={style} aria-label={label}>
      <ScrollHere />
      <Link href="/" scroll={false} className="sheet-close" aria-label="Close">×</Link>
      {children}
    </section>
  );
}
