import { describe, expect, it } from "vitest";
import { parts, transcript, type ChatItem, type VivaView } from "@/lib/viva/chat";

const kinds = (md: string) => parts(md).map((p) => p.kind);

describe("a message cut into words and attachments", () => {
  it("leaves plain prose whole", () => {
    expect(parts("One.\n\nTwo **bold**.\n- a\n- b")).toEqual([{ kind: "prose", md: "One.\n\nTwo **bold**.\n- a\n- b" }]);
    expect(parts("")).toEqual([]);
    expect(parts(" \n\n ")).toEqual([]);
  });
  it("lifts out a table, with or without outer pipes", () => {
    const t = "| Date | Side |\n| :--- | ---: |\n| June | North |\n| a \\| b | South |";
    expect(parts(`Look:\n${t}\nWhich is wrong?`)).toEqual([
      { kind: "prose", md: "Look:" },
      { kind: "table", md: t },
      { kind: "prose", md: "Which is wrong?" },
    ]);
    expect(kinds("a | b\n--- | ---\n1 | 2")).toEqual(["table"]);
  });
  it("does not take a rule, a pipe in a sentence or uneven columns for a table", () => {
    expect(kinds("either | or\n---\nmore")).toEqual(["prose"]);
    expect(kinds("| a | b |\n| --- |\n| 1 | 2 |")).toEqual(["prose"]);
    expect(kinds("the value |x| is small")).toEqual(["prose"]);
  });
  it("lifts out a callout with its title, tone and body", () => {
    expect(parts("> [!TIP] Before you *answer*\n> Show the working.\n>\n> - one\n>   - two")).toEqual([
      { kind: "callout", tone: "tip", title: "Before you *answer*", md: "Show the working.\n\n- one\n  - two" },
    ]);
  });
  it("reads fold markers, a callout without a title and one with nothing under it", () => {
    expect(parts("> [!note]- Folded\n> x")).toEqual([{ kind: "callout", tone: "note", title: "Folded", md: "x" }]);
    expect(parts("> [!warning]+\n> x")).toEqual([{ kind: "callout", tone: "warning", title: "Warning", md: "x" }]);
    expect(parts("> [!tip] Only this")).toEqual([{ kind: "callout", tone: "tip", title: "Only this", md: "" }]);
  });
  it("keeps a table inside a callout with the callout", () => {
    expect(parts("> [!info] T\n> | a | b |\n> | - | - |\n> | 1 | 2 |")).toEqual([{ kind: "callout", tone: "info", title: "T", md: "| a | b |\n| - | - |\n| 1 | 2 |" }]);
  });
  it("leaves a plain quotation in the prose", () => {
    expect(parts("You wrote:\n> North on all three\n> [!tip] as words\n\nWhy?")).toEqual([{ kind: "prose", md: "You wrote:\n> North on all three\n> [!tip] as words\n\nWhy?" }]);
  });
  it("leaves fenced code alone, closed or not", () => {
    const md = "```md\n| a | b |\n| - | - |\n> [!tip] no\n```";
    expect(parts(md)).toEqual([{ kind: "prose", md }]);
    expect(kinds("~~~\n```\n> [!tip] no\n~~~\n> [!tip] yes")).toEqual(["prose", "callout"]);
    expect(kinds("```\n| a | b |\n| - | - |")).toEqual(["prose"]);
  });
  it("keeps mixed content in order and loses none of it", () => {
    const md = "First.\n\n| a | b |\n| - | - |\n| 1 | 2 |\n\nThen.\n> [!tip] Hint\n> body one\n\n> [!warning] Mind\n> body two\n\nLast.";
    const p = parts(md);
    expect(p.map((x) => x.kind)).toEqual(["prose", "table", "prose", "callout", "callout", "prose"]);
    const words = (s: string) => s.replace(/^> ?/gm, "").replace(/\s+/g, " ").trim();
    const back = p.map((x) => (x.kind === "callout" ? `[!${x.tone}] ${x.title}\n${x.md}` : x.md)).join("\n\n");
    expect(words(back)).toBe(words(md));
    expect(parts(md.replaceAll("\n", "\r\n"))).toEqual(p);
  });
});

