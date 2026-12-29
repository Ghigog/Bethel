import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseExpr } from "@/lib/lecture/expr";
import { cueOf, type Lecture, normaliseLecture, parseOp, plainLesson } from "@/lib/lecture/lecture";
import { clockOf, compile, shapeOf, slideAt, valuesAt } from "@/lib/lecture/draw";
import { review } from "@/lib/lecture/review";
import { lessonPages } from "@/lib/markdown";

const at = (f: string) => fs.readFileSync(path.resolve(__dirname, "fixtures/lectures", f), "utf8");
const LESSON = lessonPages(at("noon-sun.md"), { onBoard: true }).pages.map((p) => ({ title: p.title, text: plainLesson(p.md) }));
const lecture = () => normaliseLecture(JSON.parse(at("noon-sun.json")));
const faults = (change: (l: Lecture) => void) => {
  const l = lecture();
  change(l);
  return review(l, LESSON).faults;
};

describe("sums in a drawing", () => {
  it.each([
    ["2+3*4", 14],
    ["-(2+3)^2", -25],
    ["2^3^2", 512],
    ["450-270*sin(up)", 315],
    ["max(1, atan2(1,1))", 45],
    ["6/3/2", 1],
  ])("%s", (text, n) => expect(parseExpr(text).at({ up: 30 })).toBeCloseTo(n));
  it.each(["2+", "(3", "alert(1)", "constructor(1)", "a.b", "3 4", "toString()", "-".repeat(99) + "1"])("refuses %s", (text) => expect(() => parseExpr(text)).toThrow());
  it("has no answer for a name it was not given", () => expect(parseExpr("toString+1").at({})).toBeNaN());
});

describe("a drawing command", () => {
  it("is read with its options", () => {
    expect(parseOp('write 100,200 "two words, and a comma" 40 blue center as=note')).toMatchObject({ kind: "write", text: "two words, and a comma", ink: "blue", align: "center", as: "note" });
    expect(parseOp("line 10,20 max(1, 2),30 dash thick")).toMatchObject({ dash: true, thick: 1.8 });
    expect(parseOp("look 1 2")).toEqual({ kind: "look", slides: [1, 2] });
  });
  it.each([["circle 1,2", "plain numbers"], ["write 1,2 34", "quotation marks"], ["hologram 1,2", "no command"], ["line 1,2", "points"], ["set 3 4", "name and a number"], ['write 1,2 "open', "left open"], ["look 0", "slide numbers"]])("%s is refused with a reason", (text, why) => expect(() => parseOp(text)).toThrow(why));
});

describe("the words said", () => {
  it("are found by a word or a phrase, whatever the punctuation", () => {
    const text = "It climbs to 23.44° N at the June solstice, and “sinks” to 23.44° S.";
    expect([cueOf(text, "climbs"), cueOf(text, "23.44° S"), cueOf(text, "June solstice"), cueOf(text, "Sinks"), cueOf(text, ""), cueOf(text, "July")]).toEqual([1, 12, 7, 10, -1, null]);
  });
  it("are the lesson's own, without its boxes, headings or marks", () => {
    expect(LESSON.map((s) => s.title)).toEqual(["The Theoretical Anchor", "The Practical Logic"]);
    expect(LESSON[0].text).toContain("where it stands straight up, and that");
    expect(LESSON[0].text).not.toMatch(/never reads|Anchor/);
    expect(plainLesson("A *book* by [[Someone|her]] and snake_case, 2 * 3.\n\n$$x$$\n\n1. First.")).toBe("A book by her and snake_case, 2 * 3. First.");
  });
});

