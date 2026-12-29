import { claudeReady } from "@/lib/server/claude";
import { notFound, redirect } from "next/navigation";
import { VivaHall } from "@/components/VivaHall";
import { professorOf } from "@/lib/server/professor";
import { getLesson, readFile } from "@/lib/server/vault";
import { openVivaFor, publicState } from "@/lib/server/viva";
import type { VivaView } from "@/lib/viva/chat";
import { parseDoc } from "@/lib/server/frontmatter";
import { renderMarkdown } from "@/lib/markdown";
import { assetUrlFor } from "@/lib/server/assets";
import { lessonStage } from "@/lib/server/plan";
import { allEvents } from "@/lib/server/events";

export const dynamic = "force-dynamic";

export default async function VivaPage({ params }: { params: Promise<{ id: string[] }> }) {
  const id = (await params).id.map(decodeURIComponent).join("/");
  const found = getLesson(id);
  if (!found) notFound();
  const { lesson, course, module } = found;
  const open = openVivaFor(id);
  const events = allEvents();
  // a lesson with a board is examined in the panel beside it; only a past examination is read here
  if (lesson.board && (open || !lesson.vivaPath)) redirect(`/lesson/${lesson.id}`);
  const past = lesson.vivaPath ? renderMarkdown(parseDoc(readFile(lesson.vivaPath)).body, { assetUrl: assetUrlFor }) : null;
  return (
    <VivaHall
      by={professorOf(course)}
      lesson={{ id: lesson.id, title: lesson.title, number: lesson.number, numeral: module.numeral, course: course.name, hours: lesson.hours, verdict: lesson.verdict }}
      stage={lessonStage(lesson, events)}
      open={open ? (publicState(open) as unknown as VivaView) : null}
      past={past}
      hasKey={claudeReady()}
      board={lesson.board}
    />
  );
}
