"use client";
import { Fragment, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";

export type SheetBook = { key: string; title: string; author: string; state: "open" | "read" | "aside"; refs: number[]; lessons: number[] };

/** The open module's books at the foot of the course sheet: the course material, then the books its lessons brought in,
    each with the lesson it belongs to. Clicking a book marks it read, or back to unread;
    a book cited more than once in the module marks every one of its references. */
export function SheetBooks({ slug, module, numeral, books }: { slug: string; module: number; numeral: string; books: SheetBook[] }) {
  const router = useRouter();
  const [states, setStates] = useState(() => Object.fromEntries(books.map((b) => [b.key, b.state])));
  const stateOf = (b: SheetBook) => states[b.key] ?? b.state; // a lesson written since may have added a book
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [, refresh] = useTransition();
  const groups = [
    { name: `Books for Module ${numeral}`, books: books.filter((b) => !b.lessons.length) },
    { name: "Books from the lessons", books: books.filter((b) => b.lessons.length) },
  ].filter((g) => g.books.length);

  async function toggle(b: SheetBook) {
    if (busy) return;
    const was = stateOf(b);
    const next = was === "read" ? "open" : "read";
    setBusy(b.key);
    setErr("");
    setStates((s) => ({ ...s, [b.key]: next }));
    play(next === "read" ? "stamp" : "tap");
    try {
      // not one of the syllabus's References: it is here because a lesson quotes it
      if (!b.refs.length) await api("/api/reading", "POST", { slug, module, book: b.key, state: next });
      for (const index of b.refs) await api("/api/reading", "POST", { slug, module, index, state: next });
      refresh(() => router.refresh());
    } catch (e) {
      setStates((s) => ({ ...s, [b.key]: was }));
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="sheet-books">
      {groups.map((g) => (
        <Fragment key={g.name}>
          <div className="sheet-books-head">
            <span className="kicker">{g.name}</span>
            <span className="sheet-books-count">
              {g.books.filter((b) => stateOf(b) === "read").length}/{g.books.length} read
            </span>
          </div>
          {g.books.map((b) => {
            const st = stateOf(b);
            const from = b.lessons.length ? `Lesson${b.lessons.length > 1 ? "s" : ""} ${b.lessons.join(", ")}` : "";
            return (
              <button key={b.key} type="button" className={`sheet-book ${st}`} aria-pressed={st === "read"} disabled={busy === b.key} onClick={() => toggle(b)} title={st === "read" ? "Mark as not read" : "Mark as read"}>
                <span className="sheet-book-spine" aria-hidden="true" />
                <span className="grow" style={{ minWidth: 0 }}>
                  <b>{b.title}</b>
                  {(b.author || from) && <span className="lbl">{[b.author, from].filter(Boolean).join(" · ")}</span>}
                </span>
                <span className="sheet-book-state">{st === "read" ? "✓ Read" : st === "aside" ? "Set aside" : "To read"}</span>
              </button>
            );
          })}
        </Fragment>
      ))}
      {err && <div className="note err">{err}</div>}
    </div>
  );
}
