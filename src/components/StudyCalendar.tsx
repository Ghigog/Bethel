"use client";
import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import { studySpan as span } from "@/lib/dates";
import { tr } from "@/lib/i18n";

export type CalDay = { date: string; letter: string; wd: number; mark: "ink" | "gold" | null; today: boolean };

const DAY = 24 * 60;
const STEP = 5;
/** a study day's session: at least 15 minutes, at most 8 hours */
const MIN = 15;
const MAX = 8 * 60;

/** The desk calendar on the Study screen: today's date, this week's study days (tap one to make it a study or rest day),
    and when the day's session sits, dragged along a day-and-night bar. */
export function StudyCalendar({
  day,
  weekday,
  month,
  year,
  week,
  studyDays,
  weeklyHours,
  studyStart,
}: {
  day: number;
  weekday: string;
  month: string;
  year: number;
  week: CalDay[];
  studyDays: number[];
  weeklyHours: number;
  studyStart: number;
}) {
  const router = useRouter();
  const [days, setDays] = useState(studyDays);
  const [start, setStart] = useState(studyStart);
  const [weekly, setWeekly] = useState(weeklyHours);
  const dur = Math.min(MAX, Math.max(MIN, Math.round(((weekly / Math.max(1, days.length)) * 60) / 5) * 5));

  async function saveDays(next: number[]) {
    setDays(next);
    play("tap");
    await api("/api/settings", "POST", { studyDays: next });
    router.refresh();
  }

  return (
    <div className="cal" aria-label={tr("Calendar")}>
      <div className="cal-rings" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <div className="cal-sheet">
        <div className="cal-head">
          <b>{month}</b> <span>{year}</span>
        </div>
        <div className="cal-body">
          <div className="cal-day">
            <span className="spark s1" aria-hidden="true">✦</span>
            <span className="spark s2" aria-hidden="true">✧</span>
            <span className="spark s3" aria-hidden="true">✦</span>
            <div className="cal-num">{day}</div>
            <div className="cal-wd">{weekday}</div>
          </div>
          <div className="cal-week" role="group" aria-label={tr("Study days this week")}>
            {week.map((d) => {
              const study = days.includes(d.wd);
              const cls = d.mark === "gold" ? "gold" : d.mark === "ink" ? "ink" : study ? "" : "rest";
              return (
                <button
                  key={d.date}
                  type="button"
                  className="cal-d"
                  aria-pressed={study}
                  aria-label={`${d.date}: ${study ? tr("study day") : tr("rest day")}${d.today ? tr(", today") : ""}`}
                  title={study ? tr("Study day. Tap to rest.") : tr("Rest day. Tap to study.")}
                  onClick={() => {
                    const next = study ? days.filter((x) => x !== d.wd) : [...days, d.wd].sort();
                    if (next.length) saveDays(next);
                  }}
                >
                  <span className="cal-l">{d.letter}</span>
                  <span className={`dot ${cls} ${d.today ? "today" : ""}`}>{d.mark === "gold" ? "★" : d.mark === "ink" ? "✓" : study ? "" : tr("rest")}</span>
                </button>
              );
            })}
          </div>
          <DayBar
            start={start}
            dur={dur}
            onChange={(m, d) => {
              setStart(m);
              if (d !== dur) setWeekly((d * days.length) / 60);
            }}
            onDone={(m, d) => {
              const patch: Record<string, number> = { studyStart: m };
              if (d !== Math.round((weeklyHours / Math.max(1, days.length)) * 60)) patch.weeklyHours = (d * days.length) / 60;
              api("/api/settings", "POST", patch).then(() => patch.weeklyHours && router.refresh()).catch(() => {});
            }}
          />
        </div>
      </div>
    </div>
  );
}

type Grab = "move" | "start" | "end";

/** The day as a bar from midnight to midnight, with your study window on it.
    Drag the window to move it, or drag either edge to make it longer or shorter. */
