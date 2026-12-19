"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { api, streamPost } from "@/lib/client/api";
import { renderMarkdown } from "@/lib/markdown";
import { play } from "@/lib/client/sound";
import { UnlockModule } from "./UnlockModule";
import { NeedsAgent } from "./Agent";
import { PauseButton } from "./Pause";

type Depths = Record<string, { label: string; modules: string; hint: string }>;
type Made = { slug: string; name: string; modules: { number: number; numeral: string; title: string; subtitle: string }[]; totalHours: number | null };

type OpenCourse = { slug: string; name: string; color: string; done: number; total: number; modules: number };

export function Drafting({ depths, weeklyHours, hasKey, open = [], limit = 2 }: { depths: Depths; weeklyHours: number; hasKey: boolean; open?: OpenCourse[]; limit?: number }) {
  // stability: with two courses already open, a new one is a decision, not a reflex
  const crowded = open.length >= limit;
  const [anyway, setAnyway] = useState(false);
  const [request, setRequest] = useState("");
  const [material, setMaterial] = useState("");
  const [depth, setDepth] = useState("standard");
  const [text, setText] = useState<string | null>(null);
  const [made, setMade] = useState<Made | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const html = useMemo(() => (text ? renderMarkdown(text) : ""), [text]);

  async function draft() {
    setBusy(true);
    setErr(null);
    setText("");
    play("whoosh");
    try {
      const r = await streamPost("/api/courses/draft", { request, material, depth, weeklyHours, anyway }, (e) => {
        if (e.type === "text") setText((t) => (t || "") + String(e.text));
      });
      setMade(r.course as Made);
      play("fanfare");
    } catch (e) {
      setErr((e as Error).message);
      setText(null);
      play("notyet");
    } finally {
      setBusy(false);
    }
  }

  if (made)
    return (
      <div className="stack">
        <div className="note warm"><b>{made.name}</b> is on your shelf: {made.modules.length} modules{made.totalHours ? `, ${made.totalHours} hours` : ""}.</div>
        {made.modules.map((m, i) => (
          <div key={m.number} className="mod-card" style={{ animationDelay: `${i * 0.06}s` }}>
            <b>{m.numeral}</b>
            <div>
              <div style={{ fontWeight: 700 }}>{m.title}</div>
              {m.subtitle && <div className="lbl">{m.subtitle}</div>}
            </div>
          </div>
        ))}
        {made.modules[0] && <UnlockModule slug={made.slug} module={made.modules[0].number} numeral={made.modules[0].numeral} hasKey />}
        <Link href={`/library/${made.slug}`} className="btn alt">Open in the Library</Link>
      </div>
    );

  return (
    <div className="stack">
      {text === null ? (
        <>
          {crowded && (
            <div className="note stack" style={{ gap: 8 }}>
              <div>
                <b>You have {open.length} courses open.</b> The Rule asks for stability: stay with what you began. Finish one or pause one before starting another. A paused course is kept whole and can be reopened.
              </div>
              {open.map((c) => (
                <div key={c.slug} className="row" style={{ gap: 8 }}>
                  <i style={{ width: 10, height: 10, borderRadius: 5, background: c.color, flex: "none" }} />
                  <span className="grow" style={{ minWidth: 0 }}>
                    <b>{c.name}</b>
                    <span className="lbl" style={{ display: "block" }}>{c.done} of {c.total} lessons passed · {c.modules} modules</span>
                  </span>
                  <PauseButton slug={c.slug} name={c.name} />
                </div>
              ))}
              <label className="row lbl" style={{ gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={anyway} onChange={(e) => setAnyway(e.target.checked)} />
                <span>I have weighed it. Draft another course anyway.</span>
              </label>
            </div>
          )}
          <label className="field">
            <span className="lbl">What do you want to learn?</span>
            <textarea className="textarea" style={{ minHeight: 84 }} name="course-request" rows={3} autoComplete="off" spellCheck data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={request} onChange={(e) => setRequest(e.target.value)} placeholder="e.g. Byzantine history from Constantine to 1453, mostly how the state survived so long" maxLength={2000} />
          </label>
          <label className="field">
            <span className="lbl">Books or material to build it on (optional)</span>
            <textarea className="textarea" style={{ minHeight: 84 }} name="course-material" rows={3} autoComplete="off" spellCheck data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={material} onChange={(e) => setMaterial(e.target.value)} placeholder="Titles, authors, editions, a lecture series, anything. e.g. Procopius, The Secret History; Judith Herrin, Byzantium" maxLength={4000} />
          </label>
          <div className="field">
            <span className="lbl">Depth: {depths[depth].hint}</span>
            <div className="seg">
              {Object.entries(depths).map(([k, d]) => (
                <button key={k} className={depth === k ? "on" : ""} onClick={() => { setDepth(k); play("tap"); }}>{d.label}</button>
              ))}
            </div>
          </div>
          <p className="lbl" style={{ margin: 0 }}>Compass builds the syllabus on what you named first and chooses the rest. Bethel keeps no books: get hold of the ones on the reading list yourself. When it writes lessons, Claude looks up old, public-domain books in free online libraries so its quotes are word for word.</p>
          {hasKey ? (
            <button className="btn" disabled={busy || request.trim().length < 2 || (crowded && !anyway)} onClick={draft}>Draw up the syllabus</button>
          ) : (
            <NeedsAgent />
          )}
        </>
      ) : (
        <>
          <div className="lbl" aria-live="polite">{busy ? "Compass is drawing… this takes a couple of minutes." : ""}</div>
          <div className="stream-box">{text ? <div className="prose" dangerouslySetInnerHTML={{ __html: html }} /> : <span className="typing"><i /><i /><i /></span>}</div>
        </>
      )}
      {err && <div className="note err">{err}</div>}
    </div>
  );
}
