"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";

export type DraftMark = { slug: string; status: "running" | "stopped"; pct: number; model: string; chars: number };

/** While a course is being drafted, keeps the Study page up to date: its book on the shelf, and its page if that is
    the one open (`open`), which fills in as the syllabus is written. When it's done the book becomes the course.
    `drafts` is what the page was drawn with. */
export function DraftWatch({ drafts, open }: { drafts: DraftMark[]; open?: string }) {
  const router = useRouter();
  const sign = (all: DraftMark[]) => all.map((d) => [d.slug, d.status, d.pct, d.slug === open ? `${d.model}:${d.chars}` : ""].join(":")).join("|");
  const seen = sign(drafts);
  const running = drafts.filter((d) => d.status === "running").map((d) => d.slug).join("|");
  // a draft that was running and is gone is a finished course: sound the fanfare; one still here stopped
  const was = useRef(running);
  useEffect(() => {
    const ended = was.current.split("|").filter((slug) => slug && !running.split("|").includes(slug));
    was.current = running;
    if (ended.length) play(ended.some((slug) => drafts.some((d) => d.slug === slug)) ? "notyet" : "fanfare");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running]);
  useEffect(() => {
    if (!running) return;
    let last = seen;
    let off = false;
    const t = setInterval(async () => {
      try {
        const r = await api<{ drafts: DraftMark[] }>("/api/courses/draft", "GET");
        if (off || sign(r.drafts) === last) return;
        last = sign(r.drafts);
        router.refresh();
      } catch {
        /* offline or restarting: try again next time */
      }
    }, 2000);
    return () => {
      off = true;
      clearInterval(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, seen, open, router]);
  return null;
}
