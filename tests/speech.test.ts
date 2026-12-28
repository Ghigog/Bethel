import { describe, expect, it } from "vitest";
import { breaths, clauses, owners, spoken, toKokoro, wordTimes } from "@/lib/lecture/speech";

const aloud = (t: string, say?: { word: string; as: string }[]) => spoken(t, say).words.filter(Boolean).join(" ");

describe("how a sentence is said aloud", () => {
  it.each([
    ["It climbs to 23.44° N at the June solstice.", "It climbs to 23.44 degrees north at the June solstice"],
    ["At −2.2° the day runs 12 h 15 min.", "At minus 2.2 degrees the day runs 12 hours 15 minutes"],
    ["About 1,200 m of wall in 1789, and 1,500 more.", "About 1200 metres of wall in 17 89 and 1500 more"],
    ["In 1905, 5–10 cm (or 20%) cost $40.", "In 19 oh 5 5 to 10 centimetres or 20 percent cost 40 dollars"],
    ["Section S is 1 m wide.", "Section S is 1 metre wide"],
    ["The wall is 1500 m long.", "The wall is 1500 metres long"],
  ])("%s", (text, want) => expect(aloud(text)).toBe(want));
  it("says a name the way it is told to", () => expect(aloud("Guayaquil’s sun, in Guayaquil.", [{ word: "Guayaquil", as: "gwye-ah-keel" }])).toBe("gwye-ah-keel's sun in gwye-ah-keel"));
  it("pauses where the sentence does, and keeps one entry for every word", () => {
    const s = spoken("So it is (roughly) this: one — or two.");
    expect(clauses(s).map((c) => c.text + c.stop)).toEqual(["So it is,", "roughly,", "this:", "one—", "or two."]);
    expect(s.words).toHaveLength(9);
  });
});

describe("which sound belongs to which word", () => {
  it("when small words are run together", () => {
    const whole = toKokoro("ðə sˈʌn dʌznˌɑːt wˈɑːndɚ");
    const of = owners(whole, ["ðə", "sˈʌn", "dˈʌz", "nˌɑːt", "wˈɑːndɚ"].map(toKokoro));
    const start = (i: number) => [...whole].slice(of.indexOf(i)).join("").replace(/^[\sˈˌ]+/, "").slice(0, 2);
    expect([0, 1, 2, 3, 4].map(start)).toEqual(["ðə", "sˈ", "dʌ", "nˌ", "wˈ"]);
  });
  it("and so when each word is said, never out of order, whatever is silent", () => {
    const s = spoken("The sun — rises.");
    const bs = breaths(s, clauses(s).map((c) => ({ whole: c.text.toLowerCase(), single: s.words.slice(c.from, c.to).map((w) => w.toLowerCase()) })));
    expect(bs).toHaveLength(1);
    const at = wordTimes(4, [{ breath: bs[0], durations: new Array(bs[0].ids.length + 2).fill(1), seconds: bs[0].ids.length + 2 }]);
    expect(at).toHaveLength(4);
    expect(at[0]).toBe(1);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(at.every(Number.isFinite)).toBe(true);
  });
});
