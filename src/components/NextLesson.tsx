"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { JobState } from "@/lib/server/jobs";
import { streamPost } from "@/lib/client/api";
import { tr } from "@/lib/i18n";

/**
 * A lesson of the module's outline that isn't written yet, greyed out in the module's menu. The one that is `due` shows
 * its writing as it happens and turns into the lesson when it's done. Writing that the server's restart cut off picks
 * itself up again (`resume`); writing that failed says why and offers another try.
 */
export function NextLesson({ slug, module, number, title, hours, challenge, due, job, resume }: { slug: string; module: number; number: number; title: string; hours: number; challenge: boolean; due: boolean; job: JobState | null; resume: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(job?.status === "running");
  const [stage, setStage] = useState(job?.stage || { label: "", step: 0, steps: 2 });
  const [model, setModel] = useState(job?.model || "");
  const [chars, setChars] = useState((job?.chars || 0) - (job?.stageChars || 0)); // written in this stage
  const [err, setErr] = useState<string | null>(job?.status === "error" ? job.error || tr("It stopped part way.") : null);
  const watching = useRef<AbortController | null>(null);

  async function follow(start: boolean) {
    watching.current?.abort();
    const ctl = (watching.current = new AbortController());
    setBusy(true);
    setErr(null);
    let total = 0;
    let before = 0;
    const url = `/api/courses/${slug}/ahead`;
    try {
      await streamPost(
        start ? url : `${url}?module=${module}`,
        start ? { module } : null,
        (e) => {
          if (e.type === "snapshot") before = Number(e.stageChars) || 0;
          if (e.type === "snapshot" || e.type === "progress") total = Number(e.chars) || 0;
          if (e.type === "stage") before = total;
          if (e.type === "stage") setStage({ label: String(e.label), step: Number(e.step) || 0, steps: Number(e.steps) || 1 });
          if (e.type === "snapshot" && e.stage) setStage(e.stage as typeof stage);
          if (e.model) setModel(String(e.model));
          setChars(Math.max(0, total - before));
          if (e.type === "written") router.refresh();
        },
        { method: start ? "POST" : "GET", signal: ctl.signal },
      );
      router.refresh();
    } catch (e) {
      if (ctl.signal.aborted) return; // left the page: the work carries on without us
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  const status = job?.status;
  useEffect(() => {
    if (status === "running") void follow(false);
    else if (status === "interrupted" && resume) void follow(true);
    return () => watching.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status]);

  const doing = stage.label.split(":")[0];
  const pct = Math.min(97, Math.round(((stage.step + Math.min(0.9, chars / 15000)) / Math.max(1, stage.steps)) * 100));
  return (
    <div className="lrow unwritten">
      <span className="stn" style={{ width: 22, height: 22, fontSize: 11 }}>{number}</span>
      <span className="grow" style={{ minWidth: 0 }}>
        <b style={{ fontSize: 15 }}>{title}</b>
        {challenge && <span className="lbl" style={{ display: "block" }}>{tr("Grand Challenge")}</span>}
        {busy && doing ? (
          <span aria-live="polite">
            <span className="lbl" style={{ display: "block" }}>{model ? tr("Claude: {model} is {doing}", { model, doing: doing[0].toLowerCase() + doing.slice(1) }) : doing}…</span>
            <span className="bar" style={{ marginTop: 6 }}><span className="fill" style={{ width: `${Math.max(4, pct)}%` }} /></span>
          </span>
        ) : (
          <span className="lbl" style={{ display: "block" }}>{hours} h</span>
        )}
        {due && err && <span className="note err" style={{ display: "block", marginTop: 6 }}><b>{tr("Lesson {number} wasn't finished.", { number })}</b> {err}</span>}
      </span>
      {busy ? <span className="pill blue">{tr("Being written")}</span> : due ? <button type="button" className="btn small" onClick={() => void follow(true)}>{err ? tr("Try again") : tr("Write it now")}</button> : <span className="pill">{tr("Not yet written")}</span>}
    </div>
  );
}
