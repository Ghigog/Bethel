"use client";
import { play } from "@/lib/client/sound";
import { tr } from "@/lib/i18n";

/** Ask the shell to check the agent again (after connecting or disconnecting). */
export function agentChanged() {
  window.dispatchEvent(new Event("gu-agent"));
}

/** Shake the alert on Settings, so the student sees where to connect an agent. */
export function nudgeAgent() {
  play("notyet");
  window.dispatchEvent(new Event("gu-agent-needed"));
}

/** Stands in for a button whose work needs an agent while none is connected. */
export function NeedsAgent({ className = "btn", style }: { className?: string; style?: React.CSSProperties }) {
  return (
    <button type="button" className={`${className} needs-agent`} style={style} onClick={nudgeAgent}>{tr("Requires an active agent")}</button>
  );
}

/** The red ! over Settings. */
export function AgentBadge({ shake }: { shake: boolean }) {
  return (
    <i className={`agent-badge ${shake ? "shake" : ""}`} role="status" aria-label={tr("No agent connected")}>!</i>
  );
}
