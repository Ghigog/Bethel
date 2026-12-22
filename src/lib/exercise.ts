/* What the student sees of an exercise. Some of what EXERCITIUM writes is there to guide whoever lays out the
   board (how long each part should take, a summary for other tools): the file keeps it, the screen leaves it out. */

const HEADING = /^(#{1,6})\s+(.*)$/;
const WORKING = /^\W*(?:session clock|notebooklm directive)\b/i;
const DURATION = /^\s*[*_]*\(\s*duration:[^)]*\)[*_]*\s*$/i;
/** Older exercises open with the directive as a paragraph in italics, with no heading, between the title and the Briefing. */
const UNNAMED = /^((?:#{1,6}[^\n]*)?\s*)([*_])(?![*_\s])[^*_]+\2[ \t]*\n\s*(?=(?:-{3,}\s+)?#{1,6}[^\n]*\bBriefing\b)/i;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;

/** The exercise without its working parts: Session Clock, NotebookLM Directive and "(Duration: …)" lines. */
export function studentExercise(md: string): string {
  const out: string[] = [];
  let skip = 0; // the level of the heading being left out, until one as high ends it
  let fence = false;
  for (const line of md.trimStart().replace(/\r\n/g, "\n").replace(UNNAMED, "$1").split("\n")) {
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

/* ---------- the exercise laid out on the board ----------
   On a board the Praxis is carried out by the sections themselves, so the exercise is not shown whole. What is left is
   pinned beside the work as notes: the Briefing above the first section, each Troubleshooting item beside the section
   it belongs to, the Socratic Friction under the last. */

export type Trouble = { title: string; body: string };
export type ExerciseParts = { title: string; briefing: string; troubles: Trouble[]; friction: string };

const CALLOUT = /^>\s*\[!([\w-]+)\][+-]?\s*(.*)$/;

/** Split the student's exercise (see studentExercise) into what goes on the board as notes. Null when it does not have
 *  the house shape (a Briefing or a Praxis): then the board shows it whole, as before. */
export function exerciseParts(md: string): ExerciseParts | null {
  const lines = studentExercise(md).split("\n");
  let title = "";
  const parts: { head: string; level: number; body: string[] }[] = [{ head: "", level: 0, body: [] }];
  let fence = false;
  for (const line of lines) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : line.match(HEADING);
    if (h && h[1].length === 1 && !title) {
      title = h[2].trim();
      continue;
    }
    if (h && h[1].length <= 2) parts.push({ head: h[2].trim(), level: h[1].length, body: [] });
    else parts[parts.length - 1].body.push(line);
  }
  const named = (re: RegExp) => parts.filter((p) => re.test(p.head));
  const briefing = named(/briefing/i);
  const praxis = named(/praxis/i);
  if (!briefing.length && !praxis.length) return null;
  const tidy = (ls: string[]) => ls.join("\n").replace(/^(\s*(?:-{3,}|\*{3,}|_{3,})\s*\n)+|(\n\s*(?:-{3,}|\*{3,}|_{3,})\s*)+$/g, "").replace(/\n{3,}/g, "\n\n").trim();

  // Troubleshooting stands inside the Praxis as a ### part, or as a part of its own
  let trouble: string[] = named(/troubleshoot/i).flatMap((p) => p.body);
  let intro: string[] = [];
  for (const p of praxis) {
    const at = p.body.findIndex((l) => /^#{3,6}\s+.*troubleshoot/i.test(l));
    if (at >= 0) {
      const level = p.body[at].match(/^#+/)![0].length;
      const end = p.body.findIndex((l, i) => i > at && (l.match(HEADING)?.[1].length ?? 99) <= level);
      trouble = [...trouble, ...p.body.slice(at + 1, end < 0 ? undefined : end)];
    }
    // the few lines that say what the Praxis is about to do, before its first phase
    const first = p.body.findIndex((l) => HEADING.test(l) || /^\s*(\d+[.)]|[-*+])\s/.test(l));
    intro = [...intro, ...p.body.slice(0, first < 0 ? p.body.length : first)];
  }
  const rest = parts.filter((p) => p.head && !/briefing|praxis|troubleshoot|socratic|friction/i.test(p.head));
  const brief = [
    tidy(briefing.flatMap((p) => p.body)),
    ...rest.map((p) => `### ${p.head}\n\n${tidy(p.body)}`),
    tidy(intro) ? `### The work\n\n${tidy(intro)}` : "",
  ].filter(Boolean);
  return {
    title,
    briefing: brief.join("\n\n"),
    troubles: troubleItems(trouble),
    friction: tidy(named(/socratic|friction/i).flatMap((p) => p.body)),
  };
}

/** Each Troubleshooting item: a callout box, else a heading, else a list item with a bold name, else the whole part. */
function troubleItems(lines: string[]): Trouble[] {
  const out: Trouble[] = [];
  let cur: Trouble | null = null;
  for (const line of lines) {
    const c = line.match(CALLOUT);
    if (c) {
      cur = { title: c[2].replace(/[*_]/g, "").trim() || "Troubleshooting", body: "" };
      out.push(cur);
    } else if (cur && /^>/.test(line)) cur.body += line.replace(/^>\s?/, "") + "\n";
    else cur = null;
  }
  if (!out.length) {
    for (const line of lines) {
      const h = line.match(/^#{3,6}\s+(.*)$/);
      const b = line.match(/^\s*(?:\d+[.)]|[-*+])\s+\*\*([^*]+?)\*\*:?\s*(.*)$/);
      if (h) out.push((cur = { title: h[1].replace(/[*_]/g, "").trim(), body: "" }));
      else if (b) out.push((cur = { title: b[1].replace(/:$/, "").trim(), body: b[2] + "\n" }));
      else if (cur) cur.body += line.replace(/^\s{2,}/, "") + "\n";
    }
  }
  const all = out.map((t) => ({ title: t.title, body: t.body.trim() })).filter((t) => t.title || t.body);
  if (!all.length && lines.some((l) => l.trim())) return [{ title: "Troubleshooting", body: lines.join("\n").trim() }];
  return all;
}

const STOP = new Set("this that with from your have will what when then than they them their there were been into only also each which while where about would could should after before over under more most very just does done make made".split(" "));
const wordsOf = (t: string) => new Set((t.toLowerCase().match(/[a-z]{4,}/g) || []).filter((w) => !STOP.has(w)));
const same = (a: string, b: string) => a.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim() === b.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

/** The section each Troubleshooting item is pinned beside, as the plan names it in `troubleshooting`. An item the plan
 *  does not name goes beside the section that shares most words with it. */
export function placeTroubles(troubles: Trouble[], sections: { id: string; kind: string; title: string; instructions: string; troubleshooting?: string[] }[]): (Trouble & { section: string })[] {
  if (!sections.length) return [];
  const named = sections.some((s) => s.troubleshooting?.length);
  const fallback = (sections.find((s) => s.kind !== "checklist" && s.kind !== "instruction") || sections[0]).id;
  return troubles.map((t) => {
    if (named) {
      const s = sections.find((s) => s.troubleshooting?.some((n) => same(n, t.title) || (n.length > 3 && t.title.toLowerCase().includes(n.toLowerCase())) || (t.title.length > 3 && n.toLowerCase().includes(t.title.toLowerCase()))));
      if (s) return { ...t, section: s.id };
    }
    const mine = wordsOf(`${t.title} ${t.title} ${t.body}`);
    let best = { id: fallback, score: 0 };
    for (const s of sections) {
      const theirs = wordsOf(`${s.title} ${s.instructions}`);
      let score = [...mine].filter((w) => theirs.has(w)).length;
      if (t.title.length > 3 && s.instructions.toLowerCase().includes(t.title.toLowerCase().replace(/["“”]/g, ""))) score += 10;
      if (score > best.score) best = { id: s.id, score };
    }
    return { ...t, section: best.id };
  });
}
