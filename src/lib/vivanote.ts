/* Read back what the Examiner wrote in a Viva Voce note: the blind spot and the timing audit.
   The Examiner is the course's professor, whose name stands in the note (in older ones it says "Examiner").
   Works on notes the app wrote and on notes from the original Obsidian vault. Pure. */

export type VivaNote = { blindTitle: string | null; blindBody: string | null; timingAnswer: string | null; timingNote: string | null };

function section(md: string, heading: RegExp): string | null {
  const lines = md.split(/\r?\n/);
  const start = lines.findIndex((l) => heading.test(l));
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    if (/^#\s+\S/.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start + 1, end).join("\n").replace(/\n\s*---\s*$/g, "").trim();
}

export function parseVivaNote(md: string): VivaNote {
  const out: VivaNote = { blindTitle: null, blindBody: null, timingAnswer: null, timingNote: null };
  const blind = section(md, /^#\s+Blind Spot/i);
  if (blind) {
    const lines = blind.split(/\r?\n/).filter((l) => !/^\s*---\s*$/.test(l));
    const bold = lines.map((l) => l.match(/\*\*(.+?)\*\*/)).find(Boolean);
    out.blindTitle = bold ? bold[1].replace(/[.:]\s*$/, "").trim() : null;
    const body = lines
      .filter((l) => !/^\s*>\s*\[!/.test(l))
      .map((l) => l.replace(/^\s*>\s?/, ""))
      .join("\n")
      .trim();
    out.blindBody = body ? body.slice(0, 1500) : null;
  }
  const timing = section(md, /^#\s+Reflective Timing Audit/i);
  if (timing) {
    const note = timing.match(/==\s*\*\*[^*\n]*?'?s Note:?\*\*:?\s*([\s\S]*?)==/i);
    out.timingNote = note ? note[1].trim() : null;
    const answer = timing
      .split(/\r?\n/)
      .filter((l) => !/^\s*>/.test(l) && !/^\s*==\s*\*\*[^*\n]+\*\*/.test(l) && !/^\s*---\s*$/.test(l))
      .join("\n")
      .trim();
    out.timingAnswer = answer ? answer.slice(0, 1500) : null;
  }
  return out;
}
