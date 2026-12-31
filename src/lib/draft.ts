import { toRoman } from "./server/roman";
import { tr } from "./i18n";

/** The fewest modules each depth comes out at (see DEPTHS in server/generate.ts): the places a draft starts with. */
export const DRAFT_MODULES: Record<string, number> = { sampler: 3, standard: 8, deep: 10 };

/** The part of a syllabus being written now. They come in this order. */
export type DraftPart = "plan" | "proctor" | "books" | "module" | "capstone" | "hours";

const MODULE = /^>\s*\[!\w+\][-+]?\s*Module\s+(?:[IVXLC]+|\d+)\s*[:.\-–]/gim;

/** How far a syllabus has got, read from the text written so far. `label` finishes "Opus is …". */
export function draftProgress(text: string, depth: string): { part: DraftPart; label: string; pct: number } {
  if (!text.trim()) return { part: "plan", label: tr("planning the course"), pct: 4 };
  if (/^#\s+Estimate/im.test(text)) return { part: "hours", label: tr("adding up the hours"), pct: 97 };
  if (/^#\s+The Final Capstone/im.test(text)) return { part: "capstone", label: tr("setting the Capstone"), pct: 92 };
  const n = [...text.matchAll(MODULE)].length;
  if (n) return { part: "module", label: tr("writing Module {toRoman}", { toRoman: toRoman(n) }), pct: Math.min(89, Math.round(14 + ((n - 0.5) / (DRAFT_MODULES[depth] || DRAFT_MODULES.standard)) * 76)) };
  if (/^##\s+Reading List/im.test(text)) return { part: "books", label: tr("choosing the reading list"), pct: 11 };
  return { part: "proctor", label: tr("writing the Proctor's Statement"), pct: 7 };
}
