"use client";
import { useState, type ReactNode } from "react";
import { play } from "@/lib/client/sound";
import { SIDE_COOKIE } from "@/lib/side";

/** A room whose status screen folds away, with a button in its top right corner. Folded, it is a narrow strip
    holding the button; on a phone, where the screen sits on top, this week stays with it. The choice is kept in a
    cookie on this device, so the server draws the page the right way round from the start. */
export function FoldingRoom({ name, folded: initial, top, children }: { name: string; folded: boolean; top: ReactNode; children: ReactNode }) {
  const [folded, setFolded] = useState(initial);
  const label = folded ? "Show the side bar" : "Hide the side bar";
  return (
    <section className={`room folding ${folded ? "folded" : ""}`} aria-label={name}>
      <div className="top" id="side-bar">
        <button
          type="button"
          className="round-btn side-toggle"
          aria-expanded={!folded}
          aria-controls="side-bar"
          aria-label={label}
          title={label}
          onClick={() => {
            const next = !folded;
            setFolded(next);
            document.cookie = `${SIDE_COOKIE}=${next ? "folded" : "open"}; path=/; max-age=31536000; samesite=lax`;
            play("tap");
          }}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <rect x="3" y="4" width="18" height="16" rx="4" />
            <path d="M9.5 4v16" />
            <path d={folded ? "M14 9.5l2.5 2.5-2.5 2.5" : "M16.5 9.5L14 12l2.5 2.5"} />
          </svg>
        </button>
        {top}
      </div>
      {children}
    </section>
  );
}
