import { claudeReady } from "@/lib/server/claude";
import { notFound } from "next/navigation";
import Link from "next/link";
import { courseHref } from "@/lib/links";
import { VivaHall } from "@/components/VivaHall";
import { professorOf } from "@/lib/server/professor";
import { Room } from "@/components/Room";
import { getCourse, readFile } from "@/lib/server/vault";
import { openVivaFor, publicState } from "@/lib/server/viva";
import { parseDoc } from "@/lib/server/frontmatter";
import { renderMarkdown } from "@/lib/markdown";
import { assetUrlFor } from "@/lib/server/assets";
import { capstoneHours, capstoneId, capstoneState } from "@/lib/server/plan";
import { allEvents } from "@/lib/server/events";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";

type VivaView = import("@/lib/viva/chat").VivaView;

/* The Capstone Defence: the last examination of a course, held in the same hall as every Viva Voce. */
export default async function CapstonePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const course = getCourse(slug);
  if (!course || !course.capstone) notFound();
  const state = capstoneState(course, allEvents());
  const id = capstoneId(course.slug);
  const open = openVivaFor(id);
  const brief = renderMarkdown(course.capstone, { assetUrl: assetUrlFor });

  if (state.state === "locked" && !open)
    return (
      <Room name={tr("The Examination Hall")} doodles="viva" top={<><div className="kicker">{tr("{name} · Capstone", { name: course.name })}</div><div className="title-l" style={{ fontSize: 20 }}>{course.capstoneTitle}</div></>}>
        <div className="note">{tr("The Capstone Defence opens when every module is finished. The course is complete only once the Capstone is defended.")}</div>
        <article className="prose" dangerouslySetInnerHTML={{ __html: brief }} />
        <Link className="btn alt" href={courseHref(course.slug)}>{tr("Back to the course")}</Link>
      </Room>
    );

  const past = course.capstoneVivaPath ? renderMarkdown(parseDoc(readFile(course.capstoneVivaPath)).body, { assetUrl: assetUrlFor }) : null;
  return (
    <VivaHall
      by={professorOf(course)}
      lesson={{ id, title: course.capstoneTitle || tr("The Final Capstone"), number: 0, numeral: "", course: course.name, hours: capstoneHours(course), verdict: course.capstoneVerdict }}
      stage="viva"
      open={open ? (publicState(open) as unknown as VivaView) : null}
      past={past}
      hasKey={claudeReady()}
      capstone={{ brief, back: courseHref(course.slug) }}
    />
  );
}
