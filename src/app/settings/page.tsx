import { Room } from "@/components/Room";
import { Crest } from "@/components/Shell";
import { Appearance, ClaudeConnect, ModelPick, NameField, SignOut } from "@/components/SettingsPanels";
import { getSettings, MODELS } from "@/lib/server/settings";
import { connectProps } from "@/lib/server/connect";
import { authEnabled } from "@/lib/auth";
import { claudeReady } from "@/lib/server/claude";

export const dynamic = "force-dynamic";

export default function SettingsPage() {
  const s = getSettings();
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
            <span><b>No agent is connected.</b> Bethel needs one to draft courses, write lessons and exercises, and sit the Viva Voce. Connect Claude below. Reading and your progress work without it.</span>
          </div>
        )}
        <ClaudeConnect {...connectProps(true)} />
        <div className="dayhead">Model</div>
        <ModelPick models={MODELS} value={s.model} />
      </Section>
      <Section id="you" title="You">
        <NameField value={s.name} />
        <Appearance />
      </Section>
      <Section id="export" title="Export">
        <p className="lbl" style={{ margin: 0 }}>Download every course, lesson, Viva Voce and source as Markdown, ready for Obsidian.</p>
        <a className="btn alt" href="/api/export" download>Export vault (.zip)</a>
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
