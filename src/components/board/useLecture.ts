"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { streamPost } from "@/lib/client/api";
import type { Box } from "@/lib/board/slides";
import { PAGE_H, PAGE_W, type Lecture } from "@/lib/lecture/lecture";
import { sheetSize, slideAt } from "@/lib/lecture/draw";
import { mayPrepare } from "@/lib/lecture/ahead";
import { Player } from "@/lib/lecture/player";
import { awake, fetchVoice } from "@/lib/lecture/voice";
import { type Api, live } from "./scene";
import { tr } from "@/lib/i18n";

/* The lecture on the board: its slides lie above everything else on it, as places to look at. Nothing of them is in the
   board's file. While the teacher talks the view goes where they go, until the student moves the board themselves. */

/** On a board narrower than this there is no room for the teacher's bar between the board's own buttons, so it stands
 *  above them. (Excalidraw itself changes to its phone layout at 730.) */
export const NARROW_BAR = 730;

const ID = /^lecture-(\d+(?:\+\d+)*)$/;
export const lectureId = (slides: number[]) => `lecture-${slides.join("+")}`;
export const lectureSlides = (id: string | null) => ID.exec(id || "")?.[1].split("+").map(Number) ?? null;

export type Preparing = { chars: number; model: string } | null;
export type Teacher = {
  lecture: Lecture;
  player: Player;
  following: boolean;
  /** heard to the end before */
  heard: boolean;
  play: () => void;
  follow: () => void;
  /** the student moved the board themselves */
  wander: () => void;
  /** jump to a line of the transcript */
  line: (i: number) => void;
  seek: (t: number) => void;
  /** where slides lie on the board; null before the board is laid out */
  box: (slides: number[]) => Box | null;
  corner: () => { x: number; y: number } | null;
};

