"use client";
import { useRef, type ReactNode } from "react";
import { play } from "@/lib/client/sound";

/**
 * Hovering the shelf's books plays piano keys (the shelf only, never module or lesson rows): each row is two keys, its top half and its bottom half,
 * rising down the list, so sweeping the pointer down plays a run. Mouse and pen only, never touch.
 */
export function PianoRows({ children, rows = ".book", as: Tag = "div", ...rest }: { children: ReactNode; rows?: string; as?: "div" | "nav"; className?: string; "aria-label"?: string }) {
  const last = useRef(-1);
  return (
    <Tag
      {...rest}
      onPointerMove={(e) => {
        if (e.pointerType === "touch") return;
        const row = (e.target as HTMLElement).closest(rows);
        if (!row || !e.currentTarget.contains(row)) return void (last.current = -1);
        const all = Array.from(e.currentTarget.querySelectorAll(rows));
        const r = row.getBoundingClientRect();
        const key = all.indexOf(row) * 2 + (e.clientY - r.top > r.height / 2 ? 1 : 0);
        if (key === last.current) return;
        last.current = key;
        play("key", key);
      }}
      onPointerLeave={() => (last.current = -1)}
    >
      {children}
    </Tag>
  );
}
