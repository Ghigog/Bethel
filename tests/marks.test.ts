import { describe, expect, it } from "vitest";
import { boardText } from "@/lib/board/extract";
import { cleanMarks, cleanTally, MAX_MARK_TEXT, MAX_MARKS } from "@/lib/board/marks";
import { normaliseSpec } from "@/lib/board/spec";

const spec = normaliseSpec({ sections: [
  { kind: "instruction", title: "Read this", instructions: "Do it." },
  { kind: "table", title: "Daylight", columns: ["Sun", "Hours"], rows: ["June", "July"], success: ["Filled in"] },
  { kind: "slots", title: "Facts", items: ["Fact 1", "Fact 2"] },
  { kind: "slots", title: "Facts", items: ["Fact 3"] },
  { kind: "cards", title: "Chain", items: ["Clay", "Fire"], blank: 1 },
] });
const raw = (over: Record<string, unknown>) => ({ section: 2, where: "section", item: 0, column: 0, pen: "red", sign: "cross", comment: "No.", loud: false, ...over });
const one = (over: Record<string, unknown>) => cleanMarks([raw(over)], spec)[0];

describe("the Examiner's marks", () => {
  it("count from 1 as given and from 0 as kept", () => {
    expect(one({ where: "item", item: 2, column: 1, sign: "circle" })).toEqual({ section: "s2", where: "item", item: 1, column: 0, pen: "red", sign: "circle", text: "No.", loud: false });
    expect(one({ where: "item", item: 1 })).toMatchObject({ item: 0, column: -1 }); // the whole row
    expect(one({ section: 3, where: "item", item: 2, column: 2 })).toMatchObject({ section: "s3", item: 1, column: -1 }); // a list has no columns
  });

  it("drop an unknown section, and keep a remark on the board as a whole", () => {
    expect(cleanMarks([raw({ section: 9 }), raw({ section: 0, where: "item", item: 3 })], spec)).toMatchObject([{ section: "", where: "section", item: -1, column: -1 }]);
    expect(cleanMarks([raw({})], null)).toEqual([]);
  });

  it("fall back to the section when the row or the list pointed at is not there", () => {
    for (const item of [0, 3, -1, NaN, "2"]) expect(one({ where: "item", item, column: 1 })).toMatchObject({ section: "s2", where: "section", item: -1, column: -1 });
    expect(one({ where: "item", item: 1, column: 3 })).toMatchObject({ where: "item", item: 0, column: -1 });
    expect(one({ where: "done" }).where).toBe("done");
    expect(one({ section: 3, where: "done" }).where).toBe("section");
  });

  it("are plain words, with Markdown stripped and signs that mean something kept", () => {
    expect(one({ comment: "## **0/4.** These are\n*not* `ticked`." }).text).toBe("0/4. These are not ticked.");
    expect(one({ comment: "**All of _this_ is right**" }).text).toBe("All of this is right");
    expect(one({ comment: "5 > 3, 3 * 4 * 5, and 3*4*5, row #2" }).text).toBe("5 > 3, 3 * 4 * 5, and 3*4*5, row #2");
    expect(one({ comment: "x".repeat(500) }).text).toHaveLength(MAX_MARK_TEXT);
  });

  it("are bounded, and nonsense never throws", () => {
    expect(cleanMarks(Array.from({ length: 60 }, () => raw({})), spec)).toHaveLength(MAX_MARKS);
    expect(cleanMarks([null, 4, "x", raw({ comment: "", sign: "none" })], spec)).toEqual([]);
    expect(cleanMarks("x", spec)).toEqual([]);
    expect(one({ pen: "purple", sign: "star", loud: "yes" })).toMatchObject({ pen: "blue", sign: "none", loud: false });
  });
});

describe("the tally", () => {
  it("has one row a section, in board order, even when two share a title", () => {
    const row = (section: unknown, finding: string, pen = "green") => ({ section, finding, pen });
    expect(cleanTally([row(4, "Empty", "red"), row(2, "**2 of 2** right"), row(3, "Fine", "pink"), row(2, "again"), row(9, "x"), row(3, ""), null], spec)).toEqual([
      { title: "Daylight", finding: "2 of 2 right", pen: "green" },
      { title: "Facts", finding: "Fine", pen: "blue" },
      { title: "Facts", finding: "Empty", pen: "red" },
    ]);
    expect(cleanTally(undefined, spec)).toEqual([]);
  });
});

describe("the numbers the Examiner marks by", () => {
  it("are on every row, column and item of the board as it is read to him", () => {
    const text = boardText(spec, {});
    expect(text).toContain('Columns by number: 1 "Sun", 2 "Hours"');
    expect(text).toContain("|  | Sun | Hours |\nRow 1. | June |  |  |\nRow 2. | July |  |  |");
    expect(text).toContain("1. Fact 1: (empty)\n2. Fact 2: (empty)");
    expect(text).toContain('Items by number: 1 "Clay", 2 "Fire"');
  });
});
