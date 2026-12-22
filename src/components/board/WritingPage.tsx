"use client";
import { useState } from "react";
import { newElementWith } from "@excalidraw/excalidraw";
import type { Section } from "@/lib/board/spec";
import { words } from "@/lib/board/spec";
import { FONT_HAND, PAGE_HINT, PAGE_INK, PAGE_PAD, PAGE_SIZE } from "@/lib/board/layout";
import { type Api, byId, edit, getState, growSection, pageHeight, setState, setText } from "./scene";

/** The page a long answer is written on, set like an examination paper: the questions on one side, ruled lines on the other
 *  (one above the other where there is no room). It is paper in either theme, so its colours are its own. */
export function WritingPage({ s, api, paper, onClose }: { s: Section; api: Api; /** the lesson the paper belongs to */ paper: string; onClose: () => void }) {
  const [text, setTextValue] = useState(getState(api, s.id).text || "");
  const n = words(text);
  function keep() {
    const t = byId(api, `${s.id}:text`);
    const pageEl = byId(api, `${s.id}:page`);
    if (t && pageEl) {
      const before = pageEl.height;
      edit(api, (e) => (e.id === t.id ? newElementWith(e, { fontFamily: FONT_HAND, fontSize: PAGE_SIZE, strokeColor: PAGE_INK }) : undefined), [], false);
      setText(api, t.id, text.trim() || PAGE_HINT, pageEl.width - 2 * PAGE_PAD);
      const need = pageHeight(byId(api, t.id)?.height || 0);
      edit(api, (e) => (e.id === pageEl.id ? newElementWith(e, { height: need }) : undefined));
      growSection(api, s.id, need - before);
    }
    setState(api, s.id, { text });
    onClose();
  }
  return (
    <div className="page-veil" role="dialog" aria-modal="true" aria-label={s.title}>
      <div className={`page-sheet ${s.instructions ? "" : "blank"}`}>
        <header className="page-head">
          <span className="page-paper">{paper}</span>
          <h2>{s.title}</h2>
          <span className="page-rubric">{s.words ? `Write no more than ${s.words} words.` : "Write as much as you need."}</span>
        </header>
        <div className="page-body">
          {s.instructions && <Questions text={s.instructions} />}
          <textarea autoFocus value={text} onChange={(e) => setTextValue(e.target.value)} placeholder="Begin your answer here." aria-label="Your answer" spellCheck />
        </div>
        <footer className="page-foot">
          <span className={`page-count ${s.words && n > s.words ? "over" : ""}`}>{n}{s.words ? ` / ${s.words}` : ""} words</span>
          <button className="page-btn" onClick={onClose}>Discard changes</button>
          <button className="page-btn main" onClick={keep}>Put it on the board</button>
        </footer>
      </div>
    </div>
  );
}

/** The directions as printed questions: a line that begins with a number hangs it in the margin. */
function Questions({ text }: { text: string }) {
  return (
    <div className="page-questions" tabIndex={0} role="group" aria-label="Questions">
      {text.split("\n").filter((l) => l.trim()).map((line, i) => {
        const m = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
        return m ? <p key={i} className="page-q"><b>{m[1]}.</b><span>{m[2]}</span></p> : <p key={i}>{line}</p>;
      })}
    </div>
  );
}
