import { renderMarkdown } from "@/lib/markdown";
import { listify, splitChallenge } from "@/lib/brief";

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
              <div className="kicker">Introductory anchor</div>
              <div className="brief-title">What you'll master</div>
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
              <div className="kicker">Grand Challenge{hours ? ` · about ${hours} h` : ""}</div>
              <div className="brief-title">{c.title || "To finish the module"}</div>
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
