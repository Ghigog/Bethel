"use client";
import { useEffect, useRef } from "react";
import { type At, Meter } from "@/lib/times";

const REPORT_MS = 20_000;
const SIGNS = ["pointermove", "pointerdown", "keydown", "wheel", "scroll", "touchmove"] as const;

/** Count the active time spent on a lesson. `where` says which part of it the student is at; it is given what they last
 *  touched. A report that does not get through is let go: time with no connection is not counted. */
export function useMeter(lessonId: string, /** nothing had been done on the lesson when the page was opened */ whole: boolean, where: (touched: Element | null) => At) {
  const at = useRef(where);
  at.current = where;
  const fresh = useRef(whole);
  useEffect(() => {
    const meter = new Meter(performance.now());
    let touched: Element | null = null;
    let before: string | null = null;
    let sent = performance.now();
    const report = () => {
      sent = performance.now();
      const parts = Object.fromEntries(Object.entries(meter.take()).map(([id, ms]) => [id, +(ms / 1000).toFixed(1)]));
      if (!Object.keys(parts).length) return;
      void fetch(`/api/times/${lessonId}`, { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parts, whole: fresh.current }) }).catch(() => {});
    };
    const look = () => {
      const now = performance.now();
      const here = at.current(touched);
      // out of sight, only the lecture goes on: it can be listened to
      meter.tick(now, document.visibilityState === "visible" || here.live ? here : { id: null });
      // an answer just sent is reported before the verdict on it can come
      if (now - sent > REPORT_MS || (before && !here.id)) report();
      before = here.id;
    };
    const stir = (e: Event) => {
      if (e.target instanceof Element && e.type !== "scroll") touched = e.target;
      meter.stir(performance.now());
    };
    const leave = () => {
      if (document.visibilityState === "visible") return;
      // putting the page away is a sign of life too
      meter.stir(performance.now());
      report();
    };
    const close = () => {
      meter.stir(performance.now());
      report();
    };
    const clock = setInterval(look, 1000);
    for (const s of SIGNS) window.addEventListener(s, stir, { capture: true, passive: true });
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", close);
    return () => {
      clearInterval(clock);
      for (const s of SIGNS) window.removeEventListener(s, stir, true);
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", close);
      close();
    };
  }, [lessonId]);
}
