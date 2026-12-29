import { describe, expect, it } from "vitest";
import { script, spoken } from "@/lib/lecture/speech";
import { loudness, wordTimes } from "@/lib/lecture/timing";

const aloud = (t: string, say?: { word: string; as: string }[]) => spoken(t, say).words.filter(Boolean).join(" ");

describe("how a sentence is said aloud", () => {
  it.each([
    ["It climbs to 23.44° N at the June solstice.", "It climbs to twenty-three point four four degrees north at the June solstice"],
    ["At −2.2° the day runs 12 h 15 min.", "At minus two point two degrees the day runs twelve hours fifteen minutes"],
    ["About 1,200 m of wall in 1789, and 1,500 more.", "About one thousand two hundred metres of wall in seventeen eighty-nine and one thousand five hundred more"],
    ["In 1905, 5–10 cm (or 20%) cost $40.", "In nineteen oh five five to ten centimetres or twenty percent cost forty dollars"],
    ["Section S is 1 m wide.", "Section S is one metre wide"],
    ["The wall is 1500 m long.", "The wall is one thousand five hundred metres long"],
  ])("%s", (text, want) => expect(aloud(text)).toBe(want));
  it("says a name the way it is told to", () => expect(aloud("Guayaquil’s sun, in Guayaquil.", [{ word: "Guayaquil", as: "gwye-ah-keel" }])).toBe("gwye-ah-keel's sun in gwye-ah-keel"));
  it("keeps one entry for every word, with the stops the voice should make", () => {
    const s = spoken("So it is (roughly) this: one — or two.");
    expect(script(s)).toHaveLength(9);
    expect(script(s).filter(Boolean).at(-1)).toMatch(/two\.$/);
  });
});

describe("where each word falls in a recording", () => {
  const HZ = 24000;
  /** a sound made of loud stretches and silences, in seconds */
  const sound = (...parts: [number, boolean][]) => Float32Array.from(parts.flatMap(([s, on]) => Array.from({ length: s * HZ }, (_, i) => (on ? 0.3 * Math.sin(i / 8) : 0))));
  it("puts the word after a stop where the voice begins again", () => {
    const at = wordTimes(["one", "two", "three", "four"], ["", ",", "", "."], sound([1, true], [0.5, false], [1, true]), HZ);
    expect(at).toHaveLength(4);
    expect(at[2]).toBeGreaterThan(1.3);
    expect(at[2]).toBeLessThan(1.7);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("opens the mouth where there is sound and shuts it where there is none", () => {
    const loud = loudness([sound([1, true], [1, false])], HZ);
    expect(loud).toMatch(/^\d{49,51}$/);
    expect(Number(loud[12])).toBeGreaterThan(3);
    expect(loud[40]).toBe("0");
  });
});
