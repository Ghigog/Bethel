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
