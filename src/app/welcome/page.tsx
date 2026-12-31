import { Welcome } from "@/components/Welcome";
import { getSettings } from "@/lib/server/settings";
import { connectProps } from "@/lib/server/connect";
import { listCourses } from "@/lib/server/vault";

export const dynamic = "force-dynamic";

export default function WelcomePage() {
  const s = getSettings();
  const connect = connectProps(true);
  return <Welcome name={s.name} place={s.place} language={s.language} studyDays={s.studyDays} weeklyHours={s.weeklyHours} connect={connect} courses={listCourses().map((c) => c.name)} />;
}
