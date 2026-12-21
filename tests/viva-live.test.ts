import { describe, expect, it } from "vitest";
import { itemsSoFar } from "@/lib/viva/partial";

describe("reading the Examiner's marks while he is still writing", () => {
  const whole = JSON.stringify({ marks: [{ section: 1, comment: 'A brace } and a quote " in words', pen: "red" }, { section: 2, nested: { a: [1, 2] }, comment: "ok" }], tally: [{ section: 1 }], opening: "Sit." });
  it("gives each mark once its closing brace has arrived, and never half of one", () => {
    let seen = 0;
    for (let n = 0; n <= whole.length; n++) {
      const got = itemsSoFar(whole.slice(0, n), "marks");
      expect(got.length).toBeGreaterThanOrEqual(seen);
      seen = got.length;
      got.forEach((m) => expect(m).toHaveProperty("comment"));
    }
    expect(itemsSoFar(whole, "marks")).toEqual(JSON.parse(whole).marks);
  });
  it("stops at the end of the array, and finds nothing where there is none", () => {
    expect(itemsSoFar(whole, "marks")).toHaveLength(2);
    expect(itemsSoFar('{"opening":"Sit."', "marks")).toEqual([]);
    expect(itemsSoFar("not json at all }", "marks")).toEqual([]);
    expect(itemsSoFar('{ "marks" : [ ], "tally": [{"section":1}]', "marks")).toEqual([]);
  });
});
