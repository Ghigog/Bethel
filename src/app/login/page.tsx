"use client";
import { useState, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { Crest } from "@/components/Shell";
import { tr } from "@/lib/i18n";

function Form() {
  const params = useSearchParams();
  const [pw, setPw] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr(null);
    const r = await fetch("/api/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ password: pw }) });
    if (r.ok) {
      const next = params.get("next") || "/";
      location.href = next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } else {
      setErr((await r.json().catch(() => ({}))).error || tr("That didn't work."));
      setBusy(false);
    }
  }
  return (
    <form onSubmit={go} className="panel pad stack" style={{ width: "min(360px, 92vw)", alignItems: "center", textAlign: "center" }}>
      <Crest size={72} />
      <div className="title-l">{tr("The gates are closed")}</div>
      <p className="lbl" style={{ margin: 0 }}>{tr("Say the password and the porter will let you in.")}</p>
      <input className="input" type="password" autoFocus autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} aria-label={tr("Password")} style={{ width: "100%" }} />
      <button className="btn" disabled={busy || !pw}>{tr("Enter")}</button>
      {err && <div className="note err" style={{ width: "100%" }}>{err}</div>}
    </form>
  );
}

export default function Login() {
  return (
    <main style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 16 }}>
      <Suspense>
        <Form />
      </Suspense>
    </main>
  );
}