describe("reading a lecture over", () => {
  it("passes one with nothing wrong in it", () => expect(faults(() => {})).toEqual([]));
  it.each<[string, (l: Lecture) => void, RegExp]>([
    ["words that are not the lesson's", (l) => void (l.lines[0].text = "The sun is a star."), /not in the lesson word for word/],
    ["half a sentence", (l) => void (l.lines[0].text = "The sun is overhead somewhere"), /part way through/],
    ["lines out of order", (l) => void l.lines.reverse(), /earlier in the lesson/],
    ["a cue nobody says", (l) => void (l.lines[0].draw[0].on = "moon"), /"moon" is not said/],
    ["a value nobody gave", (l) => void (l.lines[0].draw[0].do = "circle 300,380 size"), /size is not among the values/],
    ["setting a value that follows from others", (l) => void (l.lines[2].draw[0].do = "set up 3"), /up is worked out/],
    ["a drawing off the slide", (l) => void (l.lines[0].draw[0].do = "circle 300,380 400"), /the circle runs off the slide/],
    ["words off the slide", (l) => void (l.lines[0].draw[0].do = 'write 700,300 "a long note at the edge" 40'), /runs off the slide/],
    ["words over words", (l) => void (l.lines[0].draw[0].do = 'write 60,655 "declination" 34'), /lies over the words/],
    ["a line through words", (l) => void (l.lines[0].draw[0].do = "line 40,640 600,640"), /the line .* lies over the words/],
    ["a moving drawing that ends up off the slide", (l) => void (l.lines[1].draw[0].do = "sun 300,380-15*dec"), /runs off|lies over/],
    ["only one of the two sections", (l) => void l.lines.splice(6), /hardly touches "The Practical Logic"/],
    ["too little said", (l) => void l.lines.splice(3, 6), /says only/],
    ["a slide nobody goes to", (l) => void l.slides.push("Spare"), /Slide 5 is never used/],
  ])("finds %s", (_what, change, says) => expect(faults(change).join("\n")).toMatch(says));
  it("leaves out only what cannot be used", () => {
    const l = lecture();
    l.lines[0].text = "Made up.";
    l.lines[1].draw[0].do = "nonsense";
    const { kept } = review(l, LESSON);
    expect([kept.lines.length, kept.lines[0].draw.length]).toEqual([lecture().lines.length - 1, 2]);
    expect(() => compile(kept, clockOf(kept, []))).not.toThrow();
  });
  it("takes anything at all without falling over", () => {
    for (const raw of [null, "x", {}, { slides: [1], lines: [null, { text: 3 }] }, { slides: ["a"], lines: [{ text: "x", slide: "9", draw: [{}] }] }]) expect(() => review(normaliseLecture(raw), LESSON)).not.toThrow();
  });
});

describe("a lecture over time", () => {
  const l = lecture();
  const times = clockOf(l, []);
  const s = compile(l, times);
  it("has one pen, which does one thing at a time and never before its word", () => {
    for (let i = 1; i < s.items.length; i++) expect(s.items[i].t0).toBeGreaterThan(s.items[i - 1].t1);
    const june = s.items.find((x) => x.op.text.startsWith("June,"))!;
    expect(june.t0).toBeGreaterThanOrEqual(times[2].words[3] - 0.13);
  });
  it("moves what is worked out from a value when the value moves", () => {
    const sun = s.items.find((x) => x.op.kind === "sun")!;
    const at = (t: number) => shapeOf(sun.op, valuesAt(s, t), 0).sun!.at[1];
    expect(at(s.sets[0].t1)).toBeCloseTo(380 - 330 * Math.sin((23.44 * Math.PI) / 180));
    expect(at(s.sets[1].t1)).toBeGreaterThan(380);
    expect(sun.fixed).toBeNull();
    // Lima: about 35 degrees one way in June and 11 the other in December
    expect([valuesAt(s, s.sets[2].t1).up, valuesAt(s, s.sets[3].t1).up].map(Math.round)).toEqual([35, -11]);
  });
  it("goes to each slide as the teacher does, to two at once when asked, and ends on them all", () => {
    expect(s.looks.map((k) => k.slides.join())).toEqual(["1", "2", "1,2", "2", "3", "4", "1,2,3,4"]);
  });
  it("lays the slides out in rows", () => expect([slideAt(1, 4), slideAt(4, 4), slideAt(4, 5)]).toEqual([[0, 0], [1000, 800], [0, 800]]));
});

describe("a lecture in the professor's own words", () => {
  const SAID =
    "It climbs to 23.44° N at the June solstice and sinks to 23.44° S at the December solstice.";
  const say = (text: string, from = SAID) => {
    const l = lecture();
    l.version = 2;
    l.lines = l.lines.map((x) => ({ ...x, from: [x.text] }));
    l.lines[2] = { ...l.lines[2], text, from: from ? [from] : [], draw: [] };
    const r = review(l, LESSON);
    return { faults: r.faults.filter((f) => /^Line 3\b/.test(f)).join("\n"), kept: r.kept.lines.some((x) => x.text === text) };
  };
  it("may put a sentence any way it likes", () => expect(say("Think of a lamp on a string. In June it swings up to 23.44° N, and by December it's down at 23.44° S.")).toEqual({ faults: "", kept: true }));
  it.each([
    ["a number of its own", "In June it reaches 24° N.", /says 24/, false],
    ["a number from another part of the lesson", "In Lima, at 12° S, it leans.", /says 12/, false],
    ["a person of its own", "It climbs, as Kepler saw, all through spring.", /names Kepler/, false],
    ["a quotation of its own", "They used to say “the sun is a wheel of fire” about it.", /quotes "the sun is a wheel/, false],
    ["a rounded number in words", "It climbs to about twenty-three degrees in June.", /number 23 in words/, true],
  ])("may not bring in %s", (_what, text, why, kept) => {
    const r = say(text);
    expect(r.faults).toMatch(why);
    expect(r.kept).toBe(kept);
  });
  it("may greet, but not hang a line on a sentence the lesson does not have", () => {
    expect(say("Come in, sit down.", "")).toEqual({ faults: "", kept: true });
    expect(say("It climbs in June.", "The moon is made of cheese.").faults).toMatch(/not from this lesson/);
  });
});
