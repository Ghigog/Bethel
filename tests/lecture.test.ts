import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { parseExpr } from "@/lib/lecture/expr";
import { cueOf, type Lecture, normaliseLecture, parseOp, plainLesson } from "@/lib/lecture/lecture";
import { laserAt, shapeOf, slideAt, timeline, valuesAt } from "@/lib/lecture/draw";
import { review } from "@/lib/lecture/review";
import { lectureSections } from "@/lib/server/lecture";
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
    expect(() => timeline(kept, [])).not.toThrow();
  });
  it("takes anything at all without falling over", () => {
    for (const raw of [null, "x", {}, { slides: [1], lines: [null, { text: 3 }] }, { slides: ["a"], lines: [{ text: "x", slide: "9", draw: [{}] }] }]) expect(() => review(normaliseLecture(raw), LESSON)).not.toThrow();
  });
});

describe("a lecture over time", () => {
  const l = lecture();
  const { times, scene: s } = timeline(l, []);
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

describe("moving between slides", () => {
  const run = (change: (l: Lecture) => void) => {
    const l = lecture();
    change(l);
    return { l, ...timeline(l, []) };
  };
  const seen = (s: ReturnType<typeof run>["scene"], t: number) => s.looks.filter((k) => k.t <= t + 1e-6).at(-1)!.slides.join();
  it("rests once a section has been said and drawn, before the next one begins", () => {
    const { l, times, scene } = run((l) => void l.lines[2].draw.push({ on: "", do: "line 700,600 800,600 over=6" }));
    const next = l.lines.findIndex((x) => x.slide === 2);
    const over = Math.max(times[next - 1].end, ...scene.items.filter((it) => it.line < next).map((it) => it.t1));
    const move = scene.looks.find((k) => k.slides.join() === "2")!.t;
    expect(over).toBeGreaterThan(times[next - 1].end);
    expect(move - over).toBeCloseTo(2.5);
    expect(times[next].start).toBeGreaterThan(move);
    expect(scene.looks.at(-1)!.t - Math.max(times.at(-1)!.end, ...scene.items.map((it) => it.t1))).toBeCloseTo(2.5);
  });
  it("comes back from a glance before anything is drawn on the slide being worked on", () => {
    const { scene } = run((l) => (l.lines[3].draw = [{ on: "Your", do: "look 1" }, { on: "", do: "line 500,600 700,600" }]));
    const line = scene.items.find((it) => it.line === 3 && it.op.points.length === 2 && it.op.ink === "ink")!;
    expect(scene.looks.some((k) => k.slides.join() === "1" && k.t > 1)).toBe(true);
    expect(seen(scene, line.t0)).toBe(String(line.slide));
  });
  it("comes back from a glance though the line goes on", () => {
    const { times, scene } = run((l) => {
      l.lines[3].text = `Look back. ${l.lines[3].text} ${l.lines[3].text} ${l.lines[3].text}`;
      l.lines[3].draw = [{ on: "Look", do: "look all" }];
    });
    const at = scene.looks.find((k) => k.slides.length === 4)!.t;
    expect(seen(scene, at + 5.9)).toBe("1,2,3,4");
    expect(seen(scene, at + 6.1)).toBe("2");
    expect(at + 6.1).toBeLessThan(times[3].end);
  });
  it("gives a glance at the very end of a line time to be seen", () => {
    const { times, scene } = run((l) => (l.lines[3].draw = [{ on: "latitude", do: "look 1" }]));
    const i = scene.looks.findIndex((k) => k.slides.join() === "1" && k.t > 1);
    expect(scene.looks[i + 1].slides).toEqual([2]);
    expect(scene.looks[i + 1].t - scene.looks[i].t).toBeGreaterThanOrEqual(2.19);
    expect(times[4].start).toBeGreaterThan(scene.looks[i + 1].t);
  });
});

describe("the laser pointer", () => {
  const lit = (...draw: string[]) => {
    const l = lecture();
    l.lines[3].draw = draw.map((d, i) => ({ on: i ? "" : "Your", do: d }));
    return { l, scene: timeline(l, []).scene };
  };
  it("runs along its way, and leaves nothing behind", () => {
    const { scene } = lit("point 200,300 600,300 over=2");
    const [z] = scene.lasers;
    const x = (k: number) => laserAt(scene, 4, z.t0 + k * (z.t1 - z.t0))!.at[0] - slideAt(2, 4)[0];
    expect([x(0.01), x(0.5), x(0.99)].map((n) => Math.round(n / 10))).toEqual([20, 40, 60]);
    expect(laserAt(scene, 4, z.t1 + 0.1)).toBeNull();
    expect(scene.items.some((it) => it.line === 3 && it.op.points.length === 2 && it.op.ink === "ink")).toBe(false);
  });
  it("points at the slide being glanced at, which stays in view until it is done", () => {
    const { scene } = lit("look 1", "point 300,380 60 over=7");
    const [z] = scene.lasers;
    expect(z.slide).toBe(1);
    expect(scene.looks.find((k) => k.t > z.t0)!.t).toBeGreaterThanOrEqual(z.t1);
  });
  it.each([["point", /1 to 12 points/], ["point 1,2 3,4 50", /not both/], ["point 1,2 slide=x", /number of a slide/]])("refuses %s", (text, why) => expect(() => parseOp(text)).toThrow(why));
  it("is read over like a drawing", () => {
    const { l } = lit("point 890,380 60");
    expect(review(l, LESSON).faults.join("\n")).toMatch(/laser pointer runs off the slide/);
    expect(review(lit("point 300,nowhere").l, LESSON).faults.join("\n")).toMatch(/nowhere is not among the values/);
    expect(review(lit("point 300,300 slide=9").l, LESSON).faults.join("\n")).toMatch(/no such slide/);
  });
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

describe("a long lecture told as one story", () => {
  it("passes the reading over whole, with every value and drawing it was given", () => {
    const raw = JSON.parse(at("same-step-twice.json"));
    const l = normaliseLecture(raw);
    const r = review(l, lectureSections(at("same-step-twice.md")));
    expect(r.faults).toEqual([]);
    expect(r.kept.values.length).toBe(raw.values.length);
    expect(l.values.length).toBeGreaterThan(40);
  });
});
