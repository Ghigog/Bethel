"use client";
import { useState, type ReactNode } from "react";

export type PathStop = {
  key: string;
  label: string;
  cls: string;
  title: string;
  /** the track leading into this stop is filled */
  trackDone?: boolean;
  head: ReactNode;
  body: ReactNode;
};

/**
 * The course's progress bar. Each circle opens that module's menu in a drawer under the bar;
 * the same circle again, or the close button, folds it away.
 */
export function ModulePath({ stops }: { stops: PathStop[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const shown = stops.find((s) => s.key === open) || null;
  // keep the last menu in the drawer while it folds shut, so it doesn't empty mid-animation
  const [last, setLast] = useState<PathStop | null>(null);
  const drawer = shown || last;

  const pick = (s: PathStop) => {
    setLast(s);
    setOpen(open === s.key ? null : s.key);
  };

  return (
    <>
      <div className="path big" aria-label="Module progress">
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
                <button type="button" className="path-close" aria-label="Close" onClick={() => setOpen(null)}>
                  ×
                </button>
              </div>
              {drawer.body}
            </div>
          )}
        </div>
      </div>
    </>
  );
}
