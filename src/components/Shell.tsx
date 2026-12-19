"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { play, setSound, soundOn } from "@/lib/client/sound";
import { AgentBadge } from "./Agent";

const ROOMS = [
  { href: "/", label: "Study", key: "1", icon: <path d="M12 21V11M12 14c-4 0-6-3-6-6 4 0 6 3 6 6zM12 12c3 0 5-2 5-5-3 0-5 2-5 5z" /> },
  { href: "/library", label: "Library", key: "2", icon: <path d="M5 4h4v16H5zM10 6h4v14h-4zM15 5l4-1 2 15-4 1z" /> },
];

const FOCUS = /^\/(lesson|viva)\//;
const BARE = /^\/(login|welcome)/;

function active(path: string, href: string) {
  if (href === "/") return path === "/";
  if (href === "/library") return path.startsWith("/library") || path.startsWith("/new");
  return path.startsWith(href);
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const router = useRouter();
  const focus = FOCUS.test(path);
  const bare = BARE.test(path);
  const [agent, shake] = useAgent(path);
  // ripple on buttons
  useEffect(() => {
    const h = (e: PointerEvent) => {
      const b = (e.target as HTMLElement).closest(".btn,.send,.chip,.dk") as HTMLElement | null;
      if (!b || (b as HTMLButtonElement).disabled) return;
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;
      const sp = document.createElement("span");
      sp.className = "rip";
      sp.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      b.appendChild(sp);
      setTimeout(() => sp.remove(), 600);
    };
    document.addEventListener("pointerdown", h);
    return () => document.removeEventListener("pointerdown", h);
  }, []);

  // keys 1-2 walk between rooms, Escape leaves a focus room
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.closest("input,textarea,select,[contenteditable]") || e.metaKey || e.ctrlKey || e.altKey) return;
      const room = ROOMS.find((r) => r.key === e.key);
      if (room) {
        play("pop");
        router.push(room.href);
      } else if (e.key === "Escape" && focus) router.push("/");
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [router, focus]);

  if (bare)
    return (
      <>
        <div className="corner">
          <SoundToggle />
        </div>
        {children}
      </>
    );

  return (
    <div className={`app ${focus ? "focus" : ""}`}>
      <nav className="rail" aria-label="Rooms">
        <Link href="/" aria-label="Home" className="crest-link">
          <Crest />
        </Link>
        {ROOMS.map((r) => (
          <Link key={r.href} href={r.href} className={`dk ${active(path, r.href) ? "on" : ""}`} onClick={() => play("pop")}>
            <b>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{r.icon}</svg>
            </b>
            {r.label}
            <span className="kbd">{r.key}</span>
          </Link>
        ))}
        <div className="spacer" />
        <Link href="/new" className={`dk ${path.startsWith("/new") ? "on" : ""}`} onClick={() => play("pop")}>
          <b><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg></b>
          New course
        </Link>
        <Link href={agent ? "/settings" : "/settings#claude"} className={`dk ${path.startsWith("/settings") ? "on" : ""}`} onClick={() => play("pop")}>
          <b>{!agent && <AgentBadge shake={shake} />}<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg></b>
          Settings
        </Link>
      </nav>

      <div className="corner">
        {focus && (
          <Link href="/" className="round-btn" aria-label="Back to Study" onClick={() => play("whoosh")}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </Link>
        )}
        <Link href={agent ? "/settings" : "/settings#claude"} className="round-btn hide-desk" aria-label={agent ? "Settings" : "Settings: no agent connected"}>
          {!agent && <AgentBadge shake={shake} />}
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></svg>
        </Link>
        <SoundToggle />
      </div>

      <main className="stage">{children}</main>

      <nav className="dock" aria-label="Rooms">
        {ROOMS.map((r) => (
          <Link key={r.href} href={r.href} className={`dk ${active(path, r.href) ? "on" : ""}`} onClick={() => play("pop")}>
            <b>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{r.icon}</svg>
            </b>
            {r.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}

/**
 * Whether an agent is connected, checked on every room change, when the window comes back into focus,
 * and when Settings connects one. Also says when to shake the alert (a button that needs an agent was pressed).
 */
function useAgent(path: string): [boolean, boolean] {
  const [ready, setReady] = useState(true);
  const [shake, setShake] = useState(false);
  useEffect(() => {
    if (BARE.test(path)) return;
    let live = true;
    const check = () =>
      fetch("/api/agent")
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => live && d && setReady(!!d.ready))
        .catch(() => {});
    check();
    window.addEventListener("focus", check);
    window.addEventListener("gu-agent", check);
    return () => {
      live = false;
      window.removeEventListener("focus", check);
      window.removeEventListener("gu-agent", check);
    };
  }, [path]);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      setReady(false);
      setShake(false);
      requestAnimationFrame(() => setShake(true));
      clearTimeout(t);
      t = setTimeout(() => setShake(false), 700);
    };
    window.addEventListener("gu-agent-needed", go);
    return () => {
      window.removeEventListener("gu-agent-needed", go);
      clearTimeout(t);
    };
  }, []);
  return [ready, shake];
}

export function Crest({ size = 52 }: { size?: number }) {
  return (
    <svg className="crest" width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="crestg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8EDCF9" />
          <stop offset=".5" stopColor="#45B8E8" />
          <stop offset=".51" stopColor="#2AA3DA" />
          <stop offset="1" stopColor="#1F95CA" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="18" fill="url(#crestg)" stroke="#1C8EC2" />
      <path d="M14 28 32 18l18 10-18 10z" fill="#fff" />
      <path d="M21 32v9c0 3 5 6 11 6s11-3 11-6v-9l-11 6z" fill="#fff" opacity=".9" />
      <path d="M50 28v10" stroke="#FFE08A" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="50" cy="40" r="2.6" fill="#F2C94C" />
      <path d="M10 14q8-6 22-6" stroke="#fff" strokeWidth="3" strokeLinecap="round" fill="none" opacity=".55" />
    </svg>
  );
}

/** Speaker button. Pulses with a small hint when something tries to make a sound while sound is off. */
export function SoundToggle() {
  const [snd, setSnd] = useState(false);
  const [hint, setHint] = useState(false);
  useEffect(() => {
    setSnd(soundOn());
    const sync = () => setSnd(soundOn());
    let t: ReturnType<typeof setTimeout> | undefined;
    const nudge = () => {
      if (soundOn()) return;
      setHint(true);
      clearTimeout(t);
      t = setTimeout(() => setHint(false), 2600);
    };
    window.addEventListener("gu-sound", sync);
    window.addEventListener("gu-sound-hint", nudge);
    return () => {
      window.removeEventListener("gu-sound", sync);
      window.removeEventListener("gu-sound-hint", nudge);
      clearTimeout(t);
    };
  }, []);
  const toggle = () => {
    const on = !snd;
    setSound(on);
    setSnd(on);
    setHint(false);
    if (on) play("desk");
    window.dispatchEvent(new Event("gu-sound"));
  };
  return (
    <span className="snd-wrap">
      {hint && <span className="snd-hint" role="status">Sound is off. Tap to turn it on.</span>}
      <button type="button" className={`round-btn ${snd ? "on" : ""} ${hint ? "nudge" : ""}`} onClick={toggle} aria-pressed={snd} aria-label={snd ? "Sound on" : "Sound off"}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
          <path d="M4 9h4l5-4v14l-5-4H4z" />
          {snd ? <path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12" /> : <path d="M17 9l4 6M21 9l-4 6" />}
        </svg>
      </button>
    </span>
  );
}
