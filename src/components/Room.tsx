import { COURSE_ICONS } from "./mascot-art";
import { FoldingRoom } from "./FoldingRoom";
import { Hinge } from "./Hinge";

const SETS: Record<string, string[]> = {
  desk: ["✉", "✦", "π", "∑", "Aa", "◎", "✎", "¶"],
  library: ["❦", "¶", "Aa", "✦", "§", "α", "✎", "∞"],
  reader: ["¶", "Aa", "§", "✎", "α", "β", "✦", "?"],
  viva: ["?", "!", "✦", "Ω", "α", "∴", "✎", "¶"],
  week: ["☾", "✦", "☉", "✧", "∘", "★", "✦", "☾"],
  study: ["❀", "✦", "☀", "❦", "✿", "★", "✦", "♣"],
  draft: ["△", "◯", "□", "⌒", "√", "π", "∠", "⊥"],
  settings: ["⚙", "✦", "Aa", "◎", "✎", "¶", "∘", "✧"],
};

export function Doodles({ set = "desk" }: { set?: string }) {
  const g = SETS[set] || SETS.desk;
  const all = g.concat(g);
  return (
    <div className="doodles" aria-hidden="true">
      {all.map((c, i) => (
        <span
          key={i}
          style={
            {
              left: `${(i * 37 + 7) % 92}%`,
              top: `${(i * 53 + 5) % 88}%`,
              fontSize: `${14 + ((i * 7) % 20)}px`,
              "--t": `${9 + (i % 5) * 2}s`,
              "--d": `${-i}s`,
              "--mx": `${(i % 2 ? 1 : -1) * (8 + (i % 10))}px`,
              "--my": `${((i % 3) - 1) * 16}px`,
              "--r0": `${-10 + i * 3}deg`,
              "--r1": `${10 - i * 2}deg`,
            } as React.CSSProperties
          }
        >
          {c}
        </span>
      ))}
    </div>
  );
}

/** A campus room: the status screen on top, a hinge, and the touch screen below.
    On desktop the two screens sit side by side. */
export function Room({
  name,
  doodles,
  top,
  children,
  blueprint = false,
  wide = true,
  roomy = false,
  quiet = false,
  folded,
}: {
  name: string;
  doodles?: string;
  top: React.ReactNode;
  children: React.ReactNode;
  blueprint?: boolean;
  wide?: boolean;
  /** a wider column, for rooms where the student writes at length */
  roomy?: boolean;
  /** leave the room's name off the status screen (it stays as the section's label) */
  quiet?: boolean;
  /** give the status screen a button that folds it away, starting folded or open; left out, it has none */
  folded?: boolean;
}) {
  const status = (
    <>
      <Doodles set={doodles} />
      {!quiet && <div className="room-name">{name}</div>}
      {top}
    </>
  );
  const touch = (
    <>
      <Hinge />
      <div className="bot">{wide ? <div className={`wide-col ${roomy ? "roomy" : ""}`}>{children}</div> : children}</div>
    </>
  );
  if (folded !== undefined) return <FoldingRoom name={name} folded={folded} top={status}>{touch}</FoldingRoom>;
  return (
    <section className="room" aria-label={name}>
      <div className={`top ${blueprint ? "blueprint" : ""}`}>
        {status}
      </div>
      {touch}
    </section>
  );
}

export function CourseCover({ color, icon, size = 52 }: { color: string; icon: string; size?: number }) {
  return (
    <div className="cover" style={{ width: size, height: size, background: `linear-gradient(180deg, ${color}, ${shade(color)})` }}>
      <svg width={size * 0.54} height={size * 0.54} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" dangerouslySetInnerHTML={{ __html: COURSE_ICONS[icon] || COURSE_ICONS.book }} />
    </div>
  );
}

export function shade(hex: string, amt = -28): string {
  const n = parseInt(hex.slice(1), 16);
  const c = (v: number) => Math.max(0, Math.min(255, v + amt));
  return `#${((c(n >> 16) << 16) | (c((n >> 8) & 255) << 8) | c(n & 255)).toString(16).padStart(6, "0")}`;
}
