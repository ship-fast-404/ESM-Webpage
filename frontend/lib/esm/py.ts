/**
 * Python-compatible primitives for the ESM engine.
 *
 * The metric was specified and validated against a Python reference implementation. To keep every
 * score, label and explanation byte-identical, this module reproduces the few places where Python
 * and JavaScript disagree: JSON parsing (ints vs floats, NaN/Infinity, error messages), float
 * formatting (repr, ``:.Nf`` and ``:g`` with round-half-even), ``decimal.Decimal`` equality and
 * formatting, ``datetime.fromisoformat``, ``str()``/``repr()`` of values, equality, whitespace and
 * code-point string ordering.
 */

// --------------------------------------------------------------------------------------------
// Values
// --------------------------------------------------------------------------------------------

/** A JSON number written with a fraction or exponent (a Python ``float``). Integers stay plain numbers. */
export class PyFloat {
  constructor(public readonly value: number) {}
  valueOf(): number { return this.value; }
  toJSON(): number | null { return Number.isFinite(this.value) ? this.value : null; }
}

export type Json = null | boolean | number | string | PyFloat | Json[] | { [key: string]: Json };
export type Dict = { [key: string]: Json };

export const isDict = (v: unknown): v is Dict =>
  v !== null && typeof v === "object" && !Array.isArray(v) && !(v instanceof PyFloat);
export const isList = (v: unknown): v is Json[] => Array.isArray(v);
export const isStr = (v: unknown): v is string => typeof v === "string";
export const isBool = (v: unknown): v is boolean => typeof v === "boolean";
/** ``isinstance(v, (int, float)) and not isinstance(v, bool)`` */
export const isNumber = (v: unknown): v is number | PyFloat => typeof v === "number" || v instanceof PyFloat;
export const num = (v: number | PyFloat | boolean): number => (typeof v === "boolean" ? (v ? 1 : 0) : Number(v));

export const has = (d: Dict, key: string): boolean => Object.prototype.hasOwnProperty.call(d, key);
/** ``d.get(key)`` (``undefined`` and missing both mean ``None``). */
export const get = (d: unknown, key: string): Json => (isDict(d) && has(d, key) ? d[key] : null);

/** Python truthiness. */
export function truthy(v: unknown): boolean {
  if (v === null || v === undefined || v === false) return false;
  if (typeof v === "number") return v !== 0;
  if (v instanceof PyFloat) return v.value !== 0;
  if (typeof v === "string") return v.length > 0;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.keys(v as object).length > 0;
  return true;
}

/** ``x or y`` */
export const or = <A, B>(x: A, y: B): A | B => (truthy(x) ? x : y);

/** Raised where the Python reference raises an unhandled exception (the API answers 500). */
export class PyError extends Error {
  constructor(public readonly pyType: string, message = pyType) { super(message); }
}

/** ``for x in value`` for the iterables a JSON value can be. */
export function iter(v: Json): Json[] {
  if (Array.isArray(v)) return v;
  if (isDict(v)) return Object.keys(v);
  if (typeof v === "string") return [...v];
  throw new PyError("TypeError", "object is not iterable");
}

// --------------------------------------------------------------------------------------------
// Strings
// --------------------------------------------------------------------------------------------

/** Python's ``str.isspace`` set (also what ``\s`` means in a Python ``str`` regex). */
export const WS = "\\t\\n\\x0b\\x0c\\r\\x1c-\\x1f \\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const WS_EDGE = new RegExp(`^[${WS}]+|[${WS}]+$`, "g");
const WS_RUN = new RegExp(`[${WS}]+`);

export const strip = (s: string): string => s.replace(WS_EDGE, "");
/** ``str.split()`` with no argument. */
export const splitWs = (s: string): string[] => s.split(WS_RUN).filter((p) => p.length > 0);
/** ``len(s)`` in code points. */
export const pyLen = (s: string): number => { let n = 0; for (const _ of s) n++; return n; };

