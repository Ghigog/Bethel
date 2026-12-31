"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import { msg, tr, trn } from "@/lib/i18n";

const DAYS = [1, 2, 3, 4, 5, 6, 0];
const LETTER = [msg("Sun"), msg("Mon"), msg("Tue"), msg("Wed"), msg("Thu"), msg("Fri"), msg("Sat")];
const HOURS = [2, 3, 4, 6, 8, 10];

/** Study days and weekly hours. Saving redraws the plan from today. */
export function Rhythm({ studyDays, weeklyHours, onSaved, compact = false }: { studyDays: number[]; weeklyHours: number; onSaved?: () => void; compact?: boolean }) {
  const router = useRouter();
  const [days, setDays] = useState<number[]>(studyDays);
  const [hours, setHours] = useState(weeklyHours);
  const [saved, setSaved] = useState(false);

  async function save(d = days, h = hours) {
    if (!d.length) return;
    await api("/api/settings", "POST", { studyDays: d, weeklyHours: h });
    setSaved(true);
    setTimeout(() => setSaved(false), 1500);
    onSaved?.();
    router.refresh();
  }

  return (
    <div className="stack">
      <div className="field">
        <span className="lbl">{tr("Study days")}</span>
        <div className="chips">
          {DAYS.map((d) => (
            <button
              key={d}
              className={`chip ${days.includes(d) ? "on" : ""}`}
              aria-pressed={days.includes(d)}
              onClick={() => {
                const next = days.includes(d) ? days.filter((x) => x !== d) : [...days, d].sort();
                if (!next.length) return;
                setDays(next);
                play("tap");
                save(next, hours);
              }}
            >
              {tr(LETTER[d])}
            </button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lbl">{compact ? tr("Hours a week") : tr("Hours a week: about {minutes} minutes each study day", { minutes: Math.round((hours / days.length) * 60) })}</span>
        <div className="seg">
          {HOURS.map((h) => (
            <button
              key={h}
              className={hours === h ? "on" : ""}
              onClick={() => {
                setHours(h);
                play("tap");
                save(days, h);
              }}
            >
              {h} h
            </button>
          ))}
        </div>
      </div>
      {saved && <div className="lbl" style={{ color: "var(--green)" }}>{tr("Saved. The plan is redrawn from today.")}</div>}
    </div>
  );
}

export function RedrawButton() {
  const [msg, setMsg] = useState<string | null>(null);
  return (
    <div className="stack" style={{ gap: 6 }}>
      <button
        className="btn alt"
        onClick={async () => {
          const r = await api<{ updated: number }>("/api/plan/redraw");
          play("stamp");
          setMsg(r.updated ? trn(r.updated, "Wrote new deadlines into {n} lesson.", "Wrote new deadlines into {n} lessons.") : tr("Every lesson already has its date."));
        }}
      >{tr("Write dates into my lessons")}</button>
      {msg && <span className="lbl">{msg}</span>}
    </div>
  );
}
