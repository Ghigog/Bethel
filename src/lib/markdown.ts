import { unified } from "unified";
import remarkParse from "remark-parse";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import remarkRehype from "remark-rehype";
import rehypeRaw from "rehype-raw";
import rehypeKatex from "rehype-katex";
import rehypeStringify from "rehype-stringify";
import { visit } from "unist-util-visit";
import { msg, tr } from "./i18n";

/* Isomorphic Obsidian-flavoured Markdown renderer: callouts, ==highlights==,
   [[wikilinks]], ![[embeds]], $math$, tables and task lists. */

type Opts = { assetUrl?: (name: string) => string | null };

const IMG = /\.(png|jpe?g|gif|webp|svg|avif)$/i;

function preprocess(md: string, opts: Opts): string {
  // protect code and math so the rewrites below don't touch them
  const stash: string[] = [];
  const keep = (s: string) => `\u0000${stash.push(s) - 1}\u0000`;
  let s = md.replace(/```[\s\S]*?```|`[^`\n]+`|\$\$[\s\S]*?\$\$|\$[^$\n]+\$/g, keep);

  s = s.replace(/!\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_m, target: string, alt?: string) => {
    const name = target.trim();
    if (IMG.test(name)) {
      const url = opts.assetUrl?.(name) ?? null;
      if (!url) return `<span class="missing-embed">${escapeHtml(name)}</span>`;
      const width = alt && /^\d+(x\d+)?$/.test(alt) ? ` width="${alt.split("x")[0]}"` : "";
      return `<img src="${url}" alt="${escapeHtml(name)}"${width} loading="lazy" />`;
    }
    return `<span class="wikilink">${escapeHtml(name.replace(/\.md$/, ""))}</span>`;
  });
  s = s.replace(/\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g, (_m, target: string, alias?: string) => {
    return `<span class="wikilink">${escapeHtml((alias || target).trim().replace(/\.md$/, ""))}</span>`;
  });
  s = s.replace(/==([^=\n](?:[^\n]*?[^=\n])?)==/g, "<mark>$1</mark>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i) => stash[Number(i)]);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

const CALLOUT_ICONS: Record<string, string> = {
  quote: "❝", info: "i", tip: "✦", warning: "!", question: "?", check: "✓", success: "✓",
  note: "✎", abstract: "≡", example: "◆", danger: "!", failure: "✕", bug: "✕", important: "✦",
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Node = any;

function remarkCallouts() {
  return (tree: Node) => {
    visit(tree, "blockquote", (node: Node) => {
      const first = node.children?.[0];
      if (!first || first.type !== "paragraph") return;
      const t0 = first.children?.[0];
      if (!t0 || t0.type !== "text") return;
      const m = (t0.value as string).match(/^\[!(\w+)\]([-+]?)\s?([^\n]*)(\n?)([\s\S]*)$/);
      if (!m) return;
      const kind = m[1].toLowerCase();
      const fold = m[2];
      // a title that goes on in the next inline node (an *italic* book title, say) keeps the space before it
      const titleText = m[4] ? m[3].trim() : m[3].trimStart();
      // title = rest of the first line; if the text node had no newline, the
      // following inline nodes up to the first newline also belong to the title
      const titleNodes: Node[] = titleText ? [{ type: "text", value: titleText }] : [];
      const rest: Node[] = [];
      if (m[4]) {
        if (m[5]) rest.push({ type: "text", value: m[5] });
        rest.push(...first.children.slice(1));
      } else {
        let inTitle = true;
        for (const c of first.children.slice(1)) {
          if (inTitle && c.type === "text" && c.value.includes("\n")) {
            const [a, ...b] = c.value.split("\n");
            if (a) titleNodes.push({ type: "text", value: a });
            const tail = b.join("\n");
            if (tail) rest.push({ type: "text", value: tail });
            inTitle = false;
          } else if (inTitle) titleNodes.push(c);
          else rest.push(c);
        }
      }
      const label = titleNodes.length ? titleNodes : [{ type: "text", value: kind[0].toUpperCase() + kind.slice(1) }];
      const bodyChildren = [...(rest.length ? [{ type: "paragraph", children: rest }] : []), ...node.children.slice(1)];
      const icon = CALLOUT_ICONS[kind] || "•";
      node.type = "callout";
      node.data = {
        hName: fold ? "details" : "div",
        hProperties: { className: ["callout", `callout-${kind}`], ...(fold === "+" ? { open: true } : {}) },
      };
      node.children = [
        {
          type: "calloutTitle",
          data: { hName: fold ? "summary" : "div", hProperties: { className: ["callout-title"] } },
          children: [
            { type: "calloutIcon", data: { hName: "span", hProperties: { className: ["callout-icon"], "aria-hidden": "true" } }, children: [{ type: "text", value: icon }] },
            { type: "calloutLabel", data: { hName: "span" }, children: label },
          ],
        },
        { type: "calloutBody", data: { hName: "div", hProperties: { className: ["callout-body"] } }, children: bodyChildren },
      ];
    });
  };
}

/** Strip scripts, event handlers and javascript: URLs (content comes from files and the AI). */
function rehypeSafe() {
  return (tree: Node) => {
    visit(tree, "element", (node: Node, index: number | undefined, parent: Node) => {
      if (["script", "style", "iframe", "object", "embed"].includes(node.tagName) && parent && index !== undefined) {
        parent.children.splice(index, 1);
        return index;
      }
      for (const k of Object.keys(node.properties || {})) {
        const v = String(node.properties[k]);
        if (/^on/i.test(k) || /^\s*javascript:/i.test(v)) delete node.properties[k];
      }
      if (node.tagName === "a") {
        node.properties.target = "_blank";
        node.properties.rel = "noopener noreferrer";
      }
      if (node.tagName === "input" && node.properties.type === "checkbox") node.properties.disabled = true;
    });
  };
}

/* The headings every lesson, exercise and Viva note has. In the files they are always English, since the app finds its way
   by them (prompts/adapters/language-shape.md); they are put in the student's language only as they are shown. */
const FIXED = [
  msg("The Proctor's Statement"), msg("Reading List"), msg("Anchor"), msg("Challenge"), msg("Heuristic"), msg("Apparatus"), msg("References"), msg("The Final Capstone"),
  msg("The Cartographer's Directive"), msg("The Theoretical Anchor"), msg("The Practical Logic"), msg("The Lab Protocol"), msg("The KPI (Success State)"), msg("Scholar's Library"),
  msg("Temporal Weight"), msg("Deep Work Block"), msg("Recovery Period"), msg("The Synaptic Bridge"), msg("The Scholar's Friction"),
  msg("Briefing"), msg("Praxis"), msg("Socratic Friction"), msg("Troubleshooting"), msg("Session Clock"), msg("NotebookLM Directive"), msg("The work"), msg("Lesson"), msg("Grand Challenge"),
  msg("On the Board"), msg("What the board shows"), msg("Final Verdict"), msg("Pass with Distinction"), msg("Pass"), msg("Re-examine"), msg("Academic Critique"), msg("Precision"), msg("Deviation"),
  msg("Questions"), msg("Stress-Test Questions"), msg("Blind Spot"), msg("Review Before Moving On"), msg("Earlier Blind Spots"), msg("Resolved in this examination"), msg("Earlier Faults"), msg("Put right in this examination"), msg("Evidence of Work"),
];
/** Lines of a Viva note that are always the same, shown whole. */
const LINES = new Set([msg("Follow-up:"), msg("These questions are designed to force manipulation of variables in your mental model."), msg("The exercise, on its board beside the lesson.")]);
const fixedBy = new Map(FIXED.map((f) => [f.toLowerCase(), f]));

/** A heading as the student reads it: the fixed ones, with or without a number, and "Lesson 3: …", "Exercise I - …". */
export function shownHeading(text: string): string {
  const m = text.match(/^(\s*(?:\d+[.)]\s+)?)([\s\S]*?)(\s*)$/)!;
  const said = fixedBy.get(m[2].replace(/’/g, "'").toLowerCase());
  if (said) return m[1] + tr(said) + m[3];
  return text.replace(/^(\s*)(Module|Lesson|Exercise)(?=\s+(?:[IVXLC]+|\d+)\b)/, (_, gap: string, word: string) => gap + (word === "Module" ? tr("Module") : word === "Lesson" ? tr("Lesson") : tr("Exercise"))).replace(/\(Grand Challenge\)/, () => `(${tr("Grand Challenge")})`);
}

function remarkFixedHeadings() {
  return (tree: Node) => {
    visit(tree, (node: Node) => {
      if (node.type === "text" && LINES.has(node.value.trim())) node.value = tr(node.value.trim());
      if (node.type !== "heading" && node.type !== "calloutLabel") return;
      const words: Node[] = [];
      visit(node, "text", (t: Node) => void words.push(t));
      if (words.length) words[0].value = shownHeading(words[0].value);
    });
  };
}

export function renderMarkdown(md: string, opts: Opts = {}): string {
  const file = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkMath)
    .use(remarkCallouts)
    .use(remarkFixedHeadings)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeRaw)
    .use(rehypeSafe)
    .use(rehypeKatex, { throwOnError: false, strict: false })
    .use(rehypeStringify)
    .processSync(preprocess(md, opts));
  return String(file);
}

/** Split a lesson body into the protocol part and its exercises. */
export function splitExercises(body: string): { main: string; exercises: { title: string; md: string }[] } {
  const re = /^#\s+Exercise\s+[IVXLC]+\b.*$/gim;
  const idx: { i: number; title: string }[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(body))) idx.push({ i: m.index, title: m[0].replace(/^#\s+/, "").trim() });
  if (!idx.length) return { main: body, exercises: [] };
  const main = body.slice(0, idx[0].i).replace(/\n-{3,}\s*$/, "").trimEnd();
  const exercises = idx.map((x, k) => ({
    title: x.title,
    md: body.slice(x.i, k + 1 < idx.length ? idx[k + 1].i : undefined).replace(/^#\s+Exercise[^\n]*\n/, "").replace(/\n-{3,}\s*$/, "").trim(),
  }));
  return { main, exercises };
}

/* ---------- Lesson pages ---------- */

export type LessonPage = { title: string; md: string };

const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const TIMING = /^(?:temporal weight|deep work block|recovery period|estimate\b)/i;
const KPI = /^(?:the\s+)?kpi\b/i;
const LAB = /\blab\b/i;

/** Tidy a page: no rules or blank lines at either end. */
function trimPage(lines: string[]): string {
  const l = [...lines];
  while (l.length && (!l[0].trim() || RULE.test(l[0]))) l.shift();
  while (l.length && (!l[l.length - 1].trim() || RULE.test(l[l.length - 1]))) l.pop();
  return l.join("\n");
}

/** Cut a lesson (the part before its exercises) into pages to tap through, and lift out the module's
 *  own introduction (the `# Module …` heading and its Cartographer's Directive, which PROTOCOLUS writes
 *  into the first lesson) so it can be shown with the module instead. The file itself is not changed.
 *  A page starts at the Scholar's Library, at each numbered section (`### 1. The Theoretical Anchor`)
 *  and at any other heading of level 1 or 2; the timing sections are left out. With `onBoard` the Lab Protocol and its KPI are left out too, and handed back as
 *  `lab` and `kpi`. */
