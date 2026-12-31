"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import type { Report } from "@/lib/report";
import { tr, trn, uiLocale } from "@/lib/i18n";

export function ReportList({ reports }: { reports: Report[] }) {
  if (!reports.length) return <div className="panel pad lbl">{tr("When someone presses the flag and reports a problem, it shows here.")}</div>;
  return (
    <>
      {reports.map((r) => <Item key={r.id} r={r} />)}
    </>
  );
}

function Item({ r }: { r: Report }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function mark() {
    setBusy(true);
    setErr(null);
    try {
      await api("/api/reports", "PATCH", { id: r.id, done: !r.done });
      play("tap");
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className={`panel pad stack report ${r.done ? "done" : ""}`}>
      <div className="row">
        <span className="lbl grow"><When at={r.at} /></span>
        <button className="btn small alt" disabled={busy} onClick={mark}>{r.done ? tr("Open again") : tr("Mark as dealt with")}</button>
      </div>
      <p className="report-text">{r.text}</p>
      <div className="lbl">
        {r.place && <b>{r.place}. </b>}
        {r.view && <>{r.view}. </>}
        {/* (only ever a page of Bethel's own) */}
        {/^\/(?!\/)/.test(r.page) ? <Link href={r.page}>{r.page}</Link> : r.page}
      </div>
      {r.slips.length > 0 && (
        <details open={!r.done}>
          <summary className="lbl">{trn(r.slips.length, "The error just before it", "The {n} errors just before it")}</summary>
          <ul className="report-slips">
            {r.slips.map((s, i) => (
              <li key={i}>
                {s.text}
                <span className="lbl"> <When at={s.at} short /> · {s.from}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
      {r.browser && <div className="lbl report-browser">{r.browser}</div>}
      {err && <div className="note err">{err}</div>}
    </article>
  );
}

/** A time in the reader's own time zone, which only their browser knows. */
function When({ at, short = false }: { at: string; short?: boolean }) {
  const [s, setS] = useState("");
  useEffect(() => {
    const d = new Date(at);
    if (!Number.isNaN(+d)) setS(d.toLocaleString(uiLocale(), short ? { hour: "2-digit", minute: "2-digit" } : { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }));
  }, [at, short]);
  return <time dateTime={at}>{s}</time>;
}
