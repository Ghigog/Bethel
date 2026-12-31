"use client";
import { useState } from "react";
import type { SealDef } from "@/lib/game";
import { play } from "@/lib/client/sound";
import { tr } from "@/lib/i18n";

/** A row of seal coins, and a card for the one picked: the latest earned until you tap another. */
export function SealShelf({ seals, earned }: { seals: SealDef[]; earned: string[] }) {
  const has = new Set(earned);
  const latest = [...seals].reverse().find((s) => has.has(s.id));
  const [pick, setPick] = useState<string>(latest?.id || seals[0].id);
  const cur = seals.find((s) => s.id === pick)!;
  const got = has.has(cur.id);
  return (
    <>
      <div className="coins" role="group" aria-label={tr("Seals, {got} of {total}", { got: earned.length, total: seals.length })}>
        {seals.map((s) => (
          <button
            key={s.id}
            type="button"
            className={`sl ${has.has(s.id) ? "has" : "no"} ${s.id === pick ? "pick" : ""}`}
            aria-pressed={s.id === pick}
            aria-label={has.has(s.id) ? tr(s.name) : tr("Not yet earned: {hint}", { hint: tr(s.hint) })}
            title={has.has(s.id) ? tr(s.name) : tr(s.hint)}
            onClick={() => {
              setPick(s.id);
              play("tap");
            }}
          >
            {has.has(s.id) ? s.glyph : "?"}
          </button>
        ))}
      </div>
      <div className="panel seal-card" aria-live="polite">
        <span className={`sl ${got ? "has" : "no"}`} aria-hidden="true">{got ? cur.glyph : "?"}</span>
        <div className="grow" style={{ minWidth: 0 }}>
          <b>{got ? tr(cur.name) : tr("Not yet earned")}</b>
          <div className="lbl">{got ? tr("Earned: {hint}", { hint: tr(cur.hint) }) : tr(cur.hint)}</div>
        </div>
      </div>
    </>
  );
}
