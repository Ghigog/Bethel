"use client";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { renderMarkdown } from "@/lib/markdown";
import { continueBlock, prefixLines, wordCount, wrap, type Edit } from "@/lib/compose";
import { tr, trn } from "@/lib/i18n";

/** A roomy Markdown writing desk for long answers: headings, lists, quotes, bold and italic,
    a full-page mode, and a draft kept on this device until it is sent. The writing shows as it
    will read: every paragraph is rendered except the one you are in, which stays as plain text
    to edit. */
export function Writer({
  value,
  onChange,
  placeholder,
  label,
  minHeight = "45vh",
  disabled = false,
  draftKey,
  onSubmit,
  boxRef,
  footer,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  label: string;
  minHeight?: string;
  disabled?: boolean;
  /** keep an unsent draft in this browser under this key */
  draftKey?: string;
  /** Ctrl or ⌘ + Enter */
  onSubmit?: () => void;
  boxRef?: React.RefObject<HTMLTextAreaElement | null>;
  footer?: React.ReactNode;
}) {
  const own = useRef<HTMLTextAreaElement>(null);
  const ta = boxRef || own;
  const [active, setActive] = useState<number | null>(null);
  const [full, setFull] = useState(false);
  const restored = useRef(false);
  const sel = useRef<[number, number] | null>(null);

  // bring back an unsent draft once, then keep it as it changes
  useEffect(() => {
    if (!draftKey || restored.current) return;
    restored.current = true;
    try {
      const saved = localStorage.getItem(`draft:${draftKey}`);
      if (saved && !value) onChange(saved);
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    if (!draftKey || !restored.current) return;
    try {
      if (value) localStorage.setItem(`draft:${draftKey}`, value);
      else localStorage.removeItem(`draft:${draftKey}`);
    } catch {}
  }, [draftKey, value]);

  // paragraphs are the text between blank lines; joining them again gives back the text exactly
  const blocks = useMemo(() => value.split("\n\n"), [value]);
  const rendered = useMemo(() => blocks.map((b) => (b.trim() ? renderMarkdown(b) : "")), [blocks]);
  // an empty page is always a box ready to write in
  const cur = value === "" ? 0 : active === null ? null : Math.min(active, blocks.length - 1);

  // put the caret where an edit left it, as soon as the new text is on the page
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el || !sel.current) return;
    const [a, b] = sel.current;
    sel.current = null;
    el.focus();
    el.setSelectionRange(a, b);
  }, [value, cur, ta]);

  // the paragraph being edited grows with it, so the page scrolls instead of a little box
  useLayoutEffect(() => {
    const el = ta.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [value, cur, full, ta]);

  const mounted = useRef(false);
  useEffect(() => {
    if (!mounted.current) mounted.current = true;
    else ta.current?.focus();
    if (!full) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [full]);

  /** Put the caret in paragraph i, at an offset in it (negative: counted back from its end). */
  function enter(i: number, at: number) {
    const len = blocks[i].length;
    const x = at < 0 ? Math.max(0, len + at + 1) : Math.min(at, len);
    sel.current = [x, x];
    setActive(i);
  }

  function edit(i: number, text: string, caret: number) {
    const parts = text.split("\n\n");
    const next = [...blocks.slice(0, i), ...parts, ...blocks.slice(i + 1)];
    // the caret belongs to the paragraph it is in after the blank line is made
    let start = 0;
    let k = 0;
    for (let n = 0; n < parts.length; n++) {
      if (caret >= start) k = n;
      start += parts[n].length + 2;
    }
    let from = 0;
    for (let n = 0; n < k; n++) from += parts[n].length + 2;
    const off = Math.max(0, Math.min(caret - from, parts[k].length));
    sel.current = [off, off];
    setActive(i + k);
    onChange(next.join("\n\n"));
  }

  function apply(fn: (t: string, s: number, e: number) => Edit | null) {
    const el = ta.current;
    if (!el || disabled) return false;
    const r = fn(el.value, el.selectionStart, el.selectionEnd);
    if (!r) return false;
    if (cur === null) return false;
    sel.current = [r.start, r.end];
    const next = [...blocks];
    next[cur] = r.text;
    onChange(next.join("\n\n"));
    return true;
  }

  const tools: { k: string; title: string; label: React.ReactNode; run: () => void }[] = [
    { k: "h2", title: tr("Heading"), label: <b>H</b>, run: () => apply((t, s, e) => prefixLines(t, s, e, "## ")) },
    { k: "h3", title: tr("Subheading"), label: <b style={{ fontSize: 12 }}>H3</b>, run: () => apply((t, s, e) => prefixLines(t, s, e, "### ")) },
    { k: "b", title: tr("Bold (Ctrl+B)"), label: <b>B</b>, run: () => apply((t, s, e) => wrap(t, s, e, "**", "bold")) },
    { k: "i", title: tr("Italic (Ctrl+I)"), label: <i style={{ fontFamily: "Georgia, serif" }}>I</i>, run: () => apply((t, s, e) => wrap(t, s, e, "*", "italic")) },
    { k: "ul", title: tr("Bulleted list"), label: "•", run: () => apply((t, s, e) => prefixLines(t, s, e, "- ")) },
    { k: "ol", title: tr("Numbered list"), label: "1.", run: () => apply((t, s, e) => prefixLines(t, s, e, "1. ")) },
    { k: "q", title: tr("Quote"), label: "❝", run: () => apply((t, s, e) => prefixLines(t, s, e, "> ")) },
    { k: "c", title: tr("Code"), label: <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 12 }}>{"</>"}</span>, run: () => apply((t, s, e) => wrap(t, s, e, "`", "code")) },
  ];

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === "Enter" && mod) {
      e.preventDefault();
      if (onSubmit) {
        setFull(false);
        onSubmit();
      }
      return;
    }
    if (mod && (e.key === "b" || e.key === "i")) {
      e.preventDefault();
      apply((t, s, x) => wrap(t, s, x, e.key === "b" ? "**" : "*", e.key === "b" ? "bold" : "italic"));
      return;
    }
    if (e.key === "Escape" && full) {
      e.preventDefault();
      setFull(false);
      return;
    }
    if (cur === null || e.nativeEvent.isComposing) return;
    const el = e.currentTarget;
    const plain = el.selectionStart === el.selectionEnd;
    if (e.key === "Enter" && !e.shiftKey) {
      const el2 = e.currentTarget;
      const r = continueBlock(el2.value, el2.selectionStart, el2.selectionEnd);
      if (r) {
        e.preventDefault();
        if (r.text.endsWith("\n") && r.start === r.text.length) {
          // Enter on an empty item ends the list: the next thing written is a new paragraph
          const next = [...blocks];
          next.splice(cur, 1, r.text.slice(0, -1), "");
          sel.current = [0, 0];
          setActive(cur + 1);
          onChange(next.join("\n\n"));
        } else {
          sel.current = [r.start, r.end];
          const next = [...blocks];
          next[cur] = r.text;
          onChange(next.join("\n\n"));
        }
      }
    } else if (e.key === "ArrowUp" && plain && el.selectionStart === 0 && cur > 0) {
      e.preventDefault();
      enter(cur - 1, -1);
    } else if (e.key === "ArrowDown" && plain && el.selectionStart === el.value.length && cur < blocks.length - 1) {
      e.preventDefault();
      enter(cur + 1, 0);
    } else if (e.key === "Backspace" && plain && el.selectionStart === 0 && cur > 0) {
      // take away the blank line, joining this paragraph to the one above
      e.preventDefault();
      const prev = blocks[cur - 1];
      const here = blocks[cur];
      const next = [...blocks];
      next.splice(cur - 1, 2, here ? `${prev}\n${here}` : prev);
      sel.current = [prev.length + (here ? 1 : 0), prev.length + (here ? 1 : 0)];
      setActive(cur - 1);
      onChange(next.join("\n\n"));
    }
  }

  const words = wordCount(value);

  const desk = (
    <div className={`writer ${full ? "full" : ""}`} role="group" aria-label={label}>
      <div className="writer-bar">
        <div className="writer-tools">
          {tools.map((t) => (
            <button key={t.k} type="button" title={t.title} aria-label={t.title} disabled={disabled || cur === null} onMouseDown={(e) => e.preventDefault()} onClick={t.run}>
              {t.label}
            </button>
          ))}
        </div>
        <span className="grow" />
        <button type="button" className="writer-full" onClick={() => setFull((f) => !f)} title={full ? tr("Back to the page (Esc)") : tr("Write on the whole page")} aria-label={full ? tr("Back to the page") : tr("Write on the whole page")}>
          {full ? (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /></svg>
          ) : (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
          )}
        </button>
      </div>
      <div
        className="writer-body"
        style={{ minHeight: full ? undefined : minHeight }}
        onClick={(e) => {
          // a click on the empty page below the writing puts you at its end
          if (e.target === e.currentTarget && !disabled) enter(blocks.length - 1, -1);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node | null)) setActive(null);
        }}
      >
        {blocks.map((b, i) =>
          i === cur ? (
            <textarea
              key={i}
              ref={ta}
              className="writer-area"
              value={b}
              disabled={disabled}
              onChange={(e) => edit(i, e.target.value, e.target.selectionStart)}
              onKeyDown={onKeyDown}
              placeholder={i === 0 && blocks.length === 1 ? placeholder : undefined}
              aria-label={label}
              spellCheck
            />
          ) : (
            <div
              key={i}
              className="writer-view prose"
              onClick={(e) => {
                if (disabled || (e.target as HTMLElement).closest("a")) return;
                enter(i, -1);
              }}
              dangerouslySetInnerHTML={{ __html: rendered[i] }}
            />
          ),
        )}
      </div>
      <div className="writer-foot">
        <span className="lbl">{words ? trn(words, "{n} word", "{n} words") : ""}</span>
        {footer}
      </div>
    </div>
  );
  // the whole page means the whole window, above the rail and the corner buttons
  if (full && typeof document !== "undefined") {
    return (
      <>
        <div className="writer writer-away lbl" style={{ minHeight }}>{tr("Writing on the whole page…")}</div>
        {createPortal(desk, document.body)}
      </>
    );
  }
  return desk;
}

/** Drop the draft once it has been sent. */
export function clearDraft(key: string) {
  try {
    localStorage.removeItem(`draft:${key}`);
  } catch {}
}