const turn = (ask: string, answer: string, feedback: string, mood: "impressed" | "satisfied" | "unconvinced" = "satisfied") => ({ ask, answer, feedback, mood });
const q = (n: number, over: Partial<VivaView["questions"][number]> = {}) => ({ title: `Title ${n}`, text: `question ${n}`, kind: "stress" as const, turns: [], followUp: null, ...over });
const view = (over: Partial<VivaView> = {}): VivaView => ({
  id: "v", status: "open", lessonId: "l", opening: "opening", precision: "precise", deviation: "deviant",
  blindSpot: { title: "Signs", body: "the blind spot" }, questions: [q(1), q(2), q(3)], current: 0,
  timing: { ask: "how long?", answer: null, note: null }, verdict: null, summary: null, closing: null, attachments: [], ...over,
});
const flat = (items: ChatItem[]) => items.map((i) => (i.kind === "say" ? `${i.from === "student" ? "me" : "ex"}${i.tone ? `(${i.tone})` : ""}: ${i.md}` : i.kind === "card" ? `card: ${i.title}` : i.kind));

describe("the Viva Voce as a chat", () => {
  it("opens with the opening, the critique and the first question only", () => {
    expect(flat(transcript(view()))).toEqual(["ex: opening", "card: Critique", "ex: question 1"]);
  });
  it("shows the tally and carried blind spots after the opening, and folds the critique when the board is marked", () => {
    const marks: VivaView["marks"] = [{ section: "s1", where: "section", item: -1, column: -1, pen: "green", sign: "tick", text: "Sound.", loud: false }];
    const t = transcript(view({ marks, tally: [{ title: "Ledger", finding: "Not started", pen: "red" }], carried: [{ lesson: "x", from: "I.1", title: "Units" }] }));
    expect(flat(t).slice(0, 4)).toEqual(["ex: opening", "tally", "aside", "card: Critique"]);
    expect(t[2]).toEqual({ kind: "aside", text: "The Examiner has your earlier blind spots to hand: Units." });
    expect(t[3]).toMatchObject({ folded: true });
    expect(transcript(view())[1]).toMatchObject({ folded: false, md: "**Precision.** precise\n\n**Deviation.** deviant" });
    expect(transcript(view({ tally: [], carried: [], marks: [] })).map((x) => x.kind)).toEqual(["say", "card", "say"]);
  });
  it("starts a list in the critique on its own line", () => {
    expect(transcript(view({ precision: "- one\n- two" }))[1]).toMatchObject({ md: "**Precision.**\n\n- one\n- two\n\n**Deviation.** deviant" });
  });
  it("never shows a question before the one before it is answered", () => {
    for (let current = 0; current <= 3; current++) {
      const questions = [1, 2, 3].map((n) => q(n, n <= current ? { turns: [turn(`question ${n}`, `answer ${n}`, `feedback ${n}`)] } : {}));
      const said = JSON.stringify(transcript(view({ questions, current })));
      for (const n of [1, 2, 3]) expect(said.includes(`question ${n}`)).toBe(n <= current + 1);
      expect(said.includes("Title")).toBe(false);
      expect(said.includes("the blind spot")).toBe(current === 3);
      expect(said.includes("how long?")).toBe(current === 3);
    }
  });
  it("runs a follow-up: pending first, then asked, answered and followed by the next question", () => {
    const first = turn("question 1", "a1", "f1", "unconvinced");
    const waiting = flat(transcript(view({ questions: [q(1, { turns: [first], followUp: "and why?" }), q(2)] })));
    expect(waiting.slice(2)).toEqual(["ex: question 1", "me: a1", "ex(meh): f1", "ex: and why?"]);
    const answered = flat(transcript(view({ current: 1, questions: [q(1, { turns: [first, turn("and why?", "a2", "f2", "impressed")] }), q(2)] })));
    expect(answered.slice(2)).toEqual(["ex: question 1", "me: a1", "ex(meh): f1", "ex: and why?", "me: a2", "ex(ok): f2", "ex: question 2"]);
  });
  it("ends with the blind spot, the timing and the verdict", () => {
    const questions = [q(1, { turns: [turn("question 1", "a1", "f1")] })];
    const end = transcript(view({ status: "done", questions, current: 1, verdict: "Pass", timing: { ask: "how long?", answer: "two hours", note: "noted" } }));
    expect(flat(end).slice(5)).toEqual(["card: Signs", "ex: how long?", "me: two hours", "ex: noted", "verdict"]);
    expect(end[5]).toMatchObject({ tone: "tip", folded: false, md: "the blind spot" });
  });
  it("only ever adds to the end as the examination goes on", () => {
    const t1 = turn("question 1", "a1", "f1");
    const a = flat(transcript(view()));
    const b = flat(transcript(view({ current: 1, questions: [q(1, { turns: [t1] }), q(2)] })));
    expect(b.slice(0, a.length)).toEqual(a);
  });
});
