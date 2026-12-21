import { claudeReady } from "@/lib/server/claude";
import { notFound } from "next/navigation";
import { Room } from "@/components/Room";
import { Reader } from "@/components/Reader";
import Link from "next/link";
import { courseHref } from "@/lib/links";
import { getLesson, isLastLesson, readFile } from "@/lib/server/vault";
import { moduleReading, scholarsLibrary, uniqueBooks } from "@/lib/server/reading";
import { parseDoc } from "@/lib/server/frontmatter";
import { lessonPages, renderMarkdown, splitExercises } from "@/lib/markdown";
import { readSpec } from "@/lib/server/board";
import { assetUrlFor } from "@/lib/server/assets";
import { lessonStage, restingUntil } from "@/lib/server/plan";
import { niceDate } from "@/lib/dates";
import { CLOSING_QUESTION, lessonReflections, OPENING_QUESTION } from "@/lib/server/reflections";
import { allEvents } from "@/lib/server/events";

export const dynamic = "force-dynamic";

export default async function LessonPage({ params }: { params: Promise<{ id: string[] }> }) {
  const id = (await params).id.map(decodeURIComponent).join("/");
  const found = getLesson(id);
  if (!found) notFound();
  const { lesson, course, module } = found;
  const { body } = parseDoc(readFile(lesson.path));
  const { main, exercises } = splitExercises(body);
  const r = (md: string) => renderMarkdown(md, { assetUrl: assetUrlFor });
  // one section to a page; the module's introduction is lifted out and shown in the Library instead
  // a board that carries the KPI items shows them there, so the lesson leaves its KPI page out
  const spec = lesson.board ? readSpec(lesson) : null;
  const { module: intro, pages } = lessonPages(main, { hideKpi: !!spec?.sections.some((s) => s.success.length) });
  const events = allEvents();
  const stage = lessonStage(lesson, events);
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

  return (
    <Room
      name="The Reading Room"
      doodles="reader"
      top={
        <>
          <div className="kicker">
            {course.name} · Module {module.numeral} · Lesson {lesson.number}
          </div>
          <div className="title-l" style={{ fontSize: 22 }}>{lesson.title}</div>
          <div className="lbl">{lesson.hours} hours · {module.title}</div>
          {image && <img className="reader-img" src={image} alt="" />}
          <div className="steps" aria-label="Lesson steps">
            {(["read", "exercise", "viva"] as const).map((s, i) => {
              const order = { read: 0, exercise: 1, viva: 2, done: 3 }[stage];
              return (
                <div key={s} className={`step ${order > i ? "done" : order === i ? "now" : ""}`}>
                  {order > i ? "✓ " : ""}
                  {s === "read" ? "Read" : s === "exercise" ? "Exercise" : "Viva Voce"}
                </div>
              );
            })}
          </div>
          {isChallenge && <div className="lbl" style={{ color: "var(--gold-ink)", fontWeight: 800 }}>Grand Challenge · the module is finished when this lesson's Viva Voce is passed</div>}
          {lesson.verdict && <div className="pill gold" style={{ alignSelf: "flex-start" }}>{lesson.verdict}</div>}
          {rest && (
            <div className="note">
              <b>Rest until {niceDate(rest.until)}.</b> The lesson before this one, {rest.after}, asks for a Recovery Period{rest.text ? `: ${rest.text.replace(/[.\s]+$/, "")}` : ""}. The plan keeps it. You may begin early if you choose.
            </div>
          )}
          {readFirst.length > 0 && (
            <div className="note stack" style={{ gap: 6 }}>
              <b>Read first, if you can.</b>
              <span>This lesson draws on these books. Read them now if you can, then come back to the lesson. If you cannot get hold of one, carry on: the lesson quotes what it needs.</span>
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
          {lesson.recoveryText && stage !== "read" && <div className="lbl">Recovery Period after this lesson: {lesson.recoveryText}</div>}
        </>
      }
    >
      <Reader
        lessonId={lesson.id}
        courseSlug={course.slug}
        stage={stage}
        pages={pages.map((p) => ({ title: p.title, html: r(p.md) }))}
        moduleIntroHref={intro ? courseHref(course.slug, `#module-${module.number}`) : null}
        exercises={exercises.map((e) => ({ title: e.title, html: r(e.md) }))}
        hasKey={claudeReady()}
        opening={OPENING_QUESTION}
        closing={CLOSING_QUESTION}
        reflections={lessonReflections(lesson).map((x) => ({ ...x, date: niceDate(x.date) }))}
        nextLesson={upNext}
        vivaDone={!!lesson.vivaPath}
        board={lesson.board}
      />
    </Room>
  );
}
