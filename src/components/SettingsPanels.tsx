"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/client/api";
import { play, setSound, soundOn } from "@/lib/client/sound";
import { type Language, LANGUAGES } from "@/lib/language";
import { agentChanged } from "./Agent";
import { tr } from "@/lib/i18n";

export function ClaudeSetup({ status, hint, fromEnv, onDone }: { status: boolean; hint?: string | null; fromEnv?: boolean; onDone?: () => void }) {
  const router = useRouter();
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(status ? hint || "connected" : null);

  async function test() {
    setBusy(true);
    setErr(null);
    try {
      const r = await api<{ hint: string }>("/api/settings/key", "POST", { key });
      setOk(r.hint);
      setKey("");
      play("correct");
      onDone?.();
      agentChanged();
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
      play("notyet");
    } finally {
      setBusy(false);
    }
  }

  if (ok)
    return (
      <div className="stack">
        <div className="note" style={{ borderColor: "#9ed9b5", background: "var(--green-soft)" }}>
          <b style={{ color: "var(--green)" }}>{tr("Claude is connected.")}</b> {fromEnv ? tr("The key comes from the server's environment.") : tr("Key {ok}.", { ok })}
        </div>
        {!fromEnv && (
          <button
            className="btn small alt grey"
            style={{ alignSelf: "flex-start" }}
            onClick={async () => {
              await api("/api/settings/key", "DELETE");
              setOk(null);
              agentChanged();
      router.refresh();
            }}
          >{tr("Remove key")}</button>
        )}
      </div>
    );

  return (
    <div className="stack">
      <ol className="stack" style={{ margin: 0, paddingLeft: 20, gap: 6 }}>
        <li>{tr("Open the")}{" "}<a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noreferrer" style={{ color: "var(--blue)", fontWeight: 700 }}>Claude Console</a>{" "}{tr("and sign in. It's separate from your claude.ai account, and API use is billed there.")}</li>
        <li>{tr("Choose")}{" "}<b>{tr("Create Key")}</b>{tr(", name it \"Bethel\", and copy it.")}</li>
        <li>{tr("Paste it here. I test it with a tiny request, then store it on your own server. It's never shown again.")}</li>
      </ol>
      <div className="row">
        <input className="input grow secret" type="text" name="claude-api-key" autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={key} onChange={(e) => setKey(e.target.value)} placeholder="sk-ant-…" aria-label={tr("Claude API key")} />
        <button className="btn" style={{ width: "auto", padding: "0 18px" }} disabled={busy || key.trim().length < 20} onClick={test}>{busy ? tr("Testing…") : tr("Connect")}</button>
      </div>
      {err && <div className="note err">{err}</div>}
    </div>
  );
}

