"use client";
import { NeedsAgent } from "./Agent";
import { useEffect, useRef, useState } from "react";
import type { JobState } from "@/lib/server/jobs";
import { useRouter } from "next/navigation";
import { streamPost } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import { Mascot } from "./Mascot";
import { tr } from "@/lib/i18n";


/**
 * Unlocking runs on the server once started. Leaving the page only stops watching it; coming back
 * (with `job` from the page) picks the progress up where it is, or shows how it ended.
 */
export function UnlockModule({ slug, module, numeral, hasKey, auto = false, job = null }: { slug: string; module: number; numeral: string; hasKey: boolean; auto?: boolean; job?: JobState | null }) {
  const router = useRouter();
  const running = job?.status === "running";
  const [busy, setBusy] = useState(running);
  const [chars, setChars] = useState(job?.chars || 0);
  const stageStart = useRef(job?.stageChars || 0);
  const latest = useRef(job?.chars || 0);
  const [stage, setStage] = useState<{ label: string; step: number; steps: number }>(job?.stage || { label: tr("Reading the syllabus"), step: 0, steps: 1 });
  const [model, setModel] = useState(job?.model || "");
  const [err, setErr] = useState<string | null>(job && !running ? job.error || null : null);
  const [done, setDone] = useState<{ title: string }[] | null>(null);
  const watching = useRef<AbortController | null>(null);

  async function follow(start: boolean) {
    watching.current?.abort();
    const ctl = (watching.current = new AbortController());
    setBusy(true);
    setErr(null);
    try {
      const url = `/api/courses/${slug}/unlock`;
      const r = await streamPost(
        start ? url : `${url}?module=${module}`,
        start ? { module } : null,
        (e) => {
          if (e.type === "snapshot") {
            stageStart.current = Number(e.stageChars) || 0;
            setChars((latest.current = Number(e.chars) || 0));
            if (e.model) setModel(String(e.model));
            if (e.stage) setStage(e.stage as typeof stage);
          }
          if (e.type === "progress") setChars((latest.current = Number(e.chars) || 0));
          if ((e.type === "stage" || e.type === "model") && e.model) setModel(String(e.model));
          if (e.type === "stage") stageStart.current = latest.current;
          if (e.type === "stage") setStage({ label: String(e.label), step: Number(e.step) || 0, steps: Number(e.steps) || 1 });
        },
        { method: start ? "POST" : "GET", signal: ctl.signal },
      );
      setDone((r.lessons as { title: string }[]) || []);
      setBusy(false);
      play("fanfare");
      setTimeout(() => router.refresh(), 1600);
    } catch (e) {
      if (ctl.signal.aborted) return; // left the page: the work carries on without us
      setErr((e as Error).message);
      setBusy(false);
      play("notyet");
    }
  }

  function go() {
    play("whoosh");
    void follow(true);
  }

  // already under way (started earlier, maybe on another device): pick it up
  useEffect(() => {
    if (running) void follow(false);
    return () => watching.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);

  if (!hasKey && !running) return <NeedsAgent />;

  if (done)
    return (
      <div className="stack">
        <div className="note warm"><b>{tr("Module {numeral} is open.", { numeral })}</b>{" "}{tr("Lesson 1 is ready.")}</div>
        {done.map((l, i) => (
          <div key={i} className="mod-card" style={{ animationDelay: `${i * 0.08}s` }}>
            <b>{i + 1}</b>
            <span>{l.title}</span>
          </div>
        ))}
      </div>
    );

  // each lesson and exercise is one step; within a step, creep forward as text arrives
  const within = Math.min(0.9, (chars - stageStart.current) / (stage.step ? 9000 : 400));
  const pct = Math.min(97, Math.round(((stage.step + within) / Math.max(1, stage.steps)) * 100));
  return (
    <div className="stack">
      {busy ? (
        <div className="panel pad row" aria-live="polite">
          <Mascot kind="worm" size={64} busy />
          <div className="grow">
            <div className="lbl" style={{ fontWeight: 800 }}>{model ? tr("Claude: {model} is {doing}", { model, doing: stage.label[0].toLowerCase() + stage.label.slice(1) }) : stage.label}…</div>
            <div className="bar" style={{ marginTop: 6 }}><div className="fill" style={{ width: `${Math.max(4, pct)}%` }} /></div>
          </div>
        </div>
      ) : (
        <button className={`btn ${auto && !err ? "ding-go" : ""}`} onClick={go}>{err ? tr("Try again") : tr("Unlock Module {numeral}", { numeral })}</button>
      )}
      {err && <div className="note err"><b>{tr("Module {numeral} wasn't finished.", { numeral })}</b> {err}</div>}
    </div>
  );
}
