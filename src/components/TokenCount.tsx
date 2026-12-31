import { type LessonTokens, shortCount, stepName } from "@/lib/tokens";
import { tr } from "@/lib/i18n";

/** What a lesson has used of Claude so far, folded away at its foot. */
export function TokenCount({ tokens }: { tokens: LessonTokens | null }) {
  if (!tokens) return null;
  return (
    <details className="tokens">
      <summary>{tr("Claude tokens for this lesson: {shortCount}", { shortCount: shortCount(tokens.total) })}</summary>
      <table>
        <thead>
          <tr><th>{tr("Step")}</th><th>{tr("Read")}</th><th>{tr("Reread")}</th><th>{tr("Written")}</th></tr>
        </thead>
        <tbody>
          {tokens.steps.map((s) => (
            <tr key={s.step}><td>{stepName(s.step)}</td><td>{shortCount(s.fresh)}</td><td>{shortCount(s.again)}</td><td>{shortCount(s.written)}</td></tr>
          ))}
        </tbody>
      </table>
      <p>{tr("Reread is text Claude kept from an earlier request and read again, which costs much less. Written includes its thinking.")}</p>
    </details>
  );
}
