import { renderMarkdown } from "@/lib/markdown";
import { listify, splitChallenge } from "@/lib/brief";
import { tr } from "@/lib/i18n";

const html = (md: string) => ({ __html: renderMarkdown(listify(md)) });

/** The two fold: the anchor starts open, the Grand Challenge starts closed because it is met in the module's last lesson. */
export function ModuleBrief({ anchor, challenge, hours }: { anchor: string; challenge: string; hours?: number | null }) {
  const c = challenge ? splitChallenge(challenge) : null;
  return (
    <div className="brief">
      {anchor && (
        <details className="brief-card anchor enter" open>
          <summary className="brief-head">
            <span className="brief-badge" aria-hidden>⚓</span>
            <div>
              <div className="kicker">{tr("Introductory anchor")}</div>
              <div className="brief-title">{tr("What you'll master")}</div>
            </div>
          </summary>
          <div className="prose brief-body" dangerouslySetInnerHTML={html(anchor)} />
        </details>
      )}
      {c && (
        <details className="brief-card challenge enter" style={{ "--sd": ".08s" } as React.CSSProperties}>
          <summary className="brief-head">
            <span className="brief-badge" aria-hidden>⚑</span>
            <div>
              <div className="kicker">{tr("Grand Challenge")}{hours ? tr(" · about {hours} h", { hours }) : ""}</div>
              <div className="brief-title">{c.title || tr("To finish the module")}</div>
            </div>
          </summary>
          {c.body && <div className="prose brief-body" dangerouslySetInnerHTML={html(c.body)} />}
          {c.pass && (
            <div className="brief-pass">
              <span className="brief-seal" aria-hidden>✓</span>
              <div className="prose" dangerouslySetInnerHTML={html(c.pass)} />
            </div>
          )}
        </details>
      )}
    </div>
  );
}

/** What to get hold of for the module, folded like its anchor and Grand Challenge. Starts closed: the list can be long. */
export function ApparatusBrief({ md }: { md: string }) {
  return (
    <details className="brief-card apparatus enter" style={{ "--sd": ".16s" } as React.CSSProperties}>
      <summary className="brief-head">
        <span className="brief-badge" aria-hidden>
          <svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M9 3h6M10 3v6.2L4.9 18a2 2 0 0 0 1.7 3h10.8a2 2 0 0 0 1.7-3L14 9.2V3" />
            <path d="M7.4 14.5h9.2" />
          </svg>
        </span>
        <div>
          <div className="kicker">{tr("Apparatus")}</div>
          <div className="brief-title">{tr("What you'll need")}</div>
        </div>
      </summary>
      <div className="prose brief-body" dangerouslySetInnerHTML={{ __html: renderMarkdown(md) }} />
    </details>
  );
}
