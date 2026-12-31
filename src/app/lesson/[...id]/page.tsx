import { notFound } from "next/navigation";
import { Room } from "@/components/Room";
import { Board, type BoardNotes } from "@/components/Board";
import { TokenCount } from "@/components/TokenCount";
import { lessonTokens } from "@/lib/server/usage";
import { Reader } from "@/components/Reader";
import { professorOf } from "@/lib/server/professor";
import Link from "next/link";
import { courseHref } from "@/lib/links";
import { getLesson, isLastLesson, readFile } from "@/lib/server/vault";
import { moduleReading, scholarsLibrary, uniqueBooks } from "@/lib/server/reading";
import { parseDoc } from "@/lib/server/frontmatter";
import { exerciseParts, placeTroubles, studentExercise } from "@/lib/exercise";
import { lessonPages, renderMarkdown, splitExercises, shownHeading } from "@/lib/markdown";
import { assetUrlFor } from "@/lib/server/assets";
import { openVivaFor, publicState } from "@/lib/server/viva";
import { readSpec } from "@/lib/server/board";
import { claudeReady } from "@/lib/server/claude";
import type { VivaView } from "@/lib/viva/chat";
import { lessonStage, restingUntil } from "@/lib/server/plan";
import { niceDate } from "@/lib/dates";
import { CLOSING_QUESTION, lessonReflections } from "@/lib/server/reflections";
import { allEvents } from "@/lib/server/events";
import { hoursAt } from "@/lib/times";
import { paces, untouched } from "@/lib/server/times";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default async function LessonPage({ params }: { params: Promise<{ id: string[] }> }) {
  const id = (await params).id.map(decodeURIComponent).join("/");
  const found = getLesson(id);
  if (!found) notFound();
  const { lesson, course, module } = found;
  const { body } = parseDoc(readFile(lesson.path));
  const { main, exercises } = splitExercises(body);
  const r = (md: string) => renderMarkdown(md, { assetUrl: assetUrlFor });
  // one section to a page; the module's introduction is lifted out and shown on the course sheet instead
  // a lesson with a board keeps its Lab Protocol and KPI out of sight: they are the notes its exercise is written from
  const { pages, lab, kpi } = lessonPages(main, { onBoard: lesson.board });
  const events = allEvents();
  const stage = lessonStage(lesson, events);
  const viva = openVivaFor(lesson.id);
  // still inside the Recovery Period of the lesson before? Say so; the door stays open
  const rest = stage === "read" ? restingUntil(course, lesson.id, events) : null;
  const image = lesson.image ? assetUrlFor(lesson.image) : null;
  const idx = module.lessons.findIndex((l) => l.id === lesson.id);
  const nextLesson = module.lessons[idx + 1] || null;
  // as in the vault, the last lesson of a module is where its Grand Challenge is met
  const isChallenge = isLastLesson(module, lesson) && !!module.challenge;
  const upNext = nextLesson ? { href: `/lesson/${nextLesson.id}`, title: nextLesson.title, written: true } : module.planned[0] ? { href: courseHref(course.slug, `#module-${module.number}`), title: module.planned[0].title, written: false } : null;
  // the books this lesson draws on (its Scholar's Library, or the books it quotes), once each; a book already
  // ticked read in the module's list is left out
  const readKeys = new Set(moduleReading(course, module).filter((b) => b.state === "read").map((b) => b.key));
  const readFirst = stage === "read" ? uniqueBooks(scholarsLibrary(body).map((b) => b.book)).filter((b) => !readKeys.has(b.key)) : [];

  const notes = (
    <>
      {isChallenge && <div className="lbl" style={{ color: "var(--gold-ink)", fontWeight: 800 }}>{tr("Grand Challenge · the module is finished when this lesson's Viva Voce is passed")}</div>}
      {lesson.verdict && <div className="pill gold" style={{ alignSelf: "flex-start" }}>{tr(lesson.verdict)}</div>}
      {rest && (
        <div className="note">
          <b>{tr("Rest until {date}.", { date: niceDate(rest.until) })}</b>{" "}{tr("The lesson before this one, {after}, asks for a Recovery Period{how}. The plan keeps it. You may begin early if you choose.", { after: rest.after, how: rest.text ? `: ${rest.text.replace(/[.\s]+$/, "")}` : "" })}</div>
      )}
      {readFirst.length > 0 && (
        <div className="note stack" style={{ gap: 6 }}>
          <b>{tr("Read first, if you can.")}</b>
          <span>{tr("This lesson draws on these books. Read them now if you can, then come back to the lesson. If you cannot get hold of one, carry on: the lesson quotes what it needs.")}</span>
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {readFirst.map((b) => (
              <li key={b.key}>
                <i>{b.title}</i>
                {b.author ? `, ${b.author}` : ""}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
  const tokens = <TokenCount tokens={lessonTokens(lesson.id)} />;
  const reader = (
    <Reader
      lessonId={lesson.id}
      by={professorOf(course)}
      stage={stage}
      onBoard={lesson.board}
      untouched={untouched(lesson)}
      numeral={module.numeral}
      number={lesson.number}
      openViva={viva ? (publicState(viva) as unknown as VivaView) : null}
      sections={lesson.board ? (readSpec(lesson)?.sections || []).map((s) => ({ id: s.id, title: s.title })) : []}
      hasKey={claudeReady()}
      pages={lesson.board ? [] : pages.map((p) => ({ title: shownHeading(p.title), html: r(p.md) }))}
      exercises={exercises.map((e) => ({ title: shownHeading(e.title), html: r(studentExercise(e.md)) }))}
      closing={tr(CLOSING_QUESTION)}
      heading={{ kicker: tr("{name} · Module {numeral} · Lesson {number}", { name: course.name, numeral: module.numeral, number: lesson.number }), title: lesson.title }}
      reflections={lessonReflections(lesson).map((x) => ({ ...x, date: niceDate(x.date) }))}
      nextLesson={upNext}
      vivaDone={!!lesson.vivaPath}
      verdict={lesson.verdict || undefined}
    />
  );

  // a lesson with a board is taught there, and has its exercise there; its Viva Voce opens beside it
  if (lesson.board) {
    // the board's sections carry the exercise out step by step; its text stands in full above them. A lesson whose
    // exercise was never written shows the notes it would have come from, so the student is not left without directions
    const text = exercises.length ? exercises.map((e) => `# ${e.title}\n\n${studentExercise(e.md)}`).join("\n\n") : [lab, kpi].filter(Boolean).join("\n\n");
    // an exercise in the house shape is pinned on the board as notes beside the work instead
    const parts = exercises.length === 1 ? exerciseParts(exercises[0].md) : null;
    const plan = readSpec(lesson);
    const sections = plan?.sections || [];
    // an older plan already copied the warnings into its sections and gave the questions a section of their own:
    // there only the Briefing is pinned, so nothing is said twice
    const fresh = !!plan?.notes;
    const reading = (
      <>
        {image && <img className="reader-img" src={image} alt="" />}
        {notes}
        {pages.map((p, i) => <article key={i} className="prose" dangerouslySetInnerHTML={{ __html: r(p.md) }} />)}
        {tokens}
      </>
    );
    const pinned: BoardNotes | null = parts && sections.length
      ? {
          title: shownHeading(parts.title || exercises[0].title),
          briefing: parts.briefing ? r(parts.briefing) : "",
          troubles: fresh ? placeTroubles(parts.troubles, sections).map((t) => ({ title: t.title, html: r(t.body), section: t.section })) : [],
          friction: parts.friction && (fresh || !sections.some((s) => /socratic|friction/i.test(s.title))) ? r(parts.friction) : "",
        }
      : null;
    return (
      <Board untouched={untouched(lesson)} by={professorOf(course)} held={!!viva} reading={reading} unread={stage === "read"} teach={stage !== "done" && claudeReady()} exercise={text && !pinned ? r(text) : null} notes={pinned} lessonId={lesson.id} back={courseHref(course.slug, `#module-${module.number}`)} title={lesson.title} kicker={tr("{name} · Module {numeral} · Lesson {number}", { name: course.name, numeral: module.numeral, number: lesson.number })} fileName={`Lesson ${lesson.number} - ${lesson.title}`}>
        {reader}
      </Board>
    );
  }

  return (
    <Room
      name={tr("The Reading Room")}
      doodles="reader"
      top={
        <>
          <div className="kicker">
            {tr("{name} · Module {numeral} · Lesson {number}", { name: course.name, numeral: module.numeral, number: lesson.number })}
          </div>
          <div className="title-l" style={{ fontSize: 22 }}>{lesson.title}</div>
          <div className="lbl">{tr("{hours} hours · {title}", { hours: lesson.completed ? lesson.hours : hoursAt(lesson.hours, paces([course], events).get(course.name) ?? null), title: module.title })}</div>
          {image && <img className="reader-img" src={image} alt="" />}
          {notes}
        </>
      }
    >
      {reader}
      {tokens}
    </Room>
  );
}