export function lessonPages(main: string, opts: { onBoard?: boolean } = {}): { module: { title: string; md: string } | null; pages: LessonPage[]; lab: string; kpi: string } {
  type Sec = { kind: "page" | "module" | "lesson" | "lead"; title: string; lines: string[] };
  const secs: Sec[] = [{ kind: "lead", title: "", lines: [] }];
  let fence = false;
  let seenLesson = false;
  for (const line of main.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const h = fence ? null : line.match(/^(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (h) {
      const level = h[1].length;
      const text = h[2].replace(/[*_]/g, "").trim();
      const numbered = /^\d+[.)]\s+/.test(text);
      const cur = secs[secs.length - 1];
      if (/^scholar[’']?s library\b/i.test(text)) {
        secs.push({ kind: "page", title: "Scholar's Library", lines: [line] });
        continue;
      }
      if (level === 1 && /^module\b/i.test(text) && !seenLesson) {
        secs.push({ kind: "module", title: text, lines: [] });
        continue;
      }
      if (level <= 2 && /^lesson\b/i.test(text)) {
        seenLesson = true;
        secs.push({ kind: "lesson", title: text, lines: [] });
        continue;
      }
      if (numbered || level <= 2 || ((cur.kind === "lesson" || cur.kind === "lead") && level <= 3)) {
        secs.push({ kind: "page", title: text.replace(/^\d+[.)]\s+/, ""), lines: [line] });
        continue;
      }
    }
    secs[secs.length - 1].lines.push(line);
  }

  const modSec = secs.find((s) => s.kind === "module");
  const module = modSec ? { title: modSec.title.replace(/\s*[-–—:]\s*Lesson Protocol\s*$/i, "").trim(), md: trimPage(modSec.lines) } : null;

  const pages: LessonPage[] = [];
  const lab: string[] = [];
  const kpi: string[] = [];
  let carry: string[] = []; // text under the lesson's own title (or before any heading) goes on the next page
  for (const s of secs) {
    if (s.kind === "module") continue;
    if (s.kind === "lead" || s.kind === "lesson") {
      if (trimPage(s.lines)) carry.push(trimPage(s.lines), "");
      continue;
    }
    // Temporal Weight, Deep Work Block and Recovery Period are for the plan and the calendar, not for reading:
    // they stay in the file (the planner reads them) but are not shown as pages
    if (TIMING.test(s.title)) continue;
    // where the Lab is done on its board, the protocol and the KPI that measures it live there and the lesson does not
    // repeat them; the file keeps them for the Examiner
    const isLab = LAB.test(s.title);
    if (opts.onBoard && (isLab || KPI.test(s.title))) {
      (isLab ? lab : kpi).push(trimPage(s.lines));
      continue;
    }
    const md = trimPage([...(carry.length && s.title !== "Scholar's Library" ? carry : []), ...s.lines]);
    if (s.title !== "Scholar's Library") carry = [];
    if (md.trim()) pages.push({ title: s.title, md });
  }
  if (carry.length) pages.push({ title: "Lesson", md: trimPage(carry) });
  if (!pages.length) pages.push({ title: "Lesson", md: trimPage(main.split(/\r?\n/)) });
  return { module, pages, lab: lab.join("\n\n"), kpi: kpi.join("\n\n") };
}

/** The module introduction as plain text: a callout (the Cartographer's Directive) loses its title line
 *  and its quote marks, so only its words are left. */
export function unboxCallouts(md: string): string {
  const out: string[] = [];
  let inCallout = false;
  for (const line of md.split(/\r?\n/)) {
    if (/^>\s*\[!\w+\]/.test(line)) { inCallout = true; continue; }
    if (inCallout && /^>/.test(line)) { out.push(line.replace(/^>\s?/, "")); continue; }
    inCallout = false;
    out.push(line);
  }
  return out.join("\n").trim();
}
