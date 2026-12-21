import { describe, expect, it } from "vitest";
import { lessonPages, renderMarkdown, splitExercises, unboxCallouts } from "@/lib/markdown";
import { setField, parseDoc } from "@/lib/server/frontmatter";
import { buildPlan, PlanTask } from "@/lib/schedule";
import { rankFor, standing, streak } from "@/lib/game";
import { addDays, studySpan, weekday } from "@/lib/dates";
import { parseSyllabus, capstoneTitle } from "@/lib/server/vault";

describe("markdown", () => {
  it("renders Obsidian callouts, folds, highlights and wikilinks", () => {
    const html = renderMarkdown("> [!tip]- Hidden\n> body text\n\nA ==bright== [[Some Note|alias]] and ![[pic.png]]", { assetUrl: (n) => `/f/${n}` });
    expect(html).toContain("<details");
    expect(html).toContain("callout-tip");
    expect(html).toContain("<mark>bright</mark>");
    expect(html).toContain('class="wikilink">alias');
    expect(html).toContain('src="/f/pic.png"');
  });
  it("strips scripts and event handlers", () => {
    const html = renderMarkdown('<script>alert(1)</script><img src="x" onerror="alert(1)">');
    expect(html).not.toContain("<script");
    expect(html).not.toContain("onerror");
  });
  it("leaves math and code alone", () => {
    const html = renderMarkdown("`==not==` and $a==b$");
    expect(html).not.toContain("<mark>");
    expect(html).toContain("katex");
  });
  it("splits exercises off the lesson", () => {
    const { main, exercises } = splitExercises("# Lesson\nbody\n\n---\n\n# Exercise I - Clay\ndo it\n\n---\n\n# Exercise II - Fire\nburn");
    expect(main.trim()).toBe("# Lesson\nbody");
    expect(exercises.map((e) => e.title)).toEqual(["Exercise I - Clay", "Exercise II - Fire"]);
    expect(exercises[0].md).toBe("do it");
  });
  it("cuts a lesson into pages and lifts the module introduction out of it", () => {
    const md = [
      "## Scholar's Library", "", "- **A Book** by Someone", "\t- *Why it helps.*", "", "---", "",
      "# Module II: The River - Lesson Protocol", "", "> [!quote] The Cartographer's Directive", "> Follow the water.", "",
      "## Lesson I: Reading the Flood", "Opening words.", "",
      "### 1. The Theoretical Anchor", "Scarcity binds.", "#### A detail", "still the anchor", "",
      "### 2. The Practical Logic", "Why it matters.", "",
      "### 3. The Lab Protocol", "1. Go outside", "",
      "### 4. The KPI (Success State)", "A map.", "",
      "### 5. Temporal Weight", "2 Hours.", "### 6. Deep Work Block", "1 Hour.", "### 7. Recovery Period", "Overnight.", "",
      "---", "", "## The Synaptic Bridge", "Next time.",
    ].join("\n");
    const { module, pages } = lessonPages(md);
    expect(module?.title).toBe("Module II: The River");
    expect(module?.md).toContain("Cartographer's Directive");
    expect(pages.map((p) => p.title)).toEqual(["Scholar's Library", "The Theoretical Anchor", "The Practical Logic", "The Lab Protocol", "The KPI (Success State)", "The Synaptic Bridge"]);
    expect(pages[1].md).toContain("Opening words.");
    expect(pages[1].md).toContain("still the anchor");
    expect(pages.some((p) => p.md.includes("Overnight."))).toBe(false); // the timing sections are for the plan, not shown
    expect(pages.some((p) => p.md.includes("Follow the water"))).toBe(false);
  });
  it("leaves the Lab Protocol and KPI to the board, and says where the Lab belongs", () => {
    const md = "## Lesson I: Clay\nOpening.\n\n### 1. The Anchor\nClay.\n\n### 2. The Lab Protocol\n**Apparatus.** A kiln.\n\n### 3. The KPI (Success State)\nA pot.\n\n### 4. The Synaptic Bridge\nNext.";
    expect(lessonPages(md).pages.map((p) => p.title)).toContain("The KPI (Success State)");
    expect(lessonPages(md).labAt).toBe(1);
    const out = lessonPages(md, { onBoard: true });
    expect(out.pages.map((p) => p.title)).toEqual(["The Anchor", "The Synaptic Bridge"]);
    expect(out.labAt).toBe(0);
    expect(out.lab).toContain("**Apparatus.** A kiln.");
    expect(out.kpi).toContain("A pot.");
    // a Lab that comes first leaves the lesson's opening words for the next page
    expect(lessonPages("## Lesson I: Clay\nOpening.\n\n### 1. The Lab Protocol\nDo it.\n\n### 2. The Bridge\nNext.", { onBoard: true }).pages[0].md).toContain("Opening.");
  });
  it("shows the module introduction as plain text, without the callout box or its title", () => {
    expect(unboxCallouts("> [!quote] The Cartographer's Directive\n> Follow the water.\n>\n> Then **build**.")).toBe("Follow the water.\n\nThen **build**.");
  });
  it("keeps a lesson without sections on one page", () => {
    const { module, pages } = lessonPages("# Lesson I: Clay\n\n> [!quote] The Potter's Directive\n> Know your material.\n\nClay shrinks.");
    expect(module).toBeNull();
    expect(pages).toHaveLength(1);
    expect(pages[0].md).toContain("Potter's Directive");
  });
});

