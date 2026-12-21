"use client";
import { useEffect, useRef, useState } from "react";

/** The divider between the two screens. On desktop it is also the status screen's scroller:
    a blue Aqua thumb filling the groove edge to edge, like the progress bars, in place of the browser's own scrollbar. */
/** the thumb's gap from each end of the groove, as .fill sits 1px inside .bar */
const GAP = 1;

export function Hinge() {
  const me = useRef<HTMLDivElement>(null);
  const [thumb, setThumb] = useState<{ top: number; h: number } | null>(null);

  useEffect(() => {
    const el = me.current?.previousElementSibling as HTMLElement | null;
    if (!el) return;
    const wide = window.matchMedia("(min-width: 960px)");
    const sync = () => {
      const track = me.current!.clientHeight - 2 * GAP;
      if (!wide.matches || el.scrollHeight <= el.clientHeight + 1) return setThumb(null);
      const h = Math.max(36, (el.clientHeight / el.scrollHeight) * track);
      setThumb({ h, top: GAP + (el.scrollTop / (el.scrollHeight - el.clientHeight)) * (track - h) });
    };
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    Array.from(el.children).forEach((c) => ro.observe(c));
    el.addEventListener("scroll", sync, { passive: true });
    wide.addEventListener("change", sync);
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", sync);
      wide.removeEventListener("change", sync);
    };
  }, []);

  const pane = () => me.current?.previousElementSibling as HTMLElement;

  return (
    <div
      ref={me}
      className="hinge"
      aria-hidden="true"
      onWheel={(e) => pane()?.scrollBy({ top: e.deltaY })}
      onPointerDown={(e) => {
        const el = pane();
        if (!el || !thumb || (e.target as HTMLElement).closest(".aqua-thumb")) return;
        const y = e.clientY - me.current!.getBoundingClientRect().top;
        el.scrollBy({ top: (y < thumb.top ? -1 : 1) * el.clientHeight * 0.9, behavior: "smooth" });
      }}
    >
      {thumb && (
        <span
          className="aqua-thumb"
          style={{ top: thumb.top, height: thumb.h }}
          onPointerDown={(e) => {
            const el = pane();
            e.currentTarget.setPointerCapture(e.pointerId);
            const y0 = e.clientY;
            const s0 = el.scrollTop;
            const ratio = (el.scrollHeight - el.clientHeight) / (me.current!.clientHeight - 2 * GAP - thumb.h);
            const move = (ev: PointerEvent) => (el.scrollTop = s0 + (ev.clientY - y0) * ratio);
            const up = () => {
              window.removeEventListener("pointermove", move);
              window.removeEventListener("pointerup", up);
            };
            window.addEventListener("pointermove", move);
            window.addEventListener("pointerup", up);
          }}
        />
      )}
    </div>
  );
}
