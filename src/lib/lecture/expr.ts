/* Small sums inside a lecture's drawing commands, such as "450-260*sin(up)". Worked out here, never handed to
   JavaScript to run. Angles are in degrees. */

export type Values = Record<string, number>;
export type Expr = { at: (v: Values) => number; /** the names it depends on */ uses: string[] };

const FUNCTIONS: Record<string, (...a: number[]) => number> = {
  sin: (a) => Math.sin((a * Math.PI) / 180),
  cos: (a) => Math.cos((a * Math.PI) / 180),
  tan: (a) => Math.tan((a * Math.PI) / 180),
  asin: (a) => (Math.asin(a) * 180) / Math.PI,
  acos: (a) => (Math.acos(a) * 180) / Math.PI,
  atan: (a) => (Math.atan(a) * 180) / Math.PI,
  atan2: (y, x) => (Math.atan2(y, x) * 180) / Math.PI,
  sqrt: Math.sqrt,
  exp: Math.exp,
  ln: Math.log,
  abs: Math.abs,
  round: Math.round,
  min: Math.min,
  max: Math.max,
};
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);

/** Read a sum. Throws with what is wrong with it. */
export function parseExpr(text: string): Expr {
  const tokens = text.match(/\d+\.?\d*|\.\d+|[A-Za-z_]\w*|[-+*/^(),]|\S/g) || [];
  const uses = new Set<string>();
  let i = 0;
  let depth = 0;
  const bad = (why: string): never => {
    throw new Error(`"${text}" ${why}`);
  };
  const eat = (t: string) => (tokens[i] === t ? (i++, true) : false);
  type F = (v: Values) => number;

  function sum(): F {
    if (++depth > 40) bad("is nested too deeply");
    let a = product();
    while (tokens[i] === "+" || tokens[i] === "-") {
      const minus = tokens[i++] === "-";
      const [l, r] = [a, product()];
      a = minus ? (v) => l(v) - r(v) : (v) => l(v) + r(v);
    }
    depth--;
    return a;
  }
  function product(): F {
    let a = signed();
    while (tokens[i] === "*" || tokens[i] === "/") {
      const over = tokens[i++] === "/";
      const [l, r] = [a, signed()];
      a = over ? (v) => l(v) / r(v) : (v) => l(v) * r(v);
    }
    return a;
  }
  function signed(): F {
    if (++depth > 40) bad("is nested too deeply");
    let out: F;
    if (eat("-")) {
      const a = signed();
      out = (v) => -a(v);
    } else if (eat("+")) out = signed();
    else {
      const a = one();
      if (eat("^")) {
        const b = signed();
        out = (v) => a(v) ** b(v);
      } else out = a;
    }
    depth--;
    return out;
  }
  function one(): F {
    const t = tokens[i++];
    if (t === undefined) return bad("stops too soon");
    if (/^[\d.]/.test(t)) {
      const n = Number(t);
      return () => n;
    }
    if (t === "(") {
      const a = sum();
      if (!eat(")")) bad("has a bracket left open");
      return a;
    }
    if (!/^[A-Za-z_]/.test(t)) return bad(`has "${t}" where a number should be`);
    if (eat("(")) {
      if (!own(FUNCTIONS, t)) return bad(`uses ${t}(), which is not one of ${Object.keys(FUNCTIONS).join(", ")}`);
      const args = [sum()];
      while (eat(",")) args.push(sum());
      if (!eat(")")) bad("has a bracket left open");
      const f = FUNCTIONS[t];
      return (v) => f(...args.map((a) => a(v)));
    }
    if (t === "pi") return () => Math.PI;
    uses.add(t);
    return (v) => (own(v, t) ? v[t] : NaN);
  }

  const at = sum();
  if (i < tokens.length) bad(`has "${tokens[i]}" left over`);
  return { at, uses: [...uses] };
}
