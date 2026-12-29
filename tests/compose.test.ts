import { describe, expect, it } from "vitest";
import { continueBlock, nestHeadings, prefixLines, wordCount, wrap } from "../src/lib/compose";
import { parseVivaNote } from "../src/lib/vivanote";

describe("answer editor edits", () => {
  it("wraps and unwraps a selection in bold", () => {
    const a = wrap("a word here", 2, 6, "**");
    expect(a.text).toBe("a **word** here");
    expect(a.text.slice(a.start, a.end)).toBe("word");
    const b = wrap(a.text, a.start, a.end, "**");
    expect(b.text).toBe("a word here");
  });

  it("inserts a placeholder when nothing is selected", () => {
    const a = wrap("x ", 2, 2, "*", "italic");
    expect(a.text).toBe("x *italic*");
    expect(a.text.slice(a.start, a.end)).toBe("italic");
  });

  it("turns a line into a heading, swaps heading levels, and toggles off", () => {
    const h2 = prefixLines("one\ntwo", 5, 5, "## ");
    expect(h2.text).toBe("one\n## two");
    expect(prefixLines(h2.text, 6, 6, "### ").text).toBe("one\n### two");
    expect(prefixLines(h2.text, 6, 6, "## ").text).toBe("one\ntwo");
  });

  it("numbers selected lines and skips blank ones", () => {
    const t = "a\nb\n\nc";
    expect(prefixLines(t, 0, t.length, "1. ").text).toBe("1. a\n2. b\n\n3. c");
    expect(prefixLines(t, 0, t.length, "- ").text).toBe("- a\n- b\n\n- c");
  });

  it("continues a list on Enter and ends it on an empty item", () => {
    const t = "- first";
    const n = continueBlock(t, t.length, t.length)!;
    expect(n.text).toBe("- first\n- ");
    const end = continueBlock(n.text, n.start, n.end)!;
    expect(end.text).toBe("- first\n");
    expect(continueBlock("3. third", 8, 8)!.text).toBe("3. third\n4. ");
    expect(continueBlock("plain", 5, 5)).toBeNull();
  });

  it("counts words", () => {
    expect(wordCount("  ")).toBe(0);
    expect(wordCount("## A heading\n\nand two")).toBe(5);
  });
});

describe("student headings in the Viva note", () => {
  it("keeps them below the note's own sections", () => {
    expect(nestHeadings("# Plan\n## Steps\n### Fine\n```\n# code\n```")).toBe("### Plan\n### Steps\n### Fine\n```\n# code\n```");
  });
});
