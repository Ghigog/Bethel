"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Room } from "./Room";
import { Mascot } from "./Mascot";
import { Rhythm } from "./Rhythm";
import { ClaudeConnect, LanguageField, PlaceField } from "./SettingsPanels";
import { api } from "@/lib/client/api";
import type { Language } from "@/lib/language";
import { NEW_COURSE } from "@/lib/links";
import { play } from "@/lib/client/sound";

const STEPS = ["Your rhythm", "Claude"];
const LINES = [
  "Welcome to your university. I'm Ding, the porter. First, which days suit you? I'll plan around them, and never mark anything overdue.",
  "Last thing: Claude drafts your courses, suggests the reading list, writes the exercises and speaks for your professors. Paste your Claude API key, the same kind you use for your other apps.",
];

export function Welcome({ name, place, language, studyDays, weeklyHours, connect, courses }: { connect: React.ComponentProps<typeof ClaudeConnect>; name: string; place: string; language: Language; studyDays: number[]; weeklyHours: number; courses: string[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const have = courses;

  async function finish() {
    await api("/api/settings", "POST", { onboarded: true });
    play("fanfare");
    router.push(have.length ? "/" : NEW_COURSE);
    router.refresh();
  }

  return (
    <Room
      name="The Porter's Desk"
      doodles="desk"
      top={
        <>
          <div className="row">
            <Mascot kind="ding" size={110} />
            <div className="grow">
              <div className="kicker">Step {step + 1} of {STEPS.length} · {STEPS[step]}</div>
              <div className="q" key={step}>{LINES[step].replace("your university", `your university, ${name}`)}</div>
            </div>
          </div>
          <div className="steps">
            {STEPS.map((s, i) => (
              <div key={s} className={`step ${i < step ? "done" : i === step ? "now" : ""}`}>{s}</div>
            ))}
          </div>
        </>
      }
    >
      {step === 0 && (
        <div className="stack enter">
          <Rhythm studyDays={studyDays} weeklyHours={weeklyHours} />
          <PlaceField value={place} />
          <LanguageField value={language} />
          <button className="btn" onClick={() => { setStep(1); play("pop"); }}>Next</button>
        </div>
      )}
      {step === 1 && (
        <div className="stack enter">
          <ClaudeConnect {...connect} />
          <button className="btn" onClick={finish}>{have.length ? "Open the university" : "Found my first course"}</button>
          <p className="lbl" style={{ textAlign: "center" }}>You can connect Claude in Settings any time.</p>
        </div>
      )}
    </Room>
  );
}
