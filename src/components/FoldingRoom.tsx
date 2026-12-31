"use client";
import { useState, type ReactNode } from "react";
import { play } from "@/lib/client/sound";
import { SIDE_COOKIE } from "@/lib/side";
import { Hinge } from "./Hinge";
import { tr } from "@/lib/i18n";

/** A room whose status screen, the side bar, folds away. On desktop the button is on the touch screen, beside the
    divider, and the bar closes completely. On a phone, where the bar comes first, the button is at the top of it and
    the quarter's strip stays when the rest closes. The choice is kept in a cookie on this device, so the server draws the page
    the right way round from the start. */
export function FoldingRoom({ name, folded: initial, top, children }: { name: string; folded: boolean; top: ReactNode; children: ReactNode }) {
  const [folded, setFolded] = useState(initial);
  const label = folded ? tr("Show the side bar") : tr("Hide the side bar");
  const toggle = (where: "only-desk" | "only-phone") => (
    <button
      type="button"
      className={`round-btn side-toggle ${where}`}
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
  );
  return (
    <section className={`room folding ${folded ? "folded" : ""}`} aria-label={name}>
      <div className="top" id="side-bar">
        {toggle("only-phone")}
        {top}
      </div>
      <Hinge />
      <div className="bot">
        {toggle("only-desk")}
        {children}
      </div>
    </section>
  );
}
