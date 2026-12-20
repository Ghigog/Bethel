"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play } from "@/lib/client/sound";

export type SheetBook = { key: string; title: string; author: string; state: "open" | "read" | "aside"; refs: number[] };

/** The open module's books at the foot of the course sheet. Clicking a book marks it read, or back to unread;
    a book cited more than once in the module marks every one of its references. */
export function SheetBooks({ slug, module, numeral, books }: { slug: string; module: number; numeral: string; books: SheetBook[] }) {
  const router = useRouter();
  const [states, setStates] = useState(() => Object.fromEntries(books.map((b) => [b.key, b.state])));
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");
  const [, refresh] = useTransition();
  const read = books.filter((b) => states[b.key] === "read").length;

  async function toggle(b: SheetBook) {
    if (busy) return;
    const was = states[b.key];
    const next = was === "read" ? "open" : "read";
    setBusy(b.key);
    setErr("");
    setStates((s) => ({ ...s, [b.key]: next }));
    play(next === "read" ? "stamp" : "tap");
    try {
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
      <div className="sheet-books-head">
        <span className="kicker">Books for Module {numeral}</span>
        <span className="sheet-books-count">
          {read}/{books.length} read
        </span>
      </div>
      {books.map((b) => {
        const st = states[b.key];
        return (
          <button key={b.key} type="button" className={`sheet-book ${st}`} aria-pressed={st === "read"} disabled={busy === b.key} onClick={() => toggle(b)} title={st === "read" ? "Mark as not read" : "Mark as read"}>
            <span className="sheet-book-spine" aria-hidden="true" />
            <span className="grow" style={{ minWidth: 0 }}>
              <b>{b.title}</b>
              {b.author && <span className="lbl">{b.author}</span>}
            </span>
            <span className="sheet-book-state">{st === "read" ? "✓ Read" : st === "aside" ? "Set aside" : "To read"}</span>
          </button>
        );
      })}
      {err && <div className="note err">{err}</div>}
    </div>
  );
}