/** Python string ordering (by code point, not UTF-16 unit). */
export function cmpStr(a: string, b: string): number {
  if (a === b) return 0;
  const ia = a[Symbol.iterator](), ib = b[Symbol.iterator]();
  for (;;) {
    const x = ia.next(), y = ib.next();
    if (x.done) return y.done ? 0 : -1;
    if (y.done) return 1;
    const cx = x.value.codePointAt(0)!, cy = y.value.codePointAt(0)!;
    if (cx !== cy) return cx < cy ? -1 : 1;
  }
}
export const sortedStr = (items: string[]): string[] => [...items].sort(cmpStr);

/** ``str.isupper()`` for one character. */
export const isUpper = (ch: string): boolean => ch !== ch.toLowerCase() && ch === ch.toUpperCase();

// --------------------------------------------------------------------------------------------
// Exact decimal expansion of a double, and Python float formatting
// --------------------------------------------------------------------------------------------

/** Exact value of a finite double as (negative, digits, pointPosition): value = 0.digits × 10^point. */
function exactDecimal(x: number): { neg: boolean; digits: string; point: number } {
  const neg = x < 0 || Object.is(x, -0);
  const view = new DataView(new ArrayBuffer(8));
  view.setFloat64(0, Math.abs(x));
  const bits = view.getBigUint64(0);
  const expBits = Number((bits >> 52n) & 0x7ffn);
  let mant = bits & 0xfffffffffffffn;
  let exp: number;
  if (expBits === 0) exp = -1074; else { mant |= 1n << 52n; exp = expBits - 1075; }
  if (mant === 0n) return { neg, digits: "0", point: 1 };
  let digits: string, point: number;
  if (exp >= 0) { digits = (mant << BigInt(exp)).toString(); point = digits.length; }
  else {
    const k = -exp;
    digits = (mant * 5n ** BigInt(k)).toString();
    point = digits.length - k;
  }
  const trimmed = digits.replace(/^0+/, "");
  point -= digits.length - trimmed.length;
  return { neg, digits: trimmed.replace(/0+$/, "") || "0", point };
}

/** Round digit string (value 0.d1d2… × 10^point) to keep ``keep`` digits, half-even. */
function roundDigits(digits: string, point: number, keep: number): { digits: string; point: number } {
  if (keep < 0) return { digits: "0", point: point };
  if (digits.length <= keep) return { digits: digits.padEnd(keep, "0"), point };
  const head = digits.slice(0, keep), rest = digits.slice(keep);
  const first = rest.charCodeAt(0) - 48;
  const beyond = /[1-9]/.test(rest.slice(1));
  const lastOdd = keep > 0 && (head.charCodeAt(keep - 1) - 48) % 2 === 1;
  const up = first > 5 || (first === 5 && (beyond || lastOdd));
  if (!up) return { digits: head, point };
  if (keep === 0) return { digits: "1", point: point + 1 };
  const bumped = (BigInt(head) + 1n).toString();
  if (bumped.length > keep) return { digits: bumped.slice(0, keep), point: point + 1 };
  return { digits: bumped.padStart(keep, "0"), point };
}

/** ``f"{x:.{n}f}"`` */
export function formatFixed(x: number, n: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
  const { neg, digits, point } = exactDecimal(x);
  const r = roundDigits(digits, point, point + n);
  let intPart: string, frac: string;
  const all = r.digits;
  if (r.point <= 0) { intPart = "0"; frac = ("0".repeat(-r.point) + all).padEnd(n, "0").slice(0, n); }
  else { intPart = all.slice(0, r.point).padEnd(r.point, "0") || "0"; frac = all.slice(r.point).padEnd(n, "0").slice(0, n); }
  intPart = intPart.replace(/^0+(?=\d)/, "");
  return (neg ? "-" : "") + intPart + (n > 0 ? "." + frac : "");
}

const expStr = (e: number): string => (e < 0 ? "-" : "+") + String(Math.abs(e)).padStart(2, "0");

