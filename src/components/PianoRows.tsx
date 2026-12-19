"use client";
import { useRef, type ReactNode } from "react";
import { play } from "@/lib/client/sound";

/**
 * Hovering the rows inside plays piano keys: each row is two keys, its top half and its bottom half,
 * rising down the list, so sweeping the pointer down plays a run. Mouse and pen only, never touch.
 */
export function PianoRows({ children }: { children: ReactNode }) {
  const last = useRef(-1);
  return (
    <div
      onPointerMove={(e) => {
        if (e.pointerType === "touch") return;
        const row = (e.target as HTMLElement).closest(".lrow");
        if (!row || !e.currentTarget.contains(row)) return void (last.current = -1);
        const rows = Array.from(e.currentTarget.querySelectorAll(".lrow"));
        const r = row.getBoundingClientRect();
        const key = rows.indexOf(row) * 2 + (e.clientY - r.top > r.height / 2 ? 1 : 0);
        if (key === last.current) return;
        last.current = key;
        play("key", key);
      }}
      onPointerLeave={() => (last.current = -1)}
    >
      {children}
    </div>
  );
}
