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
