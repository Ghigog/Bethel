import Link from "next/link";
import { Room } from "@/components/Room";
import { ReportList } from "@/components/ReportList";
import { listReports } from "@/lib/server/reports";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/** The problems reported, for whoever looks after Bethel. Reached from Settings. */
export default function ReportsPage() {
  const reports = listReports();
  const open = reports.filter((r) => !r.done).length;
  return (
    <Room
      name={tr("Reports")}
      doodles="settings"
      top={
        <>
          <div className="title-l">{tr("Reported problems")}</div>
          <div className="lbl">{open ? tr("{open} to look at.", { open }) : tr("Nothing to look at.")} {tr("Kept on this server only.")}</div>
          <Link href="/settings#reports" className="btn small alt" style={{ alignSelf: "flex-start", marginTop: 10 }}>{tr("‹ Settings")}</Link>
        </>
      }
    >
      <ReportList reports={reports} />
    </Room>
  );
}
