"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { STOP_EVENT } from "@/lib/term";
import { tr } from "@/lib/i18n";

export type PathStop = {
  key: string;
  label: string;
  cls: string;
  title: string;
  /** the track leading into this stop is filled */
  trackDone?: boolean;
  head: ReactNode;
  body: ReactNode;
  /** shown under the bar's box while this stop is open, such as the module's books */
  foot?: ReactNode;
};

/**
 * The course's progress bar. Each circle opens that module's menu in a drawer under the bar;
 * the same circle again, or the close button, folds it away. While none is open, `idle` sits under the bar.
 */
export function ModulePath({ stops, initial = null, idle }: { stops: PathStop[]; initial?: string | null; /** shown under the bar while no menu is open */ idle?: ReactNode }) {
  const [open, setOpen] = useState<string | null>(initial);
  const root = useRef<HTMLDivElement>(null);
  // older links point at #module-3 or #capstone: open that one instead
  useEffect(() => {
    const m = /^#(?:module-(\d+)|(capstone))$/.exec(window.location.hash);
    if (!m) return;
    const key = m[1] ? `m${m[1]}` : "capstone";
    if (stops.some((s) => s.key === key)) {
      setOpen(key);
      root.current?.scrollIntoView({ block: "start" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // a pill tapped on the quarter's strip while its course is already on screen
  useEffect(() => {
    const on = (e: Event) => setOpen((e as CustomEvent<string | null>).detail);
    window.addEventListener(STOP_EVENT, on);
    return () => window.removeEventListener(STOP_EVENT, on);
  }, []);
  const shown = stops.find((s) => s.key === open) || null;
  // keep the last menu in the drawer while it folds shut, so it doesn't empty mid-animation
  const [last, setLast] = useState<PathStop | null>(shown);
  const drawer = shown || last;

  const pick = (s: PathStop) => {
    setLast(s);
    setOpen(open === s.key ? null : s.key);
  };

  return (
    <>
    <div ref={root} className="panel timeline">
      <div className="path big" aria-label={tr("Module progress")}>
        {stops.map((s, i) => (
          <span key={s.key} style={{ display: "contents" }}>
            {i > 0 && <span className={`trk ${s.trackDone ? "done" : ""}`} />}
            <button
              type="button"
              className={`stn ${s.cls} ${open === s.key ? "picked" : ""}`}
              title={s.title}
              aria-expanded={open === s.key}
              aria-controls="path-drawer"
              onClick={() => pick(s)}
            >
              {s.label}
            </button>
          </span>
        ))}
      </div>
      <div id="path-drawer" className={`path-drawer ${shown ? "open" : ""}`} aria-hidden={!shown}>
        <div className="path-drawer-in">
          {drawer && (
            <div key={drawer.key} className="path-menu">
              <div className="path-menu-head">
                {drawer.head}
                <button type="button" className="path-close" aria-label={tr("Close")} onClick={() => setOpen(null)}>
                  ×
                </button>
              </div>
              {drawer.body}
            </div>
          )}
        </div>
      </div>
    </div>
    {shown ? shown.foot : idle}
    </>
  );
}