/** ``f"{x:g}"`` (precision 6). */
export function formatG(x: number, precision = 6): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
  const { neg, digits, point } = exactDecimal(x);
  const sign = neg ? "-" : "";
  if (digits === "0") return sign + "0";
  const r = roundDigits(digits, point, precision);
  const e = r.point - 1;
  if (e >= -4 && e < precision) {
    let s: string;
    if (r.point <= 0) s = "0." + "0".repeat(-r.point) + r.digits;
    else if (r.point >= r.digits.length) s = r.digits + "0".repeat(r.point - r.digits.length);
    else s = r.digits.slice(0, r.point) + "." + r.digits.slice(r.point);
    if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
    return sign + s;
  }
  let mant = r.digits[0] + (r.digits.length > 1 ? "." + r.digits.slice(1) : "");
  if (mant.includes(".")) mant = mant.replace(/0+$/, "").replace(/\.$/, "");
  return sign + mant + "e" + expStr(e);
}

/** ``repr(float)`` */
export function floatRepr(x: number): string {
  if (Number.isNaN(x)) return "nan";
  if (!Number.isFinite(x)) return x < 0 ? "-inf" : "inf";
  if (x === 0) return Object.is(x, -0) ? "-0.0" : "0.0";
  const [m, e] = Math.abs(x).toExponential().split("e");
  const digits = m.replace(".", "");
  const exp = Number(e);
  const sign = x < 0 ? "-" : "";
  if (exp >= -4 && exp < 16) {
    const point = exp + 1;
    let s: string;
    if (point <= 0) s = "0." + "0".repeat(-point) + digits;
    else if (point >= digits.length) s = digits + "0".repeat(point - digits.length) + ".0";
    else s = digits.slice(0, point) + "." + digits.slice(point);
    return sign + s;
  }
  return sign + digits[0] + (digits.length > 1 ? "." + digits.slice(1) : "") + "e" + expStr(exp);
}

// --------------------------------------------------------------------------------------------
// str() and repr()
// --------------------------------------------------------------------------------------------

function strRepr(s: string): string {
  const quote = s.includes("'") && !s.includes('"') ? '"' : "'";
  let out = quote;
  for (const ch of s) {
    const cp = ch.codePointAt(0)!;
    if (ch === "\\") out += "\\\\";
    else if (ch === quote) out += "\\" + quote;
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (cp < 0x20 || cp === 0x7f) out += "\\x" + cp.toString(16).padStart(2, "0");
    else if (cp >= 0x80 && cp <= 0xa0) out += "\\x" + cp.toString(16).padStart(2, "0");
    else if (cp === 0xad) out += "\\xad";
    else if (cp >= 0xd800 && cp <= 0xdfff) out += "\\u" + cp.toString(16).padStart(4, "0");
    else if (/[\p{Cc}\p{Cf}\p{Cs}\p{Co}\p{Cn}\p{Zl}\p{Zp}]/u.test(ch) || (/\p{Zs}/u.test(ch) && ch !== " "))
      out += cp > 0xffff ? "\\U" + cp.toString(16).padStart(8, "0") : "\\u" + cp.toString(16).padStart(4, "0");
    else out += ch;
  }
  return out + quote;
}

export function repr(v: unknown): string {
  if (v === null || v === undefined) return "None";
  if (v === true) return "True";
  if (v === false) return "False";
  if (typeof v === "number") return Number.isInteger(v) && !Object.is(v, -0) ? BigInt(v).toString() : floatRepr(v);
  if (v instanceof PyFloat) return floatRepr(v.value);
  if (typeof v === "string") return strRepr(v);
  if (Array.isArray(v)) return "[" + v.map(repr).join(", ") + "]";
  if (isDict(v)) return "{" + Object.keys(v).map((k) => `${strRepr(k)}: ${repr(v[k])}`).join(", ") + "}";
  return String(v);
}

/** ``str(v)`` */
export const str = (v: unknown): string => (typeof v === "string" ? v : repr(v));

// --------------------------------------------------------------------------------------------
// Equality
// --------------------------------------------------------------------------------------------

/** Python ``==`` between JSON values (bool and numbers compare numerically; dicts ignore order). */
export function pyEq(a: unknown, b: unknown): boolean {
  const numeric = (v: unknown) => typeof v === "number" || typeof v === "boolean" || v instanceof PyFloat;
  if (numeric(a) && numeric(b)) return num(a as number) === num(b as number);
  if (a === null || a === undefined) return b === null || b === undefined;
  if (typeof a === "string") return a === b;
  if (Array.isArray(a)) return Array.isArray(b) && a.length === b.length && a.every((x, i) => pyEq(x, b[i]));
  if (isDict(a)) {
    if (!isDict(b)) return false;
    const ka = Object.keys(a), kb = Object.keys(b);
    return ka.length === kb.length && ka.every((k) => has(b, k) && pyEq(a[k], b[k]));
  }
  return false;
}

