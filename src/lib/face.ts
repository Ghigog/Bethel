import { COLOURS, type Face } from "./professor";

/* A professor's face as SVG: eyes, a nose, a mouth and a hat, and nothing else, in a box of 200 by 200. Every part is
   drawn from a fixed list and nothing in it comes from outside, so it can be set as HTML. */

const INK = "#2e2725";
const OUT = `stroke="${INK}" stroke-width="3.4" stroke-linejoin="round" stroke-linecap="round"`;

const HAT: Record<Face["hat"], (c: string) => string> = {
  straw: (c) => `<path d="M24 66c12-10 40-13 76-13s64 3 76 13c-10 11-40 13-76 13S34 77 24 66z" fill="#F2CF7A" ${OUT}/><path d="M60 60c0-32 14-46 40-46s40 14 40 46c-22 7-58 7-80 0z" fill="#F7DC93" ${OUT}/><path d="M60 60c22 7 58 7 80 0l-1-12c-24 6-54 6-78 0z" fill="${c}" ${OUT}/>`,
  top: (c) => `<path d="M64 66L58 8h84l-6 58z" fill="#3b3a45" ${OUT}/><path d="M62 50h76l-2 16H64z" fill="${c}" ${OUT}/><path d="M40 68q60-12 120 0q-4 9-14 9H54q-10 0-14-9z" fill="#3b3a45" ${OUT}/>`,
  mortar: (c) => `<path d="M66 46v26q34 12 68 0V46z" fill="${c}" ${OUT}/><path d="M22 40l78-26 78 26-78 26z" fill="${c}" ${OUT}/><path d="M100 40l52 12v24" fill="none" stroke="#2e2725" stroke-width="6" stroke-linecap="round"/><path d="M100 40l52 12v24" fill="none" stroke="#F0B93B" stroke-width="3" stroke-linecap="round"/><path d="M147 76h10l2 14h-14z" fill="#F0B93B" ${OUT} stroke-width="2.4"/>`,
  beret: (c) => `<path d="M42 62c-16-30 22-48 66-46 42 2 62 22 48 42-8 12-30 14-56 14s-50 2-58-10z" fill="${c}" ${OUT}/><path d="M104 16q0-9 7-11" fill="none" ${OUT} stroke-width="6"/><path d="M58 62q40 10 84-2" fill="none" ${OUT}/>`,
  felt: (c) => `<path d="M18 62c22 8 46 2 82 2s60 6 82-2c-6 18-40 18-82 18S24 80 18 62z" fill="#8a5a3c" ${OUT}/><path d="M58 66c0-28 6-50 24-50 8 0 12 6 18 6s10-6 18-6c18 0 24 22 24 50-26 5-58 5-84 0z" fill="#a06d49" ${OUT}/><path d="M58 66c26 5 58 5 84 0l-2-13c-24 5-56 5-80 0z" fill="${c}" ${OUT}/>`,
  pith: (c) => `<path d="M20 72c10-6 24-10 36-12h88c12 2 26 6 36 12-20 6-50 6-80 6s-60 0-80-6z" fill="#efe3c4" ${OUT}/><path d="M52 62c0-32 20-46 48-46s48 14 48 46c-26 7-70 7-96 0z" fill="#f8efd8" ${OUT}/><path d="M52 62c26 7 70 7 96 0l-1-10c-26 6-68 6-94 0z" fill="${c}" ${OUT}/><circle cx="100" cy="15" r="5" fill="${c}" ${OUT}/>`,
  wool: (c) => `<path d="M54 66c0-34 18-48 46-48s46 14 46 48z" fill="${c}" ${OUT}/><path d="M76 24q-8 16-8 34M100 19v38M124 24q8 16 8 34" fill="none" stroke="#fff" stroke-width="3" opacity=".6"/><rect x="48" y="56" width="104" height="20" rx="10" fill="#fff" ${OUT}/><circle cx="100" cy="13" r="10" fill="#fff" ${OUT}/>`,
  pointed: (c) => `<path d="M58 66C74 48 78 20 112 2c4 6 14 8 24 14-10 2-14 6-14 12 4 14 10 26 20 38-24 7-60 7-84 0z" fill="${c}" ${OUT}/><path d="M22 68c24-10 50-10 78-10s54 0 78 10c-14 11-48 11-78 11s-64 0-78-11z" fill="${c}" ${OUT}/><path d="M62 60q38 9 76 0" fill="none" stroke="#F0B93B" stroke-width="6" stroke-linecap="round"/>`,
};
type EyeSet = { r: number; brow: string; w: number; lid?: boolean; ring?: number; monocle?: boolean };
const EYE: Record<Face["eyes"], EyeSet> = {
  wide: { r: 17, brow: "M62 88q15-9 30 0M108 88q15-9 30 0", w: 3.4 },
  stern: { r: 14, brow: "M62 84l30 8M138 84l-30 8", w: 7 },
  sleepy: { r: 15, brow: "", w: 3.4, lid: true },
  glasses: { r: 12, brow: "M66 84q12-5 22-1M112 80q12-8 22 0", w: 5, ring: 21 },
  monocle: { r: 15, brow: "M62 90q14-6 30-1M106 82q16-12 32-1", w: 5, monocle: true },
};
const NOSE: Record<Face["nose"], string> = {
  button: `<path d="M92 134q8 9 16 0" fill="none" ${OUT}/>`,
  long: `<path d="M102 116q-3 12-12 20 6 6 14 3" fill="none" ${OUT}/>`,
  round: `<ellipse cx="100" cy="132" rx="11" ry="9" fill="#ef8f78" ${OUT}/>`,
  hook: `<path d="M96 114q20 6 14 20-6 6-14 2" fill="none" ${OUT}/>`,
  broad: `<path d="M84 136q0-9 8-8 8-8 16 0 8-1 8 8" fill="none" ${OUT}/>`,
};
const MOUTH: Record<Face["mouth"], { w: number; c: number; y: number; top?: string; under?: string }> = {
  smile: { w: 27, c: 13, y: 157 },
  line: { w: 21, c: 1, y: 157 },
  moustache: { w: 17, c: 4, y: 160, top: `<path d="M100 146c-10-7-24-3-36 7 14 6 28 6 36-1 8 7 22 7 36 1-12-10-26-14-36-7z" fill="#c9cdd2" ${OUT}/>` },
  beard: { w: 20, c: 7, y: 157, under: `<path d="M58 140c10 8 26 2 42 2s32 6 42-2c2 30-16 56-42 56s-44-26-42-56z" fill="#4b4246" ${OUT}/>` },
};