export function useLecture({ lessonId, api, ready, held, go, came }: { /** a lecture being planned is there now */ came: () => void; lessonId: string; api: Api | null; /** the board is laid out */ ready: boolean; held: boolean; go: (id: string | null, slow?: boolean) => void }) {
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [player, setPlayer] = useState<Player | null>(null);
  const [following, setFollowing] = useState(true);
  const [heard, setHeard] = useState(false);
  const [preparing, setPreparing] = useState<Preparing>(null);
  const [error, setError] = useState<string | null>(null);
  const [, again] = useState(0);
  const HEARD = `bethel:lecture-heard:${lessonId}`;
  const TOP = `bethel:lecture-top:${lessonId}`;
  const goRef = useRef(go);
  goRef.current = go;
  const cameRef = useRef(came);
  cameRef.current = came;
  const now = useRef({ following: true, at: "", /** where the view was last sent */ sent: "" });
  now.current.following = following;

  useEffect(() => setHeard(window.localStorage.getItem(HEARD) === "yes"), [HEARD]);

  useEffect(() => {
    if (!lecture) return;
    const p: Player = new Player(lecture, (more) => {
      // the view goes to the next slide when the teacher does
      const at = lectureId(p.slides);
      const moved = at !== now.current.at;
      now.current.at = at;
      // (also while they wait for their voice: a move missed then would not be made up for until the next one)
      if (at !== now.current.sent && now.current.following && (p.phase === "playing" || p.phase === "waiting")) {
        now.current.sent = at;
        goRef.current(at, true);
      }
      if (p.phase === "over") {
        window.localStorage.setItem(HEARD, "yes");
        setHeard(true);
      }
      if (more || moved) again((n) => n + 1);
    });
    now.current.at = lectureId(p.slides);
    setPlayer(p);
    // the voice takes a while to make: start as the lesson opens, so it is ready when the student is. Not on a phone,
    // or where data is dear, until Start is pressed
    const early = setTimeout(() => void (mayPrepare() ? p.voice.make() : p.voice.look()), 300);
    return () => {
      clearTimeout(early);
      p.close();
      setPlayer(null);
    };
  }, [lecture, HEARD]);

  useEffect(() => {
    if (held) player?.pause();
  }, [held, player]);

  const spot = useRef<{ x: number; y: number } | null>(null);
  useEffect(() => void (spot.current = null), [lecture]);
  const corner = useCallback(() => {
    if (spot.current || !api || !lecture || !ready) return spot.current;
    const frames = live(api).filter((e) => e.type === "frame");
    if (!frames.length) return null;
    const x = Math.min(...frames.map((f) => f.x as number));
    const note = document.querySelector<HTMLElement>(".board-canvas .on-board .board-note.briefing, .board-canvas .on-board .exercise");
    const top = Math.min(...frames.map((f) => (f.y as number) - 44), ...(note ? [note.offsetTop - note.offsetHeight] : []));
    const { height } = sheetSize(lecture.slides.length);
    // where it lay before, so that what the student wrote beside a drawing stays beside it when the Briefing is folded
    const before = Number(window.localStorage.getItem(TOP) || NaN);
    const y = before + height + 60 <= top && before + height + 1500 > top ? before : Math.round(top - 170 - height);
    window.localStorage.setItem(TOP, String(y));
    return (spot.current = { x, y });
  }, [api, lecture, ready, TOP]);

  const teacher: Teacher | null = useMemo(() => {
    if (!lecture || !player) return null;
    const follow = () => {
      setFollowing(true);
      now.current.sent = lectureId(player.slides);
      goRef.current(now.current.sent, true);
    };
    return {
      lecture,
      player,
      following,
      heard,
      play: () => {
        if (player.phase === "playing" || player.phase === "waiting") return player.pause();
        player.play();
        follow();
      },
      follow,
      wander: () => {
        if (player.phase === "playing" || player.phase === "waiting") setFollowing(false);
      },
      line: (i) => {
        player.toLine(i);
        follow();
      },
      seek: (t) => {
        player.seek(t);
        follow();
      },
      corner,
      box: (slides) => {
        const c = corner();
        if (!c) return null;
        const at = slides.map((n) => slideAt(n, lecture.slides.length));
        const [l, t] = [Math.min(...at.map((p) => p[0])), Math.min(...at.map((p) => p[1]))];
        return { x: c.x + l, y: c.y + t, width: Math.max(...at.map((p) => p[0])) + PAGE_W - l, height: Math.max(...at.map((p) => p[1])) + PAGE_H - t };
      },
    };
  }, [lecture, player, following, heard, corner]);

  /** The student goes somewhere by hand: to another part of the lecture, or away from it to work. */
  const pick = useCallback(
    (id: string | null) => {
      const to = lectureSlides(id);
      if (to && player?.begun) {
        player.seekSlide(to[0]);
        setFollowing(true);
      } else if (!to && id) player?.pause();
      else setFollowing(false);
      now.current.sent = id || "";
      goRef.current(id);
    },
    [player],
  );

  const url = `/api/lecture/${lessonId}`;
  const watching = useRef<AbortController | null>(null);
  useEffect(() => () => watching.current?.abort(), []);
  /** Have the lecture planned (or follow the planning under way), and open it. */
  const prepare = useCallback(
    async (join = false) => {
      watching.current?.abort();
      const ctl = (watching.current = new AbortController());
      setError(null);
      setPreparing({ chars: 0, model: "" });
      if (mayPrepare())
        void fetch(url, { cache: "no-store", signal: ctl.signal })
          .then((r) => r.json())
          .then(({ by, language }) => fetchVoice(ctl.signal, by, language), () => {}); // meanwhile
      const follow = async (): Promise<Lecture | null> => {
        let failed: Error | null = null;
        for (let tries = 0; !ctl.signal.aborted; tries++) {
          try {
            await streamPost(
              join || tries ? `${url}?follow=1` : url,
              null,
              (e) => setPreparing((p) => ({ chars: e.type === "snapshot" || e.type === "progress" ? Number(e.chars) || 0 : p?.chars || 0, model: e.model ? String(e.model) : p?.model || "" })),
              { method: join || tries ? "GET" : "POST", signal: ctl.signal },
            );
          } catch (e) {
            failed ??= e as Error;
          }
          if (ctl.signal.aborted) break;
          // the connection may have dropped while the computer slept or the page was out of view: what counts is how
          // the planning stands on the server
          const r = await fetch(url, { cache: "no-store", signal: ctl.signal }).catch(() => null);
          const now = r?.ok ? ((await r.json().catch(() => null)) as { lecture: Lecture | null; writing: boolean } | null) : null;
          if (now?.lecture) return now.lecture;
          if ((now && !now.writing) || tries > 60) throw failed || new Error(tr("The lecture could not be opened. Reload the page to try again."));
          await new Promise((r) => setTimeout(r, 5000));
        }
        return null;
      };
      try {
        const got = await awake(follow);
        if (!got || ctl.signal.aborted) return;
        setLecture(got);
        cameRef.current();
      } catch (e) {
        if (!ctl.signal.aborted) setError((e as Error).message);
      }
      if (!ctl.signal.aborted) setPreparing(null);
    },
    [url],
  );

  return { teacher, setLecture, pick, prepare, preparing, error, setError };
}
