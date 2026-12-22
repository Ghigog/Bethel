import { expect, it } from "vitest";
import { studentExercise } from "@/lib/exercise";

it("shows the exercise without the parts that only guide the board", () => {
  const md = "## Briefing\nRead.\n\n## Praxis\n### Phase A: Setup\n**(Duration: 15 Minutes)**\n\n1. Clear the desk.\n\n---\n\n## NotebookLM Directive\n\"A summary.\"\n\n---\n\n## Session Clock\n- 00:00 Begin\n### Later\nMore.\n\n## Socratic Friction\nWhy?\n\n---\n\n## Session Clock\n1. End.";
  expect(studentExercise(md)).toBe("## Briefing\nRead.\n\n## Praxis\n### Phase A: Setup\n\n1. Clear the desk.\n\n---\n\n## Socratic Friction\nWhy?");
  expect(studentExercise("Take the duration: 15 minutes.")).toBe("Take the duration: 15 minutes.");
  // older ones carry the directive in italics, with no heading
  expect(studentExercise("# Practicum\r\n\r\n*This document covers\r\nemulsions.*\r\n\r\n## Briefing\r\nRead.")).toBe("# Practicum\n\n## Briefing\nRead.");
  expect(studentExercise("# Practicum\n\n## Briefing\n*Read.*")).toBe("# Practicum\n\n## Briefing\n*Read.*");
});

import { exerciseParts, placeTroubles } from "@/lib/exercise";
import { readFileSync } from "node:fs";

const GARDEN = `# Exercise I - The Stick, the Table and the True Line

## Briefing

You need three things in mind.

### Two Routes to One Line
The shadow and the table agree.

> [!question] Which is truer?
> Think about it.

---

## Praxis

You will find true north twice and compare.

### Phase I: Setup
**(Duration: 20 Minutes)**
1. Drive the stick upright.

### Phase II: Iteration
1. Mark the shadow tip every 15 minutes.

### Phase III: Verification
1. Compare the two lines.

### Troubleshooting

> [!warning] The shadow tip will not sit still
> **Symptom:** The tip blurs.
> **Solution:** Use a pointed stick and mark the shadow tip at the sharpest point.

> [!warning] The two lines disagree by more than 5°
> **Symptom:** Big gap between the shadow line and the compass line.
> **Solution:** Correct the compass for declination.

## Socratic Friction

1. Why noon?
2. Why a stick?

---

## Session Clock
- 00:00 Begin`;

it("splits an exercise into the notes pinned on its board", () => {
  const p = exerciseParts(GARDEN)!;
  expect(p.title).toBe("Exercise I - The Stick, the Table and the True Line");
  expect(p.briefing).toContain("### Two Routes to One Line");
  expect(p.briefing).toContain("[!question] Which is truer?");
  expect(p.briefing).toContain("### The work\n\nYou will find true north twice and compare.");
  expect(p.briefing).not.toMatch(/Phase I|Drive the stick|Session Clock/);
  expect(p.troubles.map((t) => t.title)).toEqual(["The shadow tip will not sit still", "The two lines disagree by more than 5°"]);
  expect(p.troubles[0].body).toBe("**Symptom:** The tip blurs.\n**Solution:** Use a pointed stick and mark the shadow tip at the sharpest point.");
  expect(p.friction).toBe("1. Why noon?\n2. Why a stick?");
  expect(exerciseParts("Just do the thing.")).toBeNull();
});

it("reads the house example's exercise", () => {
  const md = readFileSync("prompts/examples/lesson.md", "utf8");
  const p = exerciseParts(md.slice(md.indexOf("# Exercise I")))!;
  expect(p.title).toMatch(/^Exercise I - The Inventory of the Gods/);
  expect(p.troubles.map((t) => t.title)).toEqual(['The "Llama Apology"', 'The "Maize Miracle"']);
  expect(p.friction).toMatch(/^1\. \*\*The Counter-Factual/);
  expect(p.briefing).toContain("Biogeographical Inventory");
});

it("pins each warning beside the section it belongs to", () => {
  const troubles = exerciseParts(GARDEN)!.troubles;
  const base = { kind: "table", instructions: "" };
  // a new plan names them
  const named = placeTroubles(troubles, [
    { ...base, id: "s1", kind: "checklist", title: "Apparatus", troubleshooting: [] },
    { ...base, id: "s2", title: "Shadow tips", troubleshooting: ["The shadow tip will not sit still"] },
    { ...base, id: "s3", title: "Compare", troubleshooting: ["the two lines disagree by more than 5"] },
  ]);
  expect(named.map((t) => t.section)).toEqual(["s2", "s3"]);
  // an older plan copied the warning into the directions
  const old = placeTroubles(troubles, [
    { ...base, id: "s1", kind: "checklist", title: "Apparatus", instructions: "Bring a stick and a compass." },
    { ...base, id: "s2", title: "Shadow tips", instructions: "1. Mark the shadow tip every 15 minutes. If the tip blurs, use a pointed stick." },
    { ...base, id: "s3", title: "Compare the lines", instructions: "1. Compare. If they disagree by more than 5 degrees, correct the compass for declination." },
  ]);
  expect(old.map((t) => t.section)).toEqual(["s2", "s3"]);
});

import { normaliseSpec } from "@/lib/board/spec";
it("tells a plan written for pinned notes from an older one", () => {
  const sec = { kind: "statement", title: "Claim", instructions: "State it." };
  expect(normaliseSpec({ sections: [sec] }).notes).toBeUndefined();
  expect(normaliseSpec({ sections: [{ ...sec, troubleshooting: [] }] }).notes).toBe(true);
  // and it survives being written and read back
  expect(normaliseSpec(JSON.parse(JSON.stringify(normaliseSpec({ sections: [{ ...sec, troubleshooting: [] }] })))).notes).toBe(true);
});
