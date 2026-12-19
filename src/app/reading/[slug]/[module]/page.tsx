import Link from "next/link";
import { courseHref } from "@/lib/links";
import { notFound } from "next/navigation";
import { Room } from "@/components/Room";
import { Mascot } from "@/components/Mascot";
import { ReadingList } from "@/components/ReadingList";
import { getCourse } from "@/lib/server/vault";
import { moduleBooks, READING_PROMPT, readingNotes } from "@/lib/server/reading";
import { renderMarkdown } from "@/lib/markdown";

export const dynamic = "force-dynamic";

/* Lectio: a module's References, read slowly, one a week. */
export default async function ReadingPage({ params, searchParams }: { params: Promise<{ slug: string; module: string }>; searchParams: Promise<{ from?: string }> }) {
  const { slug, module } = await params;
  const { from } = await searchParams;
  const course = getCourse(slug);
  const mod = course?.modules.find((m) => m.number === Number(module));
  if (!course || !mod) notFound();
  const notes = readingNotes(mod);
  const read = mod.references.filter((r) => r.state === "read").length;
  // come from a lesson? the way back goes to it
  const lesson = from ? mod.lessons.find((l) => l.id === from) : null;
  // the books the lessons draw on (an older lesson's Scholar's Library, or the books a newer one quotes), once each
  const library = moduleBooks(mod);
  return (
    <Room
      name="The Reading Room"
      doodles="reader"
      top={
        <div className="row">
          <Mascot kind="worm" size={78} />
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="kicker"><Link href={courseHref(course.slug)}>{course.name}</Link> · Module {mod.numeral} · Reading</div>
            <div className="title-l" style={{ fontSize: 22 }}>{mod.title}</div>
            <div className="lbl">{mod.references.length ? `${read} of ${mod.references.length} read` : "No references"}</div>
          </div>
        </div>
      }
    >
      <p className="lbl" style={{ margin: 0 }}>
        The syllabus names these for this module. They are here whenever you want them, and once the module's first lesson is studied the plan also gives them one session a week. Read slowly, keep one sentence, and the Examiner will ask about the reading at the module's Grand Challenge. If you cannot get hold of one, set it aside.
      </p>
      {mod.references.length ? (
        <ReadingList
          slug={course.slug}
          module={mod.number}
          prompt={READING_PROMPT}
          refs={mod.references.map((r) => ({ index: r.index, html: renderMarkdown(r.text), state: r.state, kept: notes.filter((n) => n.ref === r.text.replace(/:\s*"/g, ', "')).map((n) => n.sentence) }))}
        />
      ) : (
        <div className="note">The syllabus lists no references for this module.</div>
      )}
      {library.length > 0 && (
        <div className="stack" style={{ gap: 6 }}>
          <div className="kicker">Books the lessons draw on</div>
          <div className="panel pad">
            <ul className="stack" style={{ margin: 0, paddingLeft: 18, gap: 4 }}>
              {library.map((b) => (
                <li key={b.key}>
                  <b>{b.title}</b>{b.author ? ` by ${b.author}` : ""}
                  <span className="lbl">
                    {" · "}
                    {b.lessons.map((l, i) => (
                      <span key={l.id}>{i ? ", " : ""}<Link href={`/lesson/${l.id}`}>Lesson {l.number}</Link></span>
                    ))}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {lesson && <Link className="btn" href={`/lesson/${lesson.id}`}>Back to {lesson.title}</Link>}
      <Link className="btn alt" href={courseHref(course.slug)}>Back to the course</Link>
    </Room>
  );
}
