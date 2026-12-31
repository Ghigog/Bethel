import Link from "next/link";
import { Room } from "@/components/Room";
import { Crest } from "@/components/Shell";
import { Appearance, ClaudeConnect, LanguageField, NameField, PlaceField, SignOut } from "@/components/SettingsPanels";
import { getSettings } from "@/lib/server/settings";
import { connectProps } from "@/lib/server/connect";
import { openReports } from "@/lib/server/reports";
import { authEnabled } from "@/lib/auth";
import { claudeReady } from "@/lib/server/claude";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const s = getSettings();
  const waiting = openReports();
  return (
    <Room
      name="Settings"
      doodles="settings"
      top={
        <div className="row">
          <Crest size={64} />
          <div className="grow">
            <div className="title-l">Your university</div>
            <div className="lbl">Everything lives on your own server. Your vault stays plain Markdown.</div>
          </div>
        </div>
      }
    >
      <Section id="claude" title="Claude">
        {!claudeReady() && (
          <div className="note err agent-alert" role="alert">
            <i className="agent-badge">!</i>
            <b>No agent is connected</b>
          </div>
        )}
        <ClaudeConnect {...connectProps(true)} />
      </Section>
      <Section id="you" title="You">
        <NameField value={s.name} />
        <PlaceField value={s.place} />
        <LanguageField value={s.language} />
        <Appearance />
      </Section>
      <Section id="times" title="Times">
        <p className="lbl" style={{ margin: 0 }}>How long each part of your lessons really takes, counted while you work.</p>
        <Link className="btn alt" href="/times">See the times</Link>
      </Section>
      <Section id="export" title="Export">
        <p className="lbl" style={{ margin: 0 }}>Download every course, lesson, Viva Voce and source as Markdown, ready for Obsidian.</p>
        <a className="btn alt" href="/api/export" download>Export vault (.zip)</a>
      </Section>
      <Section id="reports" title="Reported problems">
        <p className="lbl" style={{ margin: 0 }}>What people send with the flag, Report a problem. Kept on this server, and never shown to Claude.</p>
        <Link className="btn alt" href="/reports">{waiting ? `Read reports (${waiting} to look at)` : "Read reports"}</Link>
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