/** ``type(a) is type(b)`` for JSON values. */
export function sameType(a: unknown, b: unknown): boolean {
  const t = (v: unknown) => (v === null || v === undefined ? "none" : v instanceof PyFloat ? "float"
    : Array.isArray(v) ? "list" : typeof v === "object" ? "dict" : typeof v);
  return t(a) === t(b);
}

// --------------------------------------------------------------------------------------------
// json.loads / json.dumps
// --------------------------------------------------------------------------------------------

export class JsonDecodeError extends Error {
  constructor(public msg: string, public lineno: number, public colno: number) { super(msg); }
}

const NUMBER_RE = /(-?(?:0|[1-9]\d*))(\.\d+)?([eE][-+]?\d+)?/y;
const WS_JSON = /[ \t\n\r]*/y;

/** ``json.loads`` with Python's grammar, errors and int/float distinction. */
export function jsonLoads(text: string): Json {
  const fail = (msg: string, pos: number): never => {
    const before = text.slice(0, pos);
    const lineno = (before.match(/\n/g)?.length ?? 0) + 1;
    const colno = lineno === 1 ? pos + 1 : pos - before.lastIndexOf("\n");
    throw new JsonDecodeError(msg, lineno, colno);
  };
  if (text.startsWith("﻿")) fail("Unexpected UTF-8 BOM (decode using utf-8-sig)", 0);
  let pos = 0;
  const skip = () => { WS_JSON.lastIndex = pos; WS_JSON.exec(text); pos = WS_JSON.lastIndex; };

  const parseString = (): string => {
    const start = pos - 1;
    let out = "";
    for (;;) {
      let end = pos;
      while (end < text.length) {
        const c = text.charCodeAt(end);
        if (c === 0x22 || c === 0x5c || c < 0x20) break;
        end++;
      }
      out += text.slice(pos, end);
      pos = end;
      if (pos >= text.length) fail("Unterminated string starting at", start);
      const c = text[pos];
      if (c === '"') { pos++; return out; }
      if (c !== "\\") fail("Invalid control character at", pos);
      const esc = text[pos + 1];
      if (esc === undefined) fail("Unterminated string starting at", start);
      if (esc !== "u") {
        const map: Record<string, string> = { '"': '"', "\\": "\\", "/": "/", b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
        if (!(esc in map)) fail("Invalid \\escape", pos);
        out += map[esc];
        pos += 2;
        continue;
      }
      const hex = (at: number) => {
        const h = text.slice(at, at + 4);
        if (h.length !== 4 || !/^[0-9a-fA-F]{4}$/.test(h)) fail("Invalid \\uXXXX escape", at - 1);
        return parseInt(h, 16);
      };
      let cp = hex(pos + 2);
      pos += 6;
      if (cp >= 0xd800 && cp <= 0xdbff && text.slice(pos, pos + 2) === "\\u") {
        const low = hex(pos + 2);
        if (low >= 0xdc00 && low <= 0xdfff) { cp = 0x10000 + ((cp - 0xd800) << 10) + (low - 0xdc00); pos += 6; }
      }
      out += String.fromCodePoint(cp);
    }
  };

  const setKey = (obj: Dict, key: string, value: Json) => {
    Object.defineProperty(obj, key, { value, writable: true, enumerable: true, configurable: true });
  };

  const parseValue = (): Json => {
    const c = text[pos];
    if (c === '"') { pos++; return parseString(); }
    if (c === "{") {
      pos++;
      const obj: Dict = {};
      skip();
      if (text[pos] === "}") { pos++; return obj; }
      for (;;) {
        if (text[pos] !== '"') fail("Expecting property name enclosed in double quotes", pos);
        pos++;
        const key = parseString();
        skip();
        if (text[pos] !== ":") fail("Expecting ':' delimiter", pos);
        pos++;
        skip();
        setKey(obj, key, parseValue());
        skip();
        if (text[pos] === "}") { pos++; return obj; }
        if (text[pos] !== ",") fail("Expecting ',' delimiter", pos);
        pos++;
        skip();
      }
    }
    if (c === "[") {
      pos++;
      const arr: Json[] = [];
      skip();
      if (text[pos] === "]") { pos++; return arr; }
      for (;;) {
        skip();
        arr.push(parseValue());
        skip();
        if (text[pos] === "]") { pos++; return arr; }
        if (text[pos] !== ",") fail("Expecting ',' delimiter", pos);
        pos++;
      }
    }
    if (text.startsWith("null", pos)) { pos += 4; return null; }
    if (text.startsWith("true", pos)) { pos += 4; return true; }
    if (text.startsWith("false", pos)) { pos += 5; return false; }
    if (text.startsWith("NaN", pos)) { pos += 3; return new PyFloat(NaN); }
    if (text.startsWith("Infinity", pos)) { pos += 8; return new PyFloat(Infinity); }
    if (text.startsWith("-Infinity", pos)) { pos += 9; return new PyFloat(-Infinity); }
    NUMBER_RE.lastIndex = pos;
    const m = NUMBER_RE.exec(text);
    if (m && m.index === pos) {
      pos = NUMBER_RE.lastIndex;
      if (m[2] || m[3]) return new PyFloat(Number(m[0]));
      return Number(m[1]);
    }
    return fail("Expecting value", pos);
  };

  skip();
  const value = parseValue();
  skip();
  if (pos !== text.length) fail("Extra data", pos);
  return value;
}

function dumpsStr(s: string, ensureAscii: boolean): string {
  let out = '"';
  for (let i = 0; i < s.length; i++) {
    const ch = s[i], c = s.charCodeAt(i);
    if (ch === '"') out += '\\"';
    else if (ch === "\\") out += "\\\\";
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (ch === "\t") out += "\\t";
    else if (ch === "\b") out += "\\b";
    else if (ch === "\f") out += "\\f";
    else if (c < 0x20 || (ensureAscii && c > 0x7f)) out += "\\u" + c.toString(16).padStart(4, "0");
    else out += ch;
  }
  return out + '"';
}

/** ``json.dumps(v, sort_keys=True, ensure_ascii=...)`` with Python's default separators. */
export function jsonDumps(v: unknown, ensureAscii = true): string {
  if (v === null || v === undefined) return "null";
  if (v === true) return "true";
  if (v === false) return "false";
  if (typeof v === "number" && Number.isInteger(v) && !Object.is(v, -0)) return String(v);
  if (typeof v === "number" || v instanceof PyFloat) {
    const x = Number(v);
    return Number.isNaN(x) ? "NaN" : !Number.isFinite(x) ? (x < 0 ? "-Infinity" : "Infinity") : floatRepr(x);
  }
  if (typeof v === "string") return dumpsStr(v, ensureAscii);
  if (Array.isArray(v)) return "[" + v.map((x) => jsonDumps(x, ensureAscii)).join(", ") + "]";
  if (isDict(v)) {
    return "{" + sortedStr(Object.keys(v)).map((k) => `${dumpsStr(k, ensureAscii)}: ${jsonDumps(v[k], ensureAscii)}`).join(", ") + "}";
  }
  return dumpsStr(String(v), ensureAscii);
}

// --------------------------------------------------------------------------------------------
// decimal.Decimal (just what the comparators use)
// --------------------------------------------------------------------------------------------

export class Decimal {
  private constructor(
    readonly kind: "finite" | "inf" | "nan",
    readonly neg: boolean,
    readonly coef: bigint,   // |value| = coef × 10^exp
    readonly exp: number,
  ) {}

  static fromInt(n: number): Decimal { return Decimal.parse(String(n))!; }

  /** ``Decimal(text)``; ``null`` where Python raises InvalidOperation. */
  static parse(text: string): Decimal | null {
    const t = strip(text).replace(/(?<=\d)_(?=\d)/g, "");
    const special = /^([+-]?)(inf|infinity|s?nan\d*)$/i.exec(t);
    if (special) return new Decimal(/inf/i.test(special[2]) ? "inf" : "nan", special[1] === "-", 0n, 0);
    const m = /^([+-]?)(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(t);
    if (!m) return null;
    const whole = m[2] ?? "", frac = m[3] ?? m[4] ?? "";
    return new Decimal("finite", m[1] === "-", BigInt(whole + frac || "0"), Number(m[5] ?? 0) - frac.length);
  }

  /** ``Decimal(str(value))`` for a JSON value; ``null`` where Python raises InvalidOperation. */
  static of(value: Json): Decimal | null { return Decimal.parse(str(value)); }

  equals(o: Decimal): boolean {
    if (this.kind === "nan" || o.kind === "nan") return false;
    if (this.kind === "inf" || o.kind === "inf") return this.kind === o.kind && this.neg === o.neg;
    if (this.coef === 0n && o.coef === 0n) return true;
    if (this.neg !== o.neg) return false;
    const e = Math.min(this.exp, o.exp);
    return this.coef * 10n ** BigInt(this.exp - e) === o.coef * 10n ** BigInt(o.exp - e);
  }

  normalize(): Decimal {
    if (this.kind !== "finite") return this;
    if (this.coef === 0n) return new Decimal("finite", this.neg, 0n, 0);
    let c = this.coef, e = this.exp;
    while (c % 10n === 0n) { c /= 10n; e++; }
    return new Decimal("finite", this.neg, c, e);
  }

  /** ``format(d, "f")`` */
  toFixedString(): string {
    const sign = this.neg ? "-" : "";
    if (this.kind === "inf") return sign + "Infinity";
    if (this.kind === "nan") return sign + "NaN";
    const digits = this.coef.toString();
    if (this.exp >= 0) return sign + digits + "0".repeat(this.coef === 0n ? 0 : this.exp);
    const point = digits.length + this.exp;
    return sign + (point > 0 ? digits.slice(0, point) + "." + digits.slice(point) : "0." + "0".repeat(-point) + digits);
  }

  /** ``str(d)`` (to-scientific-string). */
  toString(): string {
    const sign = this.neg ? "-" : "";
    if (this.kind === "inf") return sign + "Infinity";
    if (this.kind === "nan") return sign + "NaN";
    const digits = this.coef.toString();
    const adjusted = this.exp + digits.length - 1;
    if (this.exp <= 0 && adjusted >= -6) {
      if (this.exp === 0) return sign + digits;
      const point = digits.length + this.exp;
      return sign + (point > 0 ? digits.slice(0, point) + "." + digits.slice(point) : "0." + "0".repeat(-point) + digits);
    }
    const mant = digits[0] + (digits.length > 1 ? "." + digits.slice(1) : "");
    return sign + mant + "E" + (adjusted >= 0 ? "+" : "") + adjusted;
  }
}

// --------------------------------------------------------------------------------------------
// datetime.date.fromisoformat / datetime.datetime.fromisoformat (CPython 3.11)
// --------------------------------------------------------------------------------------------

export interface PyDate { kind: "date"; y: number; m: number; d: number }
export interface PyDateTime {
  kind: "datetime"; y: number; m: number; d: number; hh: number; mm: number; ss: number; us: number;
  offset: number | null;   // seconds east of UTC (microseconds folded in), or null when naive
  offsetUs: number;
}

class IsoError extends Error {}
const isDigit = (c: string | undefined) => c !== undefined && c >= "0" && c <= "9";
const intOf = (s: string): number => {
  if (s.length === 0 || !/^\d+$/.test(s)) throw new IsoError();
  return Number(s);
};
const isLeap = (y: number) => y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
const daysIn = (y: number, m: number) => [31, isLeap(y) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];

function checkDate(y: number, m: number, d: number) {
  if (y < 1 || y > 9999 || m < 1 || m > 12 || d < 1 || d > daysIn(y, m)) throw new IsoError();
}

function ordinal(y: number, m: number, d: number): number {
  const py = y - 1;
  let days = py * 365 + Math.floor(py / 4) - Math.floor(py / 100) + Math.floor(py / 400);
  for (let i = 1; i < m; i++) days += daysIn(y, i);
  return days + d;
}
function fromOrdinal(n: number): [number, number, number] {
  // Inverse of ordinal(); simple search is fine for the few dates we see.
  let y = Math.max(1, Math.floor(n / 365.2425) - 1);
  while (ordinal(y + 1, 1, 1) <= n) y++;
  while (ordinal(y, 1, 1) > n) y--;
  let rest = n - ordinal(y, 1, 1) + 1, m = 1;
  while (rest > daysIn(y, m)) { rest -= daysIn(y, m); m++; }
  return [y, m, rest];
}

function isoWeekToDate(year: number, week: number, day: number): [number, number, number] {
  if (year < 1 || year > 9999) throw new IsoError();
  if (!(week > 0 && week < 53)) {
    let out = true;
    if (week === 53) {
      const first = ordinal(year, 1, 1) % 7;
      if (first === 4 || (first === 3 && isLeap(year))) out = false;
    }
    if (out) throw new IsoError();
  }
  if (!(day > 0 && day < 8)) throw new IsoError();
  const first = ordinal(year, 1, 1);
  const firstWeekday = (first + 6) % 7;
  let week1Monday = first - firstWeekday;
  if (firstWeekday > 3) week1Monday += 7;
  return fromOrdinal(week1Monday + (week - 1) * 7 + (day - 1));
}

function separatorAt(s: string): number {
  const n = s.length;
  if (n === 7) return 7;
  if (s[4] === "-") {
    if (s[5] === "W") {
      if (n > 8 && s[8] === "-") {
        if (n === 9) throw new IsoError();
        if (n > 10 && isDigit(s[10])) return 8;
        return 10;
      }
      return 8;
    }
    return 10;
  }
  if (s[4] === "W") {
    let idx = 7;
    while (idx < n && isDigit(s[idx])) idx++;
    if (idx < 9) return idx;
    return idx % 2 === 0 ? 7 : 8;
  }
  return 8;
}

function parseDatePart(s: string): [number, number, number] {
  if (![7, 8, 10].includes(s.length) || /[^\x00-\x7f]/.test(s)) throw new IsoError();
  const year = intOf(s.slice(0, 4));
  const hasSep = s[4] === "-";
  let pos = 4 + (hasSep ? 1 : 0);
  if (s[pos] === "W") {
    pos++;
    const week = intOf(s.slice(pos, pos + 2));
    pos += 2;
    let day = 1;
    if (s.length > pos) {
      if ((s[pos] === "-") !== hasSep) throw new IsoError();
      pos += hasSep ? 1 : 0;
      day = intOf(s.slice(pos, pos + 1));
    }
    return isoWeekToDate(year, week, day);
  }
  const month = intOf(s.slice(pos, pos + 2));
  pos += 2;
  if ((s[pos] === "-") !== hasSep) throw new IsoError();
  pos += hasSep ? 1 : 0;
  const day = intOf(s.slice(pos, pos + 2));
  if (pos + 2 !== s.length) throw new IsoError();
  return [year, month, day];
}

function parseHms(t: string): [number, number, number, number] {
  const comps: [number, number, number, number] = [0, 0, 0, 0];
  let pos = 0, hasSep = false;
  for (let comp = 0; comp < 3; comp++) {
    if (t.length - pos < 2) throw new IsoError();
    comps[comp] = intOf(t.slice(pos, pos + 2));
    pos += 2;
    const next = t.slice(pos, pos + 1);
    if (comp === 0) hasSep = next === ":";
    if (!next || comp >= 2) break;
    if (hasSep && next !== ":") throw new IsoError();
    pos += hasSep ? 1 : 0;
  }
  if (pos < t.length) {
    if (t[pos] !== "." && t[pos] !== ",") throw new IsoError();
    pos++;
    const remainder = t.length - pos;
    const take = Math.min(remainder, 6);
    comps[3] = intOf(t.slice(pos, pos + take));
    if (take < 6) comps[3] *= 10 ** (6 - take);
    if (remainder > take && !/^\d*$/.test(t.slice(pos + take))) throw new IsoError();
  }
  return comps;
}

/** ``datetime.fromisoformat(text)``; ``null`` where Python raises ValueError. */
export function datetimeFromIso(text: string): PyDateTime | null {
  try {
    if (text.length < 7) throw new IsoError();
    const sep = separatorAt(text);
    const [y, m, d] = parseDatePart(text.slice(0, sep));
    const t = text.slice(sep + 1);
    let hh = 0, mm = 0, ss = 0, us = 0, offset: number | null = null, offsetUs = 0;
    if (t) {
      if (/[^\x00-\x7f]/.test(t) || t.length < 2) throw new IsoError();
      const minus = t.indexOf("-"), plus = t.indexOf("+"), zed = t.indexOf("Z");
      const tzPos = (minus + 1) || (plus + 1) || (zed + 1);
      [hh, mm, ss, us] = parseHms(tzPos > 0 ? t.slice(0, tzPos - 1) : t);
      if (tzPos === t.length && t.endsWith("Z")) offset = 0;
      else if (tzPos > 0) {
        const tz = t.slice(tzPos);
        if ([0, 1, 3].includes(tz.length)) throw new IsoError();
        const [th, tm, ts, tus] = parseHms(tz);
        const sign = t[tzPos - 1] === "-" ? -1 : 1;
        const total = ((th * 60 + tm) * 60 + ts) * 1e6 + tus;
        if (total >= 86400e6) throw new IsoError();
        offset = sign * Math.floor(total / 1e6);
        offsetUs = sign * (total % 1e6);
      }
    }
    checkDate(y, m, d);
    if (hh > 23 || mm > 59 || ss > 59) throw new IsoError();
    return { kind: "datetime", y, m, d, hh, mm, ss, us, offset, offsetUs };
  } catch (e) {
    if (e instanceof IsoError) return null;
    throw e;
  }
}

/** ``date.fromisoformat(text)`` for ``YYYY-MM-DD``; ``null`` where Python raises ValueError. */
export function dateFromIso(text: string): PyDate | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
  if (!m) return null;
  try { checkDate(+m[1], +m[2], +m[3]); } catch { return null; }
  return { kind: "date", y: +m[1], m: +m[2], d: +m[3] };
}

/** ``dt.astimezone(timezone.utc)`` for an aware datetime. */
export function toUtc(dt: PyDateTime): PyDateTime {
  const shiftUs = (dt.offset ?? 0) * 1e6 + dt.offsetUs;
  let us = BigInt(ordinal(dt.y, dt.m, dt.d)) * 86400000000n
    + BigInt(((dt.hh * 60 + dt.mm) * 60 + dt.ss)) * 1000000n + BigInt(dt.us) - BigInt(shiftUs);
  const day = us / 86400000000n;
  us -= day * 86400000000n;
  const [y, m, d] = fromOrdinal(Number(day));
  if (y < 1 || y > 9999) throw new PyError("OverflowError", "date value out of range");
  const secs = Number(us / 1000000n);
  return { kind: "datetime", y, m, d, hh: Math.floor(secs / 3600), mm: Math.floor(secs / 60) % 60, ss: secs % 60,
    us: Number(us % 1000000n), offset: 0, offsetUs: 0 };
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** ``.isoformat()`` of a date or datetime. */
export function isoformat(v: PyDate | PyDateTime): string {
  const date = `${String(v.y).padStart(4, "0")}-${p2(v.m)}-${p2(v.d)}`;
  if (v.kind === "date") return date;
  let out = `${date}T${p2(v.hh)}:${p2(v.mm)}:${p2(v.ss)}`;
  if (v.us) out += "." + String(v.us).padStart(6, "0");
  if (v.offset !== null) {
    let total = v.offset * 1e6 + v.offsetUs;
    const sign = total < 0 ? "-" : "+";
    total = Math.abs(total);
    const secs = Math.floor(total / 1e6), micro = total % 1e6;
    out += `${sign}${p2(Math.floor(secs / 3600))}:${p2(Math.floor(secs / 60) % 60)}`;
    if (secs % 60 || micro) out += ":" + p2(secs % 60);
    if (micro) out += "." + String(micro).padStart(6, "0");
  }
  return out;
}