export function Appearance() {
  const [theme, setTheme] = useState("light");
  const [sound, setS] = useState(false);
  useEffect(() => {
    setTheme(localStorage.getItem("gu.theme") || "light");
    setS(soundOn());
  }, []);
  function pickTheme(t: string) {
    setTheme(t);
    localStorage.setItem("gu.theme", t);
    const dark = t === "dark" || (t === "system" && matchMedia("(prefers-color-scheme: dark)").matches);
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    play("tap");
  }
  return (
    <div className="stack">
      <div className="field">
        <span className="lbl">{tr("Theme")}</span>
        <div className="seg">
          {[["light", tr("Light")], ["dark", tr("Dark")], ["system", tr("Match system")]].map(([k, l]) => (
            <button key={k} className={theme === k ? "on" : ""} onClick={() => pickTheme(k)}>{l}</button>
          ))}
        </div>
      </div>
      <div className="field">
        <span className="lbl">{tr("Sound")}</span>
        <div className="seg">
          {[[false, tr("Off")], [true, tr("On")]].map(([k, l]) => (
            <button
              key={String(k)}
              className={sound === k ? "on" : ""}
              onClick={() => {
                setSound(k as boolean);
                setS(k as boolean);
                if (k) play("pop");
                window.dispatchEvent(new Event("gu-sound"));
              }}
            >
              {l as string}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

export function NameField({ value }: { value: string }) {
  const [v, setV] = useState(value);
  return (
    <label className="field">
      <span className="lbl">{tr("What should the porter call you?")}</span>
      <input className="input" name="display-name" autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={v} maxLength={40} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() && api("/api/settings", "POST", { name: v })} />
    </label>
  );
}

/** Where the student lives. Saved when they leave the field; an empty field is a fair answer. */
export function PlaceField({ value }: { value: string }) {
  const [v, setV] = useState(value);
  const [saved, setSaved] = useState(value);
  const [err, setErr] = useState<string | null>(null);

  async function save() {
    if (v.trim() === saved) return;
    setErr(null);
    try {
      const r = await api<{ settings: { place: string } }>("/api/settings", "POST", { place: v });
      setV(r.settings.place);
      setSaved(r.settings.place);
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  return (
    <label className="field">
      <span className="lbl">{tr("Where do you live?")}</span>
      <input className="input" name="place" autoComplete="off" autoCorrect="off" spellCheck={false} value={v} maxLength={80} placeholder={tr("City and country")} onChange={(e) => setV(e.target.value)} onBlur={save} />
      <span className="lbl">{tr("New lessons use it for your seasons, sun, climate and materials.")}</span>
      {err && <span className="note err">{err}</span>}
    </label>
  );
}

/** What Bethel teaches in. Saved as it is picked. */
export function LanguageField({ value }: { value: Language }) {
  const [v, setV] = useState(value);
  const [err, setErr] = useState<string | null>(null);

  async function pick(next: Language) {
    const before = v;
    setV(next);
    setErr(null);
    try {
      await api("/api/settings", "POST", { language: next });
      // every word on the page changes with it
      location.reload();
    } catch (e) {
      setV(before);
      setErr((e as Error).message);
    }
  }

  return (
    <label className="field">
      <span className="lbl">{tr("What language should Bethel use?")}</span>
      <select className="input" name="language" value={v} onChange={(e) => pick(e.target.value as Language)}>
        {Object.entries(LANGUAGES).map(([id, l]) => <option key={id} value={id} lang={id}>{l.name}</option>)}
      </select>
      <span className="lbl">{tr("For the menus, new courses, lessons and Vivas, and your professors’ voices. Lessons already written stay as they are.")}</span>
      {err && <span className="note err">{err}</span>}
    </label>
  );
}

type CliState = { installed: boolean; loggedIn: boolean; account?: string; version?: string; message?: string };

/** Choose how the app talks to Claude: the signed-in Claude Code CLI (your plan) or an API key. */
export function ClaudeConnect({ provider, cli, apiStatus, hint, fromEnv, tokenHint }: { provider: "cli" | "api"; cli: CliState; apiStatus: boolean; hint?: string | null; fromEnv?: boolean; tokenHint?: string | null }) {
  const router = useRouter();
  const [p, setP] = useState(provider);
  const [s, setS] = useState(cli);
  const [waiting, setWaiting] = useState(false);
  const [token, setToken] = useState(tokenHint);
  useEffect(() => setS(cli), [cli]);
  useEffect(() => setToken(tokenHint), [tokenHint]);

  function tokenChanged(r: { cli: CliState; tokenHint: string | null }) {
    setS(r.cli);
    setToken(r.tokenHint);
    agentChanged();
    router.refresh();
  }

  async function pick(next: "cli" | "api") {
    setP(next);
    play("tap");
    await api("/api/settings", "POST", { provider: next });
    agentChanged();
      router.refresh();
  }

  // Open Claude Code's sign-in in the browser, then watch for it to finish.
  async function signIn() {
    setWaiting(true);
    play("tap");
    await api("/api/settings/claude", "POST").catch(() => {});
    for (let i = 0; i < 60; i++) {
      await new Promise((r) => setTimeout(r, 3000));
      const r = await api<{ cli: CliState }>("/api/settings/claude", "GET").catch(() => null);
      if (r?.cli.loggedIn) {
        setS(r.cli);
        play("correct");
        agentChanged();
      router.refresh();
        break;
      }
    }
    setWaiting(false);
  }

  return (
    <div className="stack">
      <div className="seg">
        <button className={p === "api" ? "on" : ""} onClick={() => pick("api")}>{tr("API key")}</button>
        <button className={p === "cli" ? "on" : ""} onClick={() => pick("cli")}>{tr("Claude Code on this computer")}</button>
      </div>
      {p === "api" ? (
        <ClaudeSetup status={apiStatus} hint={hint} fromEnv={fromEnv} onDone={() => { agentChanged(); router.refresh(); }} />
      ) : s.loggedIn ? (
        <div className="stack">
          <div className="note" style={{ borderColor: "#9ed9b5", background: "var(--green-soft)" }}>
            <b style={{ color: "var(--green)" }}>{tr("Claude Code is connected.")}</b>{" "}{tr("Courses, lectures and examinations run on your Claude plan{which}. No API key needed.", { which: token ? tr(" (the token you pasted, ending {token})", { token }) : s.account && s.account !== "oauth_token" ? ` (${s.account})` : "" })}</div>
          <PlanToken saved={!!token} onChange={tokenChanged} />
        </div>
      ) : s.installed ? (
        <div className="stack">
          <button className="btn" disabled={waiting} onClick={signIn}>{waiting ? tr("Finish signing in in your browser…") : tr("Sign in to Claude Code")}</button>
          <p className="lbl" style={{ margin: 0 }}>{tr("Opens Claude's sign-in page. Use the account you use with Claude Code, and this page picks it up by itself.")}</p>
          <PlanToken open saved={!!token} onChange={tokenChanged} />
        </div>
      ) : (
        <div className="stack">
          <div className="note">{tr("Claude Code isn't installed on the computer running this app. In a terminal, run")}{" "}<code>npm install -g @anthropic-ai/claude-code</code>{tr(", then come back.")}{s.message ? <div className="lbl" style={{ marginTop: 6 }}>{s.message}</div> : null}
          </div>
          <button
            className="btn small alt"
            style={{ alignSelf: "flex-start" }}
            onClick={async () => {
              const r = await api<{ cli: CliState }>("/api/settings/claude", "GET");
              setS(r.cli);
              play(r.cli.loggedIn ? "correct" : "notyet");
              if (r.cli.loggedIn) agentChanged();
      router.refresh();
            }}
          >{tr("Check again")}</button>
        </div>
      )}
    </div>
  );
}

/** Paste a Claude plan token for Claude Code to use, in place of the sign-in on the server. */
function PlanToken({ saved, open: startOpen = false, onChange }: { saved: boolean; open?: boolean; onChange: (r: { cli: CliState; tokenHint: string | null }) => void }) {
  const [open, setOpen] = useState(startOpen);
  const [value, setValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  async function send(method: "POST" | "DELETE") {
    setBusy(true);
    setErr(null);
    setNote(null);
    try {
      const r = await api<{ cli: CliState; tokenHint: string | null; note?: string }>("/api/settings/token", method, method === "POST" ? { token: value } : undefined);
      setValue("");
      setOpen(false);
      setNote(r.note ? tr("The token is saved. {note}", { note: r.note }) : null);
      play(method === "POST" ? "correct" : "tap");
      onChange(r);
    } catch (e) {
      setErr((e as Error).message);
      play("notyet");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="stack">
      {open ? (
        <>
          <p className="lbl" style={{ margin: 0 }}>{tr("In a terminal on your own computer, run")}{" "}<code>claude setup-token</code>{tr(", sign in with the plan you want to use, and paste the token here. I test it with a tiny request, then store it on your own server. It's never shown again.")}</p>
          <div className="row">
            <input className="input grow secret" type="text" name="claude-plan-token" autoComplete="off" autoCorrect="off" spellCheck={false} data-1p-ignore="true" data-lpignore="true" data-bwignore="true" data-form-type="other" value={value} onChange={(e) => setValue(e.target.value)} placeholder="sk-ant-oat…" aria-label={tr("Claude plan token")} />
            <button className="btn" style={{ width: "auto", padding: "0 18px" }} disabled={busy || value.trim().length < 20} onClick={() => send("POST")}>{busy ? tr("Testing…") : tr("Connect")}</button>
          </div>
        </>
      ) : (
        <div className="row">
          <button className="btn small alt" disabled={busy} onClick={() => setOpen(true)}>{tr("Change plan token")}</button>
          {saved && <button className="btn small alt grey" disabled={busy} onClick={() => send("DELETE")}>{tr("Remove token")}</button>}
        </div>
      )}
      {note && <div className="note">{note}</div>}
      {err && <div className="note err">{err}</div>}
    </div>
  );
}

export function SignOut() {
  return (
    <button
      className="btn alt grey"
      onClick={async () => {
        await api("/api/logout");
        location.href = "/login";
      }}
    >{tr("Sign out")}</button>
  );
}
