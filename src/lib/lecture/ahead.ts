"use client";
import type { Lecture } from "./lecture";
import { Voice } from "./voice";

/* The voice of a lecture takes minutes to make, so it is made before it is asked for: while Bethel is open on any page,
   for the lectures the student may open next. What is made is kept in the browser, where the lesson finds it. */

const EVERY = 120_000;

/** Not on a phone, or where data is dear: there it waits until Start is pressed. */
export const mayPrepare = () => !(navigator as { connection?: { saveData?: boolean } }).connection?.saveData && window.innerWidth > 760;

/** Make the voice of the lectures to come, one after another, looking again now and then for new ones. */
export function voiceAhead(): () => void {
  let voice: Voice | null = null;
  let over = false;
  let busy = false;
  let failures = 0;
  const look = async () => {
    if (busy || over || failures > 2 || !mayPrepare()) return;
    busy = true;
    try {
      const r = await fetch("/api/lecture-ahead", { cache: "no-store" });
      const { lectures } = r.ok ? ((await r.json()) as { lectures: Lecture[] }) : { lectures: [] };
      for (const l of lectures) {
        if (over) break;
        voice = new Voice(l, () => {}, 1);
        await voice.make();
        if (voice.failed) failures++;
        voice.close();
        if (failures) break;
      }
    } catch {
      /* no connection: the next look tries again */
    }
    busy = false;
  };
  const first = setTimeout(look, 2500);
  const beat = setInterval(look, EVERY);
  return () => {
    over = true;
    clearTimeout(first);
    clearInterval(beat);
    voice?.close();
  };
}
