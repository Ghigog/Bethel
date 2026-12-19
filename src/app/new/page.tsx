import { claudeReady } from "@/lib/server/claude";
import { Room } from "@/components/Room";
import { Mascot } from "@/components/Mascot";
import { Drafting } from "@/components/Drafting";
import { DEPTHS } from "@/lib/server/generate";
import { getSettings } from "@/lib/server/settings";

export const dynamic = "force-dynamic";

export default function NewCourse() {
  return (
    <Room
      name="The Drafting Table"
      doodles="draft"
      blueprint
      top={
        <div className="row">
          <Mascot kind="compass" size={110} />
          <div className="grow">
            <div className="title-l">Draft a course</div>
            <div className="lbl">Say what you want to learn, and name any books you want it built on. Compass draws up a Grand Syllabus: modules, a reading list, challenges and a capstone.</div>
          </div>
        </div>
      }
    >
      <Drafting depths={DEPTHS} weeklyHours={getSettings().weeklyHours} hasKey={claudeReady()} />
    </Room>
  );
}
