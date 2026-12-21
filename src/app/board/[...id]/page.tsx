import { notFound } from "next/navigation";
import { getLesson, readFile } from "@/lib/server/vault";
import { parseDoc } from "@/lib/server/frontmatter";
import { readSpec } from "@/lib/server/board";
import { assetUrlFor } from "@/lib/server/assets";
import { lessonPages, renderMarkdown, splitExercises } from "@/lib/markdown";
import { Board } from "@/components/Board";

export const dynamic = "force-dynamic";

export default async function BoardPage({ params }: { params: Promise<{ id: string[] }> }) {
  const id = (await params).id.map(decodeURIComponent).join("/");
  const found = getLesson(id);
  if (!found || !found.lesson.board) notFound();
  const { lesson, course, module } = found;
  // the lesson leaves its Lab Protocol to the board. The sections carry it step by step in short; the guide keeps it in
  // full, with the KPI when no section has it to tick off
  const spec = readSpec(lesson);
  const { lab, kpi } = lessonPages(splitExercises(parseDoc(readFile(lesson.path)).body).main, { onBoard: true });
  const text = [lab, spec?.sections.some((s) => s.success.length) ? "" : kpi].filter(Boolean).join("\n\n");
  const protocol = spec && text ? renderMarkdown(text, { assetUrl: assetUrlFor }) : null;
  return <Board protocol={protocol} lessonId={lesson.id} title={lesson.title} kicker={`${course.name} · Module ${module.numeral} · Lesson ${lesson.number}`} fileName={`Lesson ${lesson.number} - ${lesson.title}`} />;
}
