import Link from "next/link";
import { Room } from "@/components/Room";
import { Crest } from "@/components/Shell";
import { Appearance, ClaudeConnect, LanguageField, NameField, PlaceField, SignOut } from "@/components/SettingsPanels";
import { getSettings } from "@/lib/server/settings";
import { connectProps } from "@/lib/server/connect";
import { openReports } from "@/lib/server/reports";
import { authEnabled } from "@/lib/auth";
import { claudeReady } from "@/lib/server/claude";
import { tr } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const s = getSettings();
  const waiting = openReports();
  return (
    <Room
      name={tr("Settings")}
      doodles="settings"
      top={
        <div className="row">
          <Crest size={64} />
          <div className="grow">
            <div className="title-l">{tr("Your university")}</div>
            <div className="lbl">{tr("Everything lives on your own server. Your vault stays plain Markdown.")}</div>
          </div>
        </div>
      }
    >
      <Section id="claude" title="Claude">
        {!claudeReady() && (
          <div className="note err agent-alert" role="alert">
            <i className="agent-badge">!</i>
            <b>{tr("No agent is connected")}</b>
          </div>
        )}
        <ClaudeConnect {...connectProps(true)} />
      </Section>
      <Section id="you" title={tr("You")}>
        <NameField value={s.name} />
        <PlaceField value={s.place} />
        <LanguageField value={s.language} />
        <Appearance />
      </Section>
      <Section id="times" title={tr("Times")}>
        <p className="lbl" style={{ margin: 0 }}>{tr("How long each part of your lessons really takes, counted while you work.")}</p>
        <Link className="btn alt" href="/times">{tr("See the times")}</Link>
      </Section>
      <Section id="export" title={tr("Export")}>
        <p className="lbl" style={{ margin: 0 }}>{tr("Download every course, lesson, Viva Voce and source as Markdown, ready for Obsidian.")}</p>
        <a className="btn alt" href="/api/export" download>{tr("Export vault (.zip)")}</a>
      </Section>
      <Section id="reports" title={tr("Reported problems")}>
        <p className="lbl" style={{ margin: 0 }}>{tr("What people send with the flag, Report a problem. Kept on this server, and never shown to Claude.")}</p>
        <Link className="btn alt" href="/reports">{waiting ? tr("Read reports ({waiting} to look at)", { waiting }) : tr("Read reports")}</Link>
      </Section>
      {authEnabled() && <SignOut />}
    </Room>
  );
}

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="panel pad stack" style={{ scrollMarginTop: 16 }}>
      <b style={{ fontSize: 17 }}>{title}</b>
      {children}
    </section>
  );
}
