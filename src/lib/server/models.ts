/** Which Claude does which piece of work. The course is written top down, so the calls that everything below them
 *  is built on, and the ones that judge the student, go to Opus. The long writing in between, which uses most of the
 *  tokens and works from a brief or a finished lesson, goes to Sonnet at half the price. */

export type Tier = "opus" | "sonnet";

export const STEP_MODEL = {
  syllabus: "opus", // ARCHITECTUS: once per course
  lessonMap: "opus", // PROTOCOLUS pass 1: also writes the brief each lesson is written from
  lesson: "sonnet", // PROTOCOLUS pass 2
  grandChallenge: "opus", // PROTOCOLUS pass 2, the module's last lesson
  board: "sonnet", // PROTOCOLUS pass 3
  exercise: "sonnet", // EXERCITIUM
  lecture: "opus", // the teacher at the whiteboard: every diagram has to be worked out, and a wrong one teaches something false
  professor: "opus", // once per course: the character every lecture and examination is then spoken in
  viva: "opus", // VIVA VOCE, the Capstone Defence included: one model for the whole conversation
} as const satisfies Record<string, Tier>;

export type Step = keyof typeof STEP_MODEL;

const API_MODEL: Record<Tier, string> = { opus: "claude-opus-5-6", sonnet: "claude-sonnet-5-6" };

/** The model's full name, for the API. */
export function apiModel(step: Step): string {
  return API_MODEL[STEP_MODEL[step]];
}

/** For Claude Code, the family's name: it picks the newest one the installed version knows, so an older
 *  Claude Code still works. */
export function cliModel(step: Step): string {
  return STEP_MODEL[step];
}

/** Pass 2: the module's last lesson is its Grand Challenge. */
export function lessonStep(isLast: boolean): Step {
  return isLast ? "grandChallenge" : "lesson";
}

/** A model's id as the student reads it: "claude-opus-5-6" is "Opus 5.6". Null for anything that isn't a Claude model. */
export function modelTitle(id: string): string | null {
  const m = id.match(/claude-(opus|sonnet|haiku|fable)-(\d+)(?:-(\d{1,2})(?!\d))?/);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : null;
}

// Claude Code is asked for a family and picks the version itself, so the version is known only once it has answered.
// Kept on globalThis because Next bundles this file separately for pages and for routes.
const seen = ((globalThis as unknown as { __bethelModels?: Partial<Record<Tier, string>> }).__bethelModels ??= {});

/** Note the model Claude Code says it is using for a step, and give its name. */
export function sawCliModel(step: Step, id: string): string | null {
  const title = modelTitle(id);
  if (title?.toLowerCase().startsWith(STEP_MODEL[step])) seen[STEP_MODEL[step]] = title;
  return title;
}

/** The name of the model that does a step, with its version. Through Claude Code that is the version last used, or
 *  only the family ("Opus") before the first answer. */
export function modelName(step: Step, via: "cli" | "api"): string {
  const tier = STEP_MODEL[step];
  return (via === "cli" ? seen[tier] : modelTitle(API_MODEL[tier])) || tier[0].toUpperCase() + tier.slice(1);
}
