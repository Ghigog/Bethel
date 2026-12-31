import { cleanPlace, getSettings, saveSettings, Settings } from "@/lib/server/settings";
import { LANGUAGES } from "@/lib/language";
import { guard } from "@/lib/server/http";

export async function POST(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Partial<Settings>;
  const patch: Partial<Settings> = {};
  if (Array.isArray(b.studyDays)) patch.studyDays = [...new Set(b.studyDays.map(Number).filter((d) => d >= 0 && d <= 6))].sort();
  if (b.weeklyHours != null) patch.weeklyHours = Math.min(40, Math.max(0.5, Number(b.weeklyHours) || 4));
  if (b.studyStart != null && Number.isFinite(Number(b.studyStart))) patch.studyStart = Math.min(1435, Math.max(0, Math.round(Number(b.studyStart) / 5) * 5));
  if (b.provider === "cli" || b.provider === "api") patch.provider = b.provider;
  if (Array.isArray(b.activeCourses)) patch.activeCourses = b.activeCourses.map(String);
  if (Array.isArray(b.laidDown)) patch.laidDown = [...new Set(b.laidDown.map(String))];
  if (typeof b.name === "string" && b.name.trim()) patch.name = b.name.trim().slice(0, 40);
  if (typeof b.place === "string") patch.place = cleanPlace(b.place); // may be emptied
  if (typeof b.language === "string" && Object.hasOwn(LANGUAGES, b.language)) patch.language = b.language;
  if (typeof b.onboarded === "boolean") patch.onboarded = b.onboarded;
  if (patch.studyDays && !patch.studyDays.length) delete patch.studyDays;
  return guard(() => {
    saveSettings(patch);
    return { settings: getSettings() };
  });
}
