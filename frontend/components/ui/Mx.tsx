import { Fragment, type ReactNode } from "react";

/**
 * Typesets a formula written in plain notation (R_s, α_s^R, m_{s′}^G, Σ_{g∈G_s}, w_τ(g)) with real
 * subscripts and superscripts in a maths face. The evaluation service and the content files keep the
 * plain strings; this is the single place that turns them into standard notation.
 *
 * `prose` leaves ordinary text alone and typesets only the symbols that carry a sub/superscript,
 * so it is safe on sentences and titles.
 */
const SCRIPTED = /(?<![A-Za-z])([A-Za-zα-ωΑ-Ωτ]['′]?|\))((?:[_^](?:\{[^{}]*\}|[A-Za-z0-9τ]+['′]?(?:\([a-z]\))?))+)/g;
const PART = /([_^])(\{[^{}]*\}|[A-Za-z0-9τ]+['′]?(?:\([a-z]\))?)/g;
const LETTERS = /(?<![A-Za-z])([A-Za-z]|[A-Z]{2})(?![A-Za-z])/g;
const clean = (text: string) => text.replace(/ₛ/g, "_s").replace(/ₐ/g, "_a").replace(/'/g, "′");

function italics(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0, i = 0;
  for (const m of text.matchAll(LETTERS)) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(<i key={`${key}-${i++}`}>{m[0]}</i>);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

function render(text: string, prose: boolean, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let last = 0, n = 0;
  for (const m of text.matchAll(SCRIPTED)) {
    const before = text.slice(last, m.index);
    if (before) out.push(<Fragment key={`${key}t${n}`}>{prose ? before : italics(before, `${key}t${n}`)}</Fragment>);
    let sub: ReactNode = null, sup: ReactNode = null;
    for (const part of m[2].matchAll(PART)) {
      const inner = render(part[2].replace(/^\{|\}$/g, ""), false, `${key}s${n}${part[1]}`);
      if (part[1] === "_") sub = inner; else sup = inner;
    }
    const base = /[A-Za-z]/.test(m[1][0]) ? <i>{m[1]}</i> : m[1];
    const symbol = <>{base}{sub && sup ? <span className="mx-ss"><span>{sup}</span><span>{sub}</span></span> : sub ? <sub>{sub}</sub> : <sup>{sup}</sup>}</>;
    out.push(prose ? <span key={`${key}m${n}`} className="mx">{symbol}</span> : <Fragment key={`${key}m${n}`}>{symbol}</Fragment>);
    last = m.index + m[0].length; n += 1;
  }
  const rest = text.slice(last);
  if (rest) out.push(<Fragment key={`${key}e`}>{prose ? rest : italics(rest, `${key}e`)}</Fragment>);
  return out;
}

export function Mx({ children, prose = false, className = "" }: { children: string; prose?: boolean; className?: string }) {
  const nodes = render(clean(children), prose, "x");
  return prose ? <span className={className}>{nodes}</span> : <span className={`mx ${className}`}>{nodes}</span>;
}
