import Link from "next/link";
import { Room } from "@/components/Room";
import { ReportList } from "@/components/ReportList";
import { listReports } from "@/lib/server/reports";

export const dynamic = "force-dynamic";

/** The problems reported, for whoever looks after Bethel. Reached from Settings. */
export default function ReportsPage() {
  const reports = listReports();
  const open = reports.filter((r) => !r.done).length;
  return (
    <Room
      name="Reports"
      doodles="settings"
      top={
        <>
          <div className="title-l">Reported problems</div>
          <div className="lbl">{open ? `${open} to look at.` : "Nothing to look at."} Kept on this server only.</div>
          <Link href="/settings#reports" className="btn small alt" style={{ alignSelf: "flex-start", marginTop: 10 }}>‹ Settings</Link>
        </>
      }
    >
      <ReportList reports={reports} />
    </Room>
  );
}