function DayBar({ start, dur, onChange, onDone }: { start: number; dur: number; onChange: (m: number, d: number) => void; onDone: (m: number, d: number) => void }) {
  const track = useRef<HTMLDivElement>(null);
  const grab = useRef<{ mode: Grab; from: number; start: number; dur: number } | null>(null);
  const last = useRef({ m: start, d: dur });
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const snap = (m: number) => Math.round(m / STEP) * STEP;
  const mins = (clientX: number) => {
    const r = track.current!.getBoundingClientRect();
    return (Math.min(1, Math.max(0, (clientX - r.left) / r.width))) * DAY;
  };
  const set = (m: number, d: number) => {
    last.current = { m, d };
    onChange(m, d);
  };

  function drag(clientX: number) {
    const g = grab.current;
    if (!g) return;
    const x = mins(clientX);
    if (g.mode === "move") {
      set(Math.min(DAY - g.dur, Math.max(0, snap(g.start + x - g.from))), g.dur);
    } else if (g.mode === "start") {
      const end = g.start + g.dur;
      const m = Math.min(end - MIN, Math.max(end - MAX, Math.max(0, snap(g.start + x - g.from))));
      set(m, end - m);
    } else {
      const end = Math.min(DAY, Math.min(g.start + MAX, Math.max(g.start + MIN, snap(g.start + g.dur + x - g.from))));
      set(g.start, end - g.start);
    }
  }

  function begin(e: React.PointerEvent, mode: Grab) {
    e.stopPropagation();
    track.current!.setPointerCapture(e.pointerId);
    let s0 = start;
    if (mode === "move" && !(e.target as HTMLElement).closest(".daybar-win")) {
      // a tap on the bar outside the window moves the window there
      s0 = Math.min(DAY - dur, Math.max(0, snap(mins(e.clientX) - dur / 2)));
      set(s0, dur);
    }
    grab.current = { mode, from: mins(e.clientX), start: s0, dur };
    play("tap");
  }

  function end() {
    if (!grab.current) return;
    grab.current = null;
    onDone(last.current.m, last.current.d);
  }

  function key(e: React.KeyboardEvent, mode: Grab) {
    const k = e.key === "ArrowRight" || e.key === "ArrowUp" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowDown" ? -1 : 0;
    if (!k) return;
    e.preventDefault();
    const step = 15 * k;
    let m = start;
    let d = dur;
    if (mode === "move") m = Math.min(DAY - dur, Math.max(0, start + step));
    else if (mode === "start") { m = Math.min(start + dur - MIN, Math.max(start + dur - MAX, Math.max(0, start + step))); d = start + dur - m; }
    else d = Math.min(MAX, Math.max(MIN, Math.min(DAY - start, dur + step)));
    set(m, d);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onDone(m, d), 500);
  }

  const left = (start / DAY) * 100;
  const width = (dur / DAY) * 100;

  return (
    <div className="daybar">
      <div className="daybar-tip" style={{ "--mid": `${left + width / 2}%` } as React.CSSProperties} aria-hidden="true">
        {span(start, dur)}
      </div>
      <div
        ref={track}
        className="daybar-track"
        onPointerDown={(e) => begin(e, "move")}
        onPointerMove={(e) => drag(e.clientX)}
        onPointerUp={end}
        onPointerCancel={end}
      >
        <span className="moon l" aria-hidden="true">☾</span>
        <span className="sun" aria-hidden="true">☀</span>
        <span className="moon r" aria-hidden="true">☾</span>
        <div className="daybar-win" style={{ "--mid": `${left + width / 2}%`, "--w": `${width}%` } as React.CSSProperties}>
          <button
            type="button"
            className="daybar-edge l"
            onPointerDown={(e) => begin(e, "start")}
            onKeyDown={(e) => key(e, "start")}
            role="slider"
            aria-label={tr("When your study starts")}
            aria-valuemin={0}
            aria-valuemax={DAY}
            aria-valuenow={start}
            aria-valuetext={span(start, dur)}
          />
          <button
            type="button"
            className="daybar-knob"
            onKeyDown={(e) => key(e, "move")}
            role="slider"
            aria-label={tr("Move your study time")}
            aria-valuemin={0}
            aria-valuemax={DAY - dur}
            aria-valuenow={start}
            aria-valuetext={span(start, dur)}
          />
          <button
            type="button"
            className="daybar-edge r"
            onPointerDown={(e) => begin(e, "end")}
            onKeyDown={(e) => key(e, "end")}
            role="slider"
            aria-label={tr("When your study ends")}
            aria-valuemin={0}
            aria-valuemax={DAY}
            aria-valuenow={start + dur}
            aria-valuetext={span(start, dur)}
          />
        </div>
      </div>
      <div className="daybar-ticks" aria-hidden="true">
        <span>{tr("12 am")}</span>
        <span>{tr("6 am")}</span>
        <span>{tr("12 pm")}</span>
        <span>{tr("6 pm")}</span>
        <span>{tr("12 am")}</span>
      </div>
    </div>
  );
}
