"use client";
import { useId, useState, useMemo } from "react";
import { COMPASS, DING, EXAMINER, SPROUT, TICK, WORM } from "./mascot-art";
import { play } from "@/lib/client/sound";
import { msg, tr } from "@/lib/i18n";

type Kind = "ding" | "worm" | "examiner" | "tick" | "sprout" | "compass";

const LABELS: Record<Kind, string> = {
  ding: msg("Ding, the Porter's bell"),
  worm: msg("Wormsley the bookworm"),
  examiner: msg("The Examiner, a carved stone head"),
  tick: msg("Tick, the clock"),
  sprout: msg("Sprout, your streak plant"),
  compass: msg("Compass, the course architect"),
};

export function Mascot({
  kind,
  size = 120,
  mood = "neutral",
  stage = 2,
  dots,
  className = "",
  onPoke,
  busy = false,
}: {
  kind: Kind;
  size?: number;
  mood?: string;
  stage?: number;
  dots?: { color: string; angle: number }[];
  className?: string;
  onPoke?: () => void;
  busy?: boolean;
}) {
  const p = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [poke, setPoke] = useState(0);
  const html = useMemo(() => {
    switch (kind) {
      case "ding": return DING(p);
      case "worm": return WORM(p);
      case "examiner": return EXAMINER(p, mood);
      case "tick": return TICK(p, dots);
      case "sprout": return SPROUT(p, stage);
      case "compass": return COMPASS(p);
    }
  }, [kind, p, mood, stage, dots]);
  const vb = kind === "examiner" ? "0 0 240 250" : "0 0 200 200";
  const pokeCls = poke % 2 ? "poked-a" : poke ? "poked-b" : "";
  const extra = kind === "sprout" && poke ? "m-wave" : kind === "tick" && (poke || busy) ? "m-spinfast" : kind === "compass" && busy ? "m-drawing" : "";
  return (
    <button
      type="button"
      className={`mascot-btn ${className}`}
      aria-label={tr(LABELS[kind])}
      onClick={() => {
        setPoke((n) => n + 1);
        play(kind === "ding" ? "desk" : kind === "sprout" ? "grow" : "pop");
        onPoke?.();
        if (kind !== "examiner") setTimeout(() => setPoke(0), 900);
      }}
      style={{ width: size, height: kind === "examiner" ? size * 1.04 : size }}
    >
      <svg
        key={kind === "ding" ? poke : undefined}
        className={`mascot ${pokeCls} ${extra} ${kind === "ding" && poke ? "ding-go" : ""}`}
        viewBox={vb}
        width={size}
        height={kind === "examiner" ? size * 1.04 : size}
        aria-hidden="true"
        dangerouslySetInnerHTML={{ __html: html! }}
      />
    </button>
  );
}