describe("frontmatter", () => {
  const doc = "---\naliases:\ntags:\n  - lesson\n  - history\ndeadline: 2026-01-01\ncompleted: false\n---\n\n# Body\n";
  it("edits one key in place and keeps everything else", () => {
    const out = setField(doc, "completed", true);
    expect(out).toContain("completed: true");
    expect(out).toContain("  - history");
    expect(out.endsWith("# Body\n")).toBe(true);
  });
  it("replaces a list value cleanly", () => {
    const out = setField(doc, "tags", "x");
    expect(parseDoc(out).data.tags).toBe("x");
    expect(out).not.toContain("  - lesson");
    expect(out).toContain("deadline: 2026-01-01");
  });
  it("adds a missing key", () => {
    expect(parseDoc(setField(doc, "image", "a.png")).data.image).toBe("a.png");
  });
});

describe("syllabus", () => {
  it("reads modules from callouts", () => {
    const text = `# Syllabus\n**Total Hours:** 120\n\n> [!info]- Module I: The Fire (Beginnings)\n> ### Anchor\n> Light a fire.\n> ### Challenge\n> Keep it going.\n\n> [!info]- Module II: Water\n> ### Anchor\n> Boil.\n`;
    const s = parseSyllabus(text);
    expect(s.modules.map((m) => [m.number, m.title, m.subtitle])).toEqual([
      [1, "The Fire", "Beginnings"],
      [2, "Water", ""],
    ]);
    expect(s.modules[0].anchor).toContain("Light a fire");
    expect(s.totalHours).toBe(120);
  });
  it("reads each module's own Apparatus, keeping its detail lines", () => {
    const text = `> [!info]- Module I: Clay\n> ### Anchor\n> Pinch.\n> ### Apparatus\n> - **Clay**: 2 kg, from a craft shop\n> \t- stoneware keeps best\n> ### References\n> - [ ] *The Potter's Book*\n\n> [!info]- Module II: Wheel\n> ### Anchor\n> Centre.\n`;
    const s = parseSyllabus(text);
    expect(s.modules[0].apparatus).toBe("- **Clay**: 2 kg, from a craft shop\n\t- stoneware keeps best");
    expect(s.modules[0].references).toHaveLength(1);
    expect(s.modules[1].apparatus).toBe("");
  });
});

describe("schedule", () => {
  const t = (title: string, hours: number, kind: PlanTask["kind"] = "study", lessonId: string | null = title): PlanTask => ({ course: "C", courseSlug: "c", color: "#000", kind, lessonId, module: 1, title, hours });
  const today = "2026-12-07"; // a Monday
  it("only plans on study days and starts today", () => {
    const { sessions } = buildPlan({ today, studyDays: [1, 3, 6], weeklyHours: 3, queues: [[t("a", 2), t("a", 0.5, "viva", "a")]] });
    expect(sessions[0].date).toBe(today);
    for (const s of sessions) expect([1, 3, 6]).toContain(weekday(s.date));
  });
  it("never leaves tiny crumbs", () => {
    const { sessions } = buildPlan({ today, studyDays: [1, 3, 6], weeklyHours: 4, queues: [[t("a", 2.6), t("b", 1.1), t("c", 3)]] });
    for (const s of sessions) expect(s.minutes).toBeGreaterThanOrEqual(15);
  });
  it("puts the viva at least a day after the study", () => {
    const { sessions, finish } = buildPlan({ today, studyDays: [0, 1, 2, 3, 4, 5, 6], weeklyHours: 14, queues: [[t("a", 1), t("a", 0.5, "viva", "a")]] });
    const study = sessions.find((s) => s.kind === "study")!;
    const viva = sessions.find((s) => s.kind === "viva")!;
    expect(viva.date > study.date).toBe(true);
    expect(finish.a).toBe(viva.date);
    expect(finish["course:c"]).toBe(viva.date);
  });
  it("rotates between courses", () => {
    const q2 = [{ ...t("x", 0.5), course: "D", courseSlug: "d" }];
    const { sessions } = buildPlan({ today, studyDays: [1, 3, 6], weeklyHours: 1.5, queues: [[t("a", 0.5), t("b", 0.5)], q2] });
    expect(sessions.map((s) => s.courseSlug).slice(0, 2)).toEqual(["c", "d"]);
  });
});

