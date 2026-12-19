"use client";
import { useEffect, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";
import { BookIcon } from "./BookIcon";

/* Pausing a course: it is kept whole, leaves the plan, and can be reopened at any time.
   Nothing is deleted. (Stored as `laidDown` in settings, the name it had before.) */

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Pause or reopen a course, with the book closing or opening while the change is saved. */
function usePause(slug: string, paused: boolean, duration: number) {
  const router = useRouter();
  const [closed, setClosed] = useState(paused);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");
  useEffect(() => {
    if (!busy) setClosed(paused);
  }, [paused, busy]);

  async function toggle() {
    if (busy || refreshing) return;
    const next = !closed;
    setError("");
    setBusy(true);
    setClosed(next);
    play("tap");
    try {
      // let the book finish its swing before the page changes under it
      await Promise.all([api(`/api/courses/${slug}/standing`, "POST", { laid: next }), wait(duration)]);
      startRefresh(() => router.refresh());
    } catch (e) {
      setClosed(!next);
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return { closed, moving: busy || refreshing, toggle, error };
}

function label(name: string, paused: boolean, crowded: boolean) {
  if (!paused) return `Pause ${name}: it is kept whole and leaves the plan until you reopen it.`;
  return `Reopen ${name}.${crowded ? " You already have two courses open, so your hours will spread thinner." : ""}`;
}

/** The course page header. Hovering the cover, the title or the line under it shows the book,
    open or closed as the course stands; clicking anywhere on them pauses or reopens it. */
export function CourseHead({ slug, name, paused, crowded, color, cover, children }: { slug: string; name: string; paused: boolean; crowded: boolean; color: string; cover: ReactNode; children: ReactNode }) {
  const { closed, moving, toggle, error } = usePause(slug, paused, 900);
  const tip = error || label(name, closed, crowded);
  return (
    <div className={`row course-head ${moving ? "moving" : ""}`} onClick={toggle} title={tip}>
      <span className="cover-slot">
        {cover}
        {/* the click reaches the header's handler, so mouse and keyboard take the same path */}
        <button type="button" className="book-face" aria-label={tip} style={{ background: color }}>
          <BookIcon closed={closed} width={56} duration={900} fill={color} muted="rgba(255,255,255,0.6)" weight={1.25} />
        </button>
      </span>
      {children}
    </div>
  );
}

/** The book over a course's emblem on the shelf. It sits beside the shelf link, not inside it,
    so a click on the emblem pauses or reopens and a click anywhere else on the spine opens the course. */
export function ShelfPause({ slug, name, paused, crowded, color }: { slug: string; name: string; paused: boolean; crowded: boolean; color: string }) {
  const { closed, moving, toggle, error } = usePause(slug, paused, 600);
  const tip = error || label(name, closed, crowded);
  return (
    <button type="button" className={`book-toggle ${moving ? "on" : ""}`} onClick={toggle} aria-label={tip} title={tip} style={{ background: color }}>
      <BookIcon closed={closed} width={30} duration={600} fill={color} muted="rgba(255,255,255,0.6)" weight={1.8} />
    </button>
  );
}
