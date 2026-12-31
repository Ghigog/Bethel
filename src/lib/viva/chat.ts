import type { Mark, TallyRow } from "../board/marks";
import { tr } from "../i18n";

/* The Viva Voce as a chat: one run of messages, the Examiner's and the student's, in the order they were said.
   The next question only appears once the one before it is answered. Tables and callouts inside a message
   stand apart from its words as small attachment cards. Shared by the side panel and the Examination Hall. Pure. */

export type Mood = "impressed" | "satisfied" | "unconvinced";
export type Verdict = "Pass with Distinction" | "Pass" | "Re-examine";

/** The examination as the student may see it (the server's publicState). */
export type VivaView = {
  id: string;
  status: "open" | "done";
  lessonId: string;
  opening: string;
  /** who examines; absent in older examinations */
  examiner?: string;
  carried?: { lesson: string; from: string; title: string }[];
  resolved?: { lesson: string; from: string; title: string }[];
  /** faults of earlier Vivas this one showed to be put right */
  putRight?: { id: string; from: string; title: string }[];
  precision: string;
  deviation: string;
  blindSpot: { title: string; body: string };
  questions: { title: string; text: string; kind: "stress" | "probe"; turns: { ask: string; answer: string; feedback: string; mood: Mood }[]; followUp: string | null }[];
  current: number;
  verdict: Verdict | null;
  summary: string | null;
  closing: string | null;
  attachments: { name: string }[];
  /** the Examiner's marks on the board, and the tally that opens the chat (lessons with a board) */
  marks?: Mark[];
  tally?: TallyRow[];
  /** the board was handed in with work still to do */
  unfinished?: boolean;
};

/** A message cut into what is said and what is attached to it. `md` is Markdown throughout. */
export type Part = { kind: "prose"; md: string } | { kind: "table"; md: string } | { kind: "callout"; tone: string; title: string; md: string };

export type ChatItem =
  | { kind: "say"; from: "examiner" | "student"; md: string; tone?: "ok" | "meh" }
  | { kind: "tally"; rows: TallyRow[] }
  /** something of the Examiner's that is kept as a card: the critique (folded), the blind spot */
  | { kind: "card"; title: string; md: string; tone: string; folded: boolean }
  | { kind: "aside"; text: string }
  | { kind: "verdict" };

const FENCE = /^\s*(`{3,}|~{3,})/;
const QUOTE = /^ {0,3}> ?/;
const CALLOUT = /^ {0,3}>\s*\[!(\w+)\][-+]?[ \t]*(.*)$/;
const DELIMITER = /^ {0,3}\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;
/** what ends a table without a blank line: another kind of block */
const BLOCK = /^ {0,3}(>|#{1,6}\s|`{3}|~{3}|[-*+]\s|\d+[.)]\s)/;

/** How many cells a table row has; a pipe that is escaped or in inline code still counts as GFM counts it. */
const cells = (row: string) => row.trim().replace(/^\|/, "").replace(/(^|[^\\])\|$/, "$1").split(/(?<!\\)\|/).length;

/** Cut Markdown into prose, tables (GFM) and callouts ("> [!tip] Title" blocks), in order. Never loses text. */
export function parts(md: string): Part[] {
  const lines = (md || "").split(/\r?\n/);
  const out: Part[] = [];
  let prose: string[] = [];
  const flush = () => {
    while (prose.length && !prose[0].trim()) prose.shift();
    while (prose.length && !prose[prose.length - 1].trim()) prose.pop();
    if (prose.length) out.push({ kind: "prose", md: prose.join("\n") });
    prose = [];
  };
  let fence = "";
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (fence) {
      prose.push(line);
      const f = line.trim();
      if (f.startsWith(fence) && !f.replaceAll(fence[0], "")) fence = "";
      continue;
    }
    const f = line.match(FENCE);
    if (f) {
      fence = f[1];
      prose.push(line);
      continue;
    }
    const c = line.match(CALLOUT);
    // inside a plain quotation "[!tip]" is only words
    if (c && !(i > 0 && QUOTE.test(lines[i - 1]) && prose.length)) {
      flush();
      const tone = c[1].toLowerCase();
      const body: string[] = [];
      while (i + 1 < lines.length && QUOTE.test(lines[i + 1])) body.push(lines[++i].replace(QUOTE, ""));
      out.push({ kind: "callout", tone, title: c[2].trim() || tone[0].toUpperCase() + tone.slice(1), md: body.join("\n").replace(/^(\s*\n)+/, "").trimEnd() });
      continue;
    }
    const next = lines[i + 1];
    if (/^ {0,3}\S/.test(line) && !BLOCK.test(line) && line.includes("|") && next?.includes("|") && DELIMITER.test(next) && cells(line) === cells(next)) {
      flush();
      const rows = [line, lines[++i]];
      while (i + 1 < lines.length && lines[i + 1].includes("|") && !BLOCK.test(lines[i + 1])) rows.push(lines[++i]);
      out.push({ kind: "table", md: rows.join("\n") });
      continue;
    }
    prose.push(line);
  }
  flush();
  return out;
}

/** "**Precision.** the words", with a list, a table or a callout put on a line of its own so that it stays one. */
const labelled = (label: string, md: string) => `**${label}.**${/^\s*([-*+]\s|\d+[.)]\s|[>|#]|`{3}|~{3})/.test(md) ? "\n\n" : " "}${md.trim()}`;

/** Everything said so far, in order. No question appears before the one before it is answered. */
export function transcript(v: VivaView): ChatItem[] {
  const out: ChatItem[] = [];
  const say = (from: "examiner" | "student", md: string | null | undefined, tone?: "ok" | "meh") => {
    if (md?.trim()) out.push({ kind: "say", from, md, ...(tone ? { tone } : {}) });
  };
  say("examiner", v.opening);
  if (v.tally?.length) out.push({ kind: "tally", rows: v.tally });
  if (v.carried?.length) out.push({ kind: "aside", text: tr("{examiner} has your earlier blind spots to hand: {spots}.", { examiner: v.examiner || tr("The Examiner"), spots: v.carried.map((b) => b.title).join(", ") }) });
  const critique = [v.precision?.trim() && labelled(tr("Precision"), v.precision), v.deviation?.trim() && labelled(tr("Deviation"), v.deviation)].filter(Boolean).join("\n\n");
  // on a board the marks carry the critique, so the full text can stay folded
  if (critique) out.push({ kind: "card", title: tr("Critique"), md: critique, tone: "abstract", folded: !!v.marks?.length });
  for (const q of v.questions.slice(0, v.current + 1)) {
    say("examiner", q.text);
    q.turns.forEach((t, i) => {
      if (i > 0) say("examiner", t.ask);
      say("student", t.answer);
      say("examiner", t.feedback, t.mood === "unconvinced" ? "meh" : "ok");
    });
    say("examiner", q.followUp);
  }
  // what to review comes with the verdict: it is for after the examination
  if (v.status === "done") {
    out.push({ kind: "card", title: v.blindSpot.title, md: v.blindSpot.body, tone: "tip", folded: false });
    out.push({ kind: "verdict" });
  }
  return out;
}