describe("game", () => {
  it("earns rank by examined work only", () => {
    expect(rankFor({ vivas: 0, modules: 0, capstones: 0 }).rank).toBe("Novice");
    expect(rankFor({ vivas: 1, modules: 0, capstones: 0 }).rank).toBe("Student");
    expect(rankFor({ vivas: 40, modules: 0, capstones: 0 }).rank).toBe("Student"); // many lessons, no module finished
    const adept = rankFor({ vivas: 12, modules: 4, capstones: 0 });
    expect(adept.rank).toBe("Adept");
    expect(adept.next).toMatchObject({ name: "Lecturer", have: 4, need: 6 });
    expect(rankFor({ vivas: 30, modules: 10, capstones: 0 }).rank).toBe("Lecturer"); // no Capstone, no Professor
    expect(rankFor({ vivas: 30, modules: 10, capstones: 1 }).rank).toBe("Professor");
    expect(rankFor({ vivas: 60, modules: 20, capstones: 2 }).next).toBeNull();
  });
  it("lapses a rank after two unkept weeks and restores it with one kept week", () => {
    const days = [1, 3, 6]; // Mon, Wed, Sat: a kept week needs two of them
    const wk1 = ["2026-11-02", "2026-11-04"]; // week of Mon 2 Nov, kept
    const today = "2026-11-25"; // Wed, three weeks later
    // one unkept week is forgiven
    expect(standing(new Set(wk1), "2026-11-16", days).lapsed).toBe(false);
    // two unkept weeks in a row: lapsed
    const s = standing(new Set(wk1), today, days);
    expect(s.lapsed).toBe(true);
    expect(s.unkeptWeeks).toBe(2);
    // one study day this week is not yet a kept week
    expect(standing(new Set([...wk1, "2026-11-23"]), today, days).lapsed).toBe(true);
    // the second one is: restored at once
    expect(standing(new Set([...wk1, "2026-11-23", "2026-11-25"]), today, days).lapsed).toBe(false);
  });
  it("does not count the open week against you, and tracks kept weeks in a row", () => {
    const days = [1, 3, 6];
    const kept = ["2026-11-02", "2026-11-04", "2026-11-09", "2026-11-11", "2026-11-16", "2026-11-18", "2026-11-23", "2026-11-25"];
    const s = standing(new Set(kept), "2026-11-30", days); // Monday of an empty new week
    expect(s.lapsed).toBe(false);
    expect(s.bestKeptRun).toBe(4);
    expect(standing(new Set(), "2026-11-30", days).lapsed).toBe(false);
  });
  it("counts a streak and forgives one missed day a week", () => {
    const today = "2026-12-10"; // Thursday
    const days = new Set([today, addDays(today, -1), addDays(today, -3)]); // missed Monday-ish gap of one day
    const s = streak(days, today);
    expect(s.days).toBe(3);
    expect(s.shieldsUsed).toBe(1);
  });
  it("doesn't break the streak before today's study", () => {
    const today = "2026-12-10";
    expect(streak(new Set([addDays(today, -1), addDays(today, -2)]), today).days).toBe(2);
  });
  it("breaks after two missed days in a row", () => {
    const today = "2026-12-10";
    expect(streak(new Set([addDays(today, -3)]), today).days).toBe(0);
  });
});

describe("capstone title block", () => {
  it("turns the syllabus's LaTeX title into a plain heading and keeps the brief as prose", () => {
    const text = "# The Final Capstone\n\n## $$\nThe \\ Codex \\ of \\ Origins\n$$\n\nYou will produce a \"Book of Ancestors.\"\n\n---\n# Estimate: Total Hours - 150\n";
    const { capstone } = parseSyllabus(text);
    expect(capstone).toBe("## The Codex of Origins\n\nYou will produce a \"Book of Ancestors.\"\n\n---");
    expect(capstoneTitle(capstone!)).toBe("The Codex of Origins");
    const html = renderMarkdown(capstone!);
    expect(html).not.toContain("$$");
    expect(html).toContain("Book of Ancestors");
    expect(html).not.toContain("katex");
  });
});

