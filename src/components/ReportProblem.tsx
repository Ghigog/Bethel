"use client";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/client/api";
import { recentSlips, watchSlips } from "@/lib/client/slips";
import { play } from "@/lib/client/sound";
import { REPORT_MAX, type Slip } from "@/lib/report";

const OPEN = "gu-report";

/** The flag that opens the form, wherever a page has room for it. `view` says what is open on the page. */
export function ReportButton({ className = "round-btn", view = "" }: { className?: string; view?: string }) {
  return (
    <button type="button" className={className} aria-label="Report a problem" title="Report a problem" onClick={() => window.dispatchEvent(new CustomEvent(OPEN, { detail: view }))}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21V4M5 4h13l-3 4.5L18 13H5" /></svg>
    </button>
  );
}

/** The form itself, one for the whole app. It is a dialog of the browser's own, so it stands above the board and its exam papers. */
export function ReportForm() {
  const box = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [view, setView] = useState("");
  const [slips, setSlips] = useState<Slip[]>([]);
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => watchSlips(), []);
  useEffect(() => {
    const d = box.current;
    if (!d) return;
    const open = (e: Event) => {
      if (d.open) return;
      setView(String((e as CustomEvent).detail || ""));
      // taken now, while the error is still on the page
      setSlips(recentSlips());
      setErr(null);
      setState("writing");
      play("pop");
      d.showModal();
    };
    // the page underneath has keys of its own (Escape leaves a room, letters pick a drawing tool): none may reach it from here
    const keep = (e: Event) => e.stopPropagation();
    window.addEventListener(OPEN, open);
    d.addEventListener("keydown", keep);
    d.addEventListener("paste", keep);
    return () => {
      window.removeEventListener(OPEN, open);
      d.removeEventListener("keydown", keep);
      d.removeEventListener("paste", keep);
    };
  }, []);

  async function send() {
    setState("sending");
    setErr(null);
    try {
      await api("/api/reports", "POST", { text, view, slips, page: window.location.pathname + window.location.search });
      setText("");
      setState("sent");
      play("correct");
    } catch (e) {
      setErr(`Your report was not sent. ${(e as Error).message}`);
      setState("writing");
      play("notyet");
    }
  }

  return (
    <dialog ref={box} className="report-form" aria-labelledby="report-title">
      {state === "sent" ? (
        <div className="stack">
          <b id="report-title" className="report-title">Thank you</b>
          <p role="status">Your report is saved, and will be read.</p>
          <button className="btn" autoFocus onClick={() => box.current?.close()}>Close</button>
        </div>
      ) : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <b id="report-title" className="report-title">Report a problem</b>
          <label className="field">
            <span className="lbl">What went wrong, and what did you expect?</span>
            <textarea className="textarea" autoFocus value={text} maxLength={REPORT_MAX} onChange={(e) => setText(e.target.value)} />
          </label>
          <div className="lbl">
            The page you are on{slips.length ? (slips.length === 1 ? " and this recent error go" : ` and these ${slips.length} recent errors go`) : " goes"} with it.
            {slips.length > 0 && <ul className="report-slips">{slips.map((s, i) => <li key={i}>{s.text}</li>)}</ul>}
          </div>
          {err && <div className="note err" role="alert">{err}</div>}
          <div className="row">
            <button type="button" className="btn alt grey" onClick={() => box.current?.close()}>Cancel</button>
            <button className="btn" disabled={state === "sending" || !text.trim()}>{state === "sending" ? "Sending…" : "Send"}</button>
          </div>
        </form>
      )}
    </dialog>
  );
}