/** The mouth, `open` from 0 to 1. */
export function mouthPath(f: Pick<Face, "mouth">, open: number): string {
  const m = MOUTH[f.mouth];
  const w = m.w * (1 - 0.18 * open);
  const n = (x: number) => Math.round(x * 10) / 10;
  return `M${n(100 - w)} ${m.y}Q100 ${n(m.y + m.c * (1 - 0.5 * open))} ${n(100 + w)} ${m.y}Q100 ${n(m.y + m.c + open * 30)} ${n(100 - w)} ${m.y}z`;
}

/** What goes inside the <svg>. */
export function drawFace(f: Face): string {
  const e = EYE[f.eyes];
  const m = MOUTH[f.mouth];
  const c = COLOURS[f.colour];
  const eye = (x: number) =>
    `<circle cx="${x}" cy="107" r="${e.ring || e.r}" fill="#fff" ${OUT}/><g class="pupil"><circle cx="${x}" cy="107" r="6.5" fill="${INK}"/><circle cx="${x + 2}" cy="104.5" r="2" fill="#fff"/></g>` +
    (e.lid ? `<path d="M${x - e.r} 107a${e.r} ${e.r} 0 0 1 ${2 * e.r} 0q-${e.r} -6 -${2 * e.r} 0z" fill="${c}" ${OUT}/>` : "");
  return [
    m.under,
    `<g class="eyes">${eye(77)}${eye(123)}`,
    e.ring && `<path d="M98 105q2-2 4 0" fill="none" ${OUT}/>`,
    e.monocle && `<circle cx="123" cy="107" r="20" fill="none" stroke="#F0B93B" stroke-width="4"/><path d="M142 112q8 20 2 40" fill="none" stroke="#F0B93B" stroke-width="2.4"/>`,
    "</g>",
    e.brow && `<path d="${e.brow}" fill="none" stroke="${INK}" stroke-width="${e.w}" stroke-linecap="round"/>`,
    NOSE[f.nose],
    `<path class="mouth" fill="#8a3540" ${OUT} d="${mouthPath(f, 0)}"/>`,
    m.top,
    HAT[f.hat](c),
  ]
    .filter(Boolean)
    .join("");
}

/** Turn the eyes (each way from -1 to 1), open the mouth (0 to 1) and shut the eyes of a face that is on the page. */
export function pose(svg: Element, f: Face, [x, y]: [number, number], open: number, blink: boolean) {
  const e = EYE[f.eyes];
  const reach = e.ring ? 11 : e.r - 8.5;
  const far = Math.max(1, Math.hypot(x, y));
  const set = (el: Element | null, name: string, to: string) => void (el && el.getAttribute(name) !== to && el.setAttribute(name, to));
  svg.querySelectorAll(".pupil").forEach((p) => set(p, "transform", `translate(${((x / far) * reach).toFixed(1)} ${((y / far) * reach + (e.lid ? 2 : 0)).toFixed(1)})`));
  set(svg.querySelector(".mouth"), "d", mouthPath(f, open));
  set(svg.querySelector(".eyes"), "transform", blink ? "translate(0 96.3) scale(1 .1)" : "");
}
