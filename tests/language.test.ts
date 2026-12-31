import { beforeEach, describe, expect, it } from "vitest";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { shapeOf, textWidth } from "@/lib/lecture/draw";
import { type Lecture, normaliseLecture, parseOp } from "@/lib/lecture/lecture";
import { review } from "@/lib/lecture/review";
import { spoken } from "@/lib/lecture/speech";
import { durationColumn } from "@/lib/board/spec";

/* The language the student learns in: it reaches every teaching prompt, and the voice can say it. */
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), "bb-language-"));

const post = async (body: unknown) => {
  const { POST } = await import("@/app/api/settings/route");
  return (await POST(new Request("http://x/api/settings", { method: "POST", body: JSON.stringify(body) }))).json();
};
const PHASES = ["architectus", "protocolus", "exercitium", "viva"] as const;

describe("the language setting", () => {
  beforeEach(() => post({ language: "en" }));

  it.each(PHASES)("%s writes in the language chosen, and is asked for nothing in English", async (phase) => {
    const { systemPrompt } = await import("@/lib/server/prompts");
    expect(systemPrompt(phase)).not.toContain("The language you write in");
    await post({ language: "es" });
    const s = systemPrompt(phase);
    expect(s).toContain("Write in Latin American Spanish");
    expect(s).toContain("What stays in English");
    expect(s).not.toContain("{language}");
    // adding to an English lesson
    expect(systemPrompt(phase, "en")).not.toContain("The language you write in");
  });
  it("reaches the professor, and a lecture follows its lesson", async () => {
    const { lecturePrompt, professorPrompt } = await import("@/lib/server/prompts");
    await post({ language: "es" });
    expect(professorPrompt()).toContain("Write in Latin American Spanish");
    expect(lecturePrompt()).not.toContain("Spanish");
    expect(lecturePrompt("es")).toContain("Drawing commands and their colours stay in English");
  });
  it("takes only a language Bethel has", async () => {
    await post({ language: "es" });
    expect((await post({ language: "toString" })).settings.language).toBe("es");
    expect((await post({ weeklyHours: 6 })).settings.language).toBe("es");
  });
});

describe("Spanish said aloud", () => {
  const aloud = (t: string) => spoken(t, [], "es").words.filter(Boolean).join(" ");
  it.each([
    ["Sube a 23.44° N en el solsticio de junio.", "Sube a veintitrés punto cuarenta y cuatro grados norte en el solsticio de junio"],
    ["A −2.2° el día dura 12 h 15 min.", "A menos dos punto dos grados el día dura doce horas quince minutos"],
    ["¿Unos 1,200 m de muro en 1789?", "Unos mil doscientos metros de muro en mil setecientos ochenta y nueve"],
    ["Mide 1 m y tarda 1 h, o 21 minutos.", "Mide un metro y tarda una hora o veintiún minutos"],
    ["De 5–10 cm (o 20%) cuestan $40.", "De cinco a diez centímetros o veinte por ciento cuestan cuarenta dólares"],
    ["Son 23,5 grados y 0.05 más.", "Son veintitrés punto cinco grados y cero punto cero cinco más"],
  ])("%s", (text, want) => expect(aloud(text)).toBe(want));
});

describe("a lecture in Spanish", () => {
  const lesson = "En Egipto la sombra dura treinta y una horas. El palo mide 12 cm.";
  const faults = (text: string, from: string[]) =>
    review(normaliseLecture({ version: 2, language: "es", slides: ["La sombra"], values: [], say: [], lines: [{ text, from, slide: 1, draw: [] }] }) as Lecture, [{ title: "A", text: lesson }]).faults.filter((f) => f.startsWith("Line 1"));
  it("may say a number in figures that its lesson gives in words, and no other", () => {
    expect(faults("Son 31 horas en Egipto.", ["En Egipto la sombra dura treinta y una horas."])).toEqual([]);
    expect(faults("Son treinta horas.", ["En Egipto la sombra dura treinta y una horas."]).join()).toMatch(/the number 30/);
    expect(faults("Lo vio Eratóstenes en Siena.", ["El palo mide 12 cm."]).join()).toMatch(/Eratóstenes/);
  });
  it("has its accents written by the pen", () => {
    const op = parseOp('write 100,200 "Ángulo, año, ¿qué?" 32') as Parameters<typeof shapeOf>[0];
    expect(shapeOf(op, {}, 0).odd.map((o) => o.c)).toEqual(["¿"]);
    expect(textWidth("año", 32)).toBe(textWidth("ano", 32));
  });
});

it("a stopwatch finds its column in Spanish", () => {
  expect(durationColumn(["Muestra", "Hora de inicio", "Tiempo hasta separarse"])).toBe(2);
  expect(durationColumn(["Hora", "Sombra"])).toBe(-1);
});
