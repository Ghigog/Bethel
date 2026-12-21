/* Reading an answer while it is still being written. The Examiner's opening is one JSON object, and his marks are the
   first thing in it: each mark is picked out the moment its closing brace arrives, so it can go on the board at once. Pure. */

/** The whole items so far of the array under `key`, in JSON text that may stop anywhere. Never throws. */
export function itemsSoFar(text: string, key: string): unknown[] {
  const at = new RegExp(`"${key.replace(/[^\w]/g, "")}"\\s*:\\s*\\[`).exec(text);
  if (!at) return [];
  const out: unknown[] = [];
  let depth = 0; // braces and brackets open inside the array
  let start = -1;
  let inString = false;
  for (let i = at.index + at[0].length; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      if (c === "\\") i++;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === "{" || c === "[") {
      if (depth === 0) start = i;
      depth++;
    } else if (c === "}" || c === "]") {
      if (depth === 0) break; // the array itself has closed
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          out.push(JSON.parse(text.slice(start, i + 1)));
        } catch {
          /* not whole after all: leave it for the finished answer */
        }
        start = -1;
      }
    }
  }
  return out;
}
