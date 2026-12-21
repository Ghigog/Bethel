/* What the student sees of an exercise. Some of what EXERCITIUM writes is there to guide whoever lays out the
   board (how long each part should take, a summary for other tools): the file keeps it, the screen leaves it out. */

const HEADING = /^(#{1,6})\s+(.*)$/;
const WORKING = /^\W*(?:session clock|notebooklm directive)\b/i;
const DURATION = /^\s*[*_]*\(\s*duration:[^)]*\)[*_]*\s*$/i;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** The exercise without its working parts: Session Clock, NotebookLM Directive and "(Duration: …)" lines. */
export function studentExercise(md: string): string {
  const out: string[] = [];
  let skip = 0; // the level of the heading being left out, until one as high ends it
  let fence = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : line.match(HEADING);
    if (h && (!skip || h[1].length <= skip)) skip = WORKING.test(h[2]) ? h[1].length : 0;
    if (skip || (!fence && DURATION.test(line))) continue;
    // rules that stood between the parts left out would pile up
    if (!fence && RULE.test(line) && (!out.length || RULE.test(out.findLast((l) => l.trim()) ?? "---"))) continue;
    out.push(line);
  }
  while (out.length && (!out[out.length - 1].trim() || RULE.test(out[out.length - 1]))) out.pop();
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}
