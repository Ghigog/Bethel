"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { courseHref } from "@/lib/links";
import { play } from "@/lib/client/sound";
import { NeedsAgent } from "./Agent";
import { tr } from "@/lib/i18n";

type Depths = Record<string, { label: string; modules: string; hint: string }>;

// keep password managers out of plain text boxes
const PLAIN = { autoComplete: "off", "data-1p-ignore": "true", "data-lpignore": "true", "data-bwignore": "true", "data-form-type": "other" };

/** What to call a new course and what should be in it. Create puts its book on the shelf and opens it, being drafted. */
export function NewCourseForm({ depths, hasKey }: { depths: Depths; hasKey: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [request, setRequest] = useState("");
  const [material, setMaterial] = useState("");
  const [depth, setDepth] = useState("standard");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !hasKey || !name.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      const { slug } = await api<{ slug: string }>("/api/courses/draft", "POST", { name, request, material, depth });
      play("whoosh");
      router.replace(courseHref(slug), { scroll: false });
    } catch (x) {
      setErr((x as Error).message);
      setBusy(false);
      play("notyet");
    }
  }

  return (
    <form className="sheet-card stack" onSubmit={create}>
      <label className="field">
        <span className="lbl">{tr("Course name")}</span>
        <input className="input" name="course-title" {...PLAIN} value={name} onChange={(e) => setName(e.target.value)} placeholder={tr("e.g. Byzantine History")} maxLength={60} />
      </label>
      <label className="field">
        <span className="lbl">{tr("What do you want to learn? (optional)")}</span>
        <textarea className="textarea" style={{ minHeight: 84 }} name="course-request" rows={3} spellCheck {...PLAIN} value={request} onChange={(e) => setRequest(e.target.value)} placeholder={tr("e.g. From Constantine to 1453, mostly how the state survived so long")} maxLength={2000} />
      </label>
      <label className="field">
        <span className="lbl">{tr("Books or material to build it on (optional)")}</span>
        <textarea className="textarea" style={{ minHeight: 84 }} name="course-material" rows={3} spellCheck {...PLAIN} value={material} onChange={(e) => setMaterial(e.target.value)} placeholder={tr("Titles, authors, editions, a lecture series, anything. e.g. Procopius, The Secret History; Judith Herrin, Byzantium")} maxLength={4000} />
      </label>
      <div className="field">
        <span className="lbl">{tr("Depth: {hint}", { hint: tr(depths[depth].hint) })}</span>
        <div className="seg">
          {Object.entries(depths).map(([k, d]) => (
            <button type="button" key={k} className={depth === k ? "on" : ""} aria-pressed={depth === k} onClick={() => { setDepth(k); play("tap"); }}>{tr(d.label)}</button>
          ))}
        </div>
      </div>
      {hasKey ? <button className="btn" disabled={busy || !name.trim()}>{busy ? tr("Creating…") : tr("Create")}</button> : <NeedsAgent />}
      {err && <div className="note err" role="alert">{err}</div>}
    </form>
  );
}

/** A draft that didn't finish: why, and what can be done about it. */
export function DraftStopped({ slug, error, hasKey }: { slug: string; error: string | null; hasKey: boolean }) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function act(again: boolean) {
    setBusy(true);
    setErr(null);
    try {
      if (again) await api("/api/courses/draft", "POST", { slug });
      else await api(`/api/courses/draft?slug=${encodeURIComponent(slug)}`, "DELETE");
      play(again ? "whoosh" : "tap");
      if (!again) router.replace("/", { scroll: false });
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="sheet-card stack">
      <div className="note err"><b>{tr("The syllabus wasn't finished.")}</b> {err || error}</div>
      {hasKey ? <button className="btn" disabled={busy} onClick={() => act(true)}>{tr("Try again")}</button> : <NeedsAgent />}
      <button className="btn alt" disabled={busy} onClick={() => act(false)}>{tr("Take it off the shelf")}</button>
    </div>
  );
}