describe("scholar's library", () => {
  it("reads the books a lesson names, as PROTOCOLUS writes them", async () => {
    const fs = await import("node:fs");
    const { scholarsLibrary } = await import("@/lib/server/reading");
    const { body } = parseDoc(fs.readFileSync("prompts/examples/lesson.md", "utf8"));
    expect(scholarsLibrary(body)).toEqual([
      { book: "**Guns, Germs, and Steel** by Jared Diamond", utility: "Provides the scientific breakdown of the 'Anna Karenina Principle' and the biological data of the Eurasian advantage." },
    ]);
    expect(scholarsLibrary("## Scholar's Library\n\n- **A** by B\n- **C** by D\n\t- *Why.*\n\n## Protocol\n\n- step")).toEqual([{ book: "**A** by B", utility: "" }, { book: "**C** by D", utility: "Why." }]);
    expect(scholarsLibrary("# No library here")).toEqual([]);
  });
  it("finds the books a newer lesson quotes as evidence, with no Scholar's Library section", async () => {
    const { scholarsLibrary } = await import("@/lib/server/reading");
    const md = "# Lesson I\n\n> [!quote] The Cartographer's Directive\n> Follow the water.\n\n### 1. The Theoretical Anchor\n**Point.** Water rules.\n\n**Evidence.**\n> [!quote] Herodotus, *The Histories*\n> Egypt is the gift of the river.\n\n### 2. The Practical Logic\n> [!quote] Herodotus, *The Histories*\n> Again.\n\n> [!quote]- Jared Diamond, _Guns, Germs, and Steel_\n> Grass.";
    expect(scholarsLibrary(md)).toEqual([{ book: "**The Histories** by Herodotus", utility: "" }, { book: "**Guns, Germs, and Steel** by Jared Diamond", utility: "" }]);
    expect(scholarsLibrary(md + "\n\n---\n\n# Exercise I - Flood\n> [!quote] Pliny, *Natural History*\n> x")).toHaveLength(2);
    expect(scholarsLibrary("> [!quote] James Bond, in *Monastic Archaeology*\n> x\n\n> [!quote] Vitruvius, *The Ten Books on Architecture*, Book VIII\n> y")).toEqual([
      { book: "**Monastic Archaeology** by James Bond", utility: "" },
      { book: "**The Ten Books on Architecture** by Vitruvius", utility: "" },
    ]);
  });
  it("keeps the space between a callout title's author and an italic book title", () => {
    expect(renderMarkdown("> [!quote] Mick Aston, *Monasteries in the Landscape*\n> Text.")).toContain("Mick Aston, <em>Monasteries in the Landscape</em>");
  });
});

describe("lectio book list", () => {
  it("gives one entry per book, however each lesson cites it", async () => {
    const { uniqueBooks } = await import("@/lib/server/reading");
    const books = uniqueBooks([
      "Guns, Germs, and Steel, Part 1 & 2.",
      "**Guns, Germs, and Steel** by Jared Diamond (Ch. 8, \"Apples or Indians\")",
      "Guns, Germs, and Steel by Jared Diamond, Ch. 14 (\"From Egalitarianism to Kleptocracy\") and Ch. 11 (\"Lethal Gift of Livestock\")",
      "Guns, Germs, and Steel, Chapter 12 (\"Blueprints and Borrowed Letters\"), by Jared Diamond",
      "The Histories, Book II (On Egypt).",
      "The Histories by Herodotus (trans. Aubrey de Sélincourt or the Perseus/Macaulay text)",
      "The Histories by Herodotus, Book I §§178–200 (Babylon)",
      "The Histories, Book II by Herodotus",
      "Archaic Bookkeeping: Early Writing and Techniques of Economic Administration in the Ancient Near East by Hans J. Nissen, Peter Damerow & Robert K. Englund",
      "Archaic Bookkeeping by Hans J. Nissen, Peter Damerow & Robert K. Englund",
      "The Golden Bough, \"The Magician and his Magic\".",
      "The Golden Bough (Abridged) by James George Frazer",
      "The Code of Hammurabi, trans. L. W. King (Yale Avalon Project, free online)",
      "The Plague Prayers of Muršili II (Hittite, c. 1320s BCE; in Pritchard's Ancient Near Eastern Texts), with the Mari letter of Zimri-Lim to Šibtu",
    ]);
    expect(books.map((b) => [b.title, b.author])).toEqual([
      ["Guns, Germs, and Steel", "Jared Diamond"],
      ["The Histories", "Herodotus"],
      ["Archaic Bookkeeping", "Hans J. Nissen, Peter Damerow & Robert K. Englund"],
      ["The Golden Bough", "James George Frazer"],
      ["The Code of Hammurabi", ""],
      ["The Plague Prayers of Muršili II", ""],
    ]);
  });
});

describe("study time", () => {
  it("shows the study window on the Study calendar", () => {
    expect(studySpan(16 * 60, 80)).toBe("4:00 – 5:20 pm");
    expect(studySpan(11 * 60 + 30, 80)).toBe("11:30 am – 12:50 pm");
    expect(studySpan(23 * 60 + 30, 60)).toBe("11:30 pm – 12:30 am");
  });
});
