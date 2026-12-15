/**
 * Datatype-specific leaf comparators Q1-Q4 (White Paper Appendix A6, Table A6.1).
 *
 * Each comparator answers one question: is f(g) ≡ f(a)? It never decides M/S/D/I (that is Stage 3)
 * and never touches weights.
 *
 *     Q1 Quantity        value and unit identical after unit-spelling normalisation; units are NOT
 *                        converted (500 mg vs 0.5 g is a mismatch)
 *     Q2 Status          codes identical
 *     Q3 Interpretation  interpretation codes identical; extracted from text if needed
 *     Q4 Default         coded -> M1; numbers -> identical; dates -> identical after normalising format
 *                        and time zone; free text -> semantic comparator above a fixed threshold
 *
 * The free-text branch of Q4 is a deterministic lexical stand-in for the embedding comparator the paper
 * leaves open (OQ3); see config/free_text_lexicon.json.
 */
import type { EsmConfig, FieldSpec } from "./config";
import {
  Decimal, type Dict, type Json, PyError, or, WS, cmpStr, dateFromIso, datetimeFromIso, formatFixed, get, has, isBool,
  isDict, isNumber, isStr, isoformat, jsonDumps, pyEq, pyLen, sameType, splitWs, str, strip, toUtc, truthy,
} from "./py";
import { type BundleIndex, isAbsent, isSnomed, pickCoding } from "./resource";
import { type TerminologyService, m1 } from "./terminology";

export interface ComparatorVerdict { match: boolean; comparator: string; detail: string; explanation: string }
export interface ComparatorContext { config: EsmConfig; terminology: TerminologyService; gIndex: BundleIndex | null; aIndex: BundleIndex | null }

const verdict = (match: boolean, comparator: string, detail: string, explanation: string): ComparatorVerdict =>
  ({ match, comparator, detail, explanation });

const asList = (value: Json): Json[] => (Array.isArray(value) ? value : [value]);

/** Order-insensitive one-to-one agreement between two lists (D2: order is not meaningful). */
function matchLists(g: Json[], a: Json[], same: (x: Json, y: Json) => boolean): boolean {
  if (g.length !== a.length) return false;
  const remaining = [...a];
  for (const item of g) {
    const hit = remaining.findIndex((other) => same(item, other));
    if (hit < 0) return false;
    remaining.splice(hit, 1);
  }
  return true;
}

const WS_RE = new RegExp(`[${WS}]+`, "g");
const collapseWs = (s: string) => s.replace(WS_RE, " ");

// --------------------------------------------------------------------------------------------
// Q1 · Quantity
// --------------------------------------------------------------------------------------------
const UNIT_WORDS: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11,
  twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};
const FILLER = new Set(["around", "about", "approximately", "approx", "roughly", "nearly", "and", "a"]);

/** Parse leading spoken-number words ("five hundred"). Returns [number, words consumed]. */
function wordsToNumber(words: string[]): [Decimal | null, number] {
  let total = 0, current = 0, used = 0, seen = false;
  for (const word of words) {
    if (Object.prototype.hasOwnProperty.call(UNIT_WORDS, word)) { current += UNIT_WORDS[word]; seen = true; }
    else if (word === "hundred" && seen) current *= 100;
    else if (word === "thousand" && seen) { total += current * 1000; current = 0; }
    else if (word === "and" && seen) { /* filler */ }
    else break;
    used++;
  }
  return seen ? [Decimal.fromInt(total + current), used] : [null, 0];
}

export function normaliseUnit(unit: Json, config: EsmConfig): string {
  if (truthy(unit) && typeof unit !== "string") throw new PyError("AttributeError", "unit has no attribute 'strip'");
  const key = collapseWs(strip(truthy(unit) ? (unit as string) : "").toLowerCase());
  return config.unitAliases.get(key) ?? key;
}

/** Return ``[value, canonical unit]`` from a FHIR Quantity or a spoken/text form. */
export function parseQuantity(value: Json, config: EsmConfig): [Decimal, string] | null {
  if (isDict(value)) {
    const raw = get(value, "value");
    if (raw === null) return null;
    const number = Decimal.of(raw);
    if (number === null) return null;
    return [number, normaliseUnit(or(get(value, "code"), get(value, "unit")), config)];
  }
  if (isNumber(value)) {
    const d = Decimal.of(value);
    if (d === null) throw new PyError("InvalidOperation");
    return [d, ""];
  }
  if (typeof value === "string") {
    const text = strip(value).toLowerCase();
    let words = text.split(new RegExp(`[${WS}]+`)).filter((w) => w);
    while (words.length && FILLER.has(words[0])) words = words.slice(1);
    if (!words.length) return null;
    const match = /^(-?\d+(?:\.\d+)?)(.*)$/.exec(words.join(" "));
    if (match) return [Decimal.parse(match[1])!, normaliseUnit(match[2], config)];
    const [number, used] = wordsToNumber(words);
    if (number !== null) return [number, normaliseUnit(words.slice(used).join(" "), config)];
  }
  return null;
}

export function compareQuantity(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const same = (x: Json, y: Json) => {
    const qx = parseQuantity(x, ctx.config), qy = parseQuantity(y, ctx.config);
    return qx !== null && qy !== null && qx[0].equals(qy[0]) && qx[1] === qy[1];
  };
  const ok = matchLists(asList(g), asList(a), same);
  const first = (v: Json) => { const l = asList(v); if (!l.length) throwIndex(); return l[0]; };
  const qg = parseQuantity(first(g), ctx.config), qa = parseQuantity(first(a), ctx.config);
  let why: string;
  if (qg === null || qa === null) why = "A quantity could not be read as (value, unit); no precision is assumed that the record does not provide.";
  else if (ok) why = `Value and unit identical after unit normalisation (${qg[0].normalize().toFixedString()} ${qg[1]}).`;
  else if (qg[0].equals(qa[0])) why = `Same number but different unit (${qg[1] || "none"} vs ${qa[1] || "none"}); units are compared as recorded, never converted.`;
  else if (qg[1] === qa[1]) why = `Different value (${qg[0].normalize().toFixedString()} vs ${qa[0].normalize().toFixedString()} ${qg[1]}).`;
  else why = "Value and unit both differ; units are compared as recorded, never converted.";
  return verdict(ok, "Q1", "Q1", why);
}

function throwIndex(): never { throw new PyError("IndexError", "list index out of range"); }

// --------------------------------------------------------------------------------------------
// Q2 · Status
// --------------------------------------------------------------------------------------------
function statusCode(value: Json): string {
  if (isDict(value)) {
    const coding = pickCoding(value);
    if (coding && coding.code) return strip(coding.code).toLowerCase();
    return strip(str(or(or(coding ? coding.text ?? null : "", get(value, "text")), ""))).toLowerCase();
  }
  return strip(str(value)).toLowerCase();
}

export function compareStatus(g: Json, a: Json, _ctx: ComparatorContext): ComparatorVerdict {
  const sg = asList(g).map(statusCode).sort(cmpStr), sa = asList(a).map(statusCode).sort(cmpStr);
  const ok = sg.length === sa.length && sg.every((x, i) => x === sa[i]);
  return verdict(ok, "Q2", "Q2", ok ? `Codes identical (${sg.join(", ")}).` : `Codes differ: ${sg.join(", ")} vs ${sa.join(", ")}.`);
}

// --------------------------------------------------------------------------------------------
// Q3 · Interpretation
// --------------------------------------------------------------------------------------------
/** Return ``[code, extractedFromText]`` for an interpretation value. */
export function extractInterpretation(value: Json, config: EsmConfig): [string | null, boolean] {
  if (Array.isArray(value)) value = value.length ? value[0] : null;
  if (isDict(value)) {
    const coding = pickCoding(value);
    if (coding && coding.code) return [strip(coding.code).toUpperCase(), false];
    value = or(coding ? coding.text ?? null : null, get(value, "text"));
  }
  if (typeof value === "string") {
    const text = strip(value);
    if (pyLen(text) <= 2) return [text.toUpperCase(), false];
    const lowered = text.toLowerCase();
    let best: [number, string] | null = null;
    for (const [code, words] of Object.entries(config.lexicon.interpretation_keywords)) {
      for (const word of words) {
        const pos = lowered.indexOf(word);
        if (pos >= 0 && !(code === "N" && lowered.includes("abnormal")) && (best === null || pos < best[0])) best = [pos, code];
      }
    }
    return best ? [best[1], true] : [null, true];
  }
  return [null, false];
}

export function compareInterpretation(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const [cg, tg] = extractInterpretation(g, ctx.config);
  const [ca, ta] = extractInterpretation(a, ctx.config);
  const ok = cg !== null && cg === ca;
  const note = tg || ta ? " (extracted from text)" : "";
  return verdict(ok, "Q3", "Q3", ok ? `Interpretation codes identical (${cg})${note}.`
    : `Interpretation codes differ: ${cg || "unreadable"} vs ${ca || "unreadable"}${note}.`);
}

// --------------------------------------------------------------------------------------------
// Q4 · Default
// --------------------------------------------------------------------------------------------
const NOT_TOKEN = new RegExp(`[^a-z0-9./%${WS}]`, "g");

export function conceptTokens(text: string, config: EsmConfig): string[] {
  const lexicon = config.lexicon;
  let cleaned = text.toLowerCase().replace(NOT_TOKEN, " ");
  cleaned = cleaned.replace(/(?<!\d)\.|\.(?!\d)/g, " ");
  cleaned = " " + strip(collapseWs(cleaned)) + " ";
  const phrases = Object.keys(lexicon.phrases).sort((x, y) => pyLen(y) - pyLen(x));
  for (const phrase of phrases) cleaned = cleaned.replaceAll(` ${phrase} `, ` ${lexicon.phrases[phrase]} `);
  const stop = new Set(lexicon.stopwords);
  const tokens = splitWs(cleaned).map((tok) => (Object.prototype.hasOwnProperty.call(lexicon.synonyms, tok) ? lexicon.synonyms[tok] : tok));
  return tokens.filter((tok) => !stop.has(tok));
}

/**
 * Token-F1 between concept-normalised texts, plus a numeric-agreement guard. Returns
 * ``[score, numbersAgree]``. Any disagreement in numbers or dosing frequency forces a mismatch.
 */
export function freeTextSimilarity(g: string, a: string, config: EsmConfig): [number, boolean] {
  const tg = new Set(conceptTokens(g, config)), ta = new Set(conceptTokens(a, config));
  if (!tg.size && !ta.size) {
    const same = collapseWs(strip(g).toLowerCase()) === collapseWs(strip(a).toLowerCase());
    return [same ? 1.0 : 0.0, true];
  }
  const numeric = (toks: Set<string>) => new Set([...toks].filter((t) => /^\d/.test(t)));
  const ng = numeric(tg), na = numeric(ta);
  const numbersAgree = ng.size === na.size && [...ng].every((t) => na.has(t));
  const common = [...tg].filter((t) => ta.has(t)).length;
  if (common === 0) return [0.0, numbersAgree];
  const precision = common / ta.size, recall = common / tg.size;
  return [(2 * precision * recall) / (precision + recall), numbersAgree];
}

export function compareText(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const textG = asList(g).map(str).join(" ");
  const textA = asList(a).map(str).join(" ");
  const [score, numbersAgree] = freeTextSimilarity(textG, textA, ctx.config);
  const threshold = Number(ctx.config.lexicon.threshold);
  const ok = numbersAgree && score >= threshold;
  const why = !numbersAgree ? "Numbers or dosing frequency stated in the two texts differ."
    : `Semantic similarity ${formatFixed(score, 2)} ${ok ? "≥" : "<"} threshold ${formatFixed(threshold, 2)} `
      + `(${ctx.config.lexicon.comparator_id}; stand-in for the embedding comparator of OQ3).`;
  return verdict(ok, "Q4", "Q4 (free text)", why);
}

type Normal = [string, string];   // [precision, comparable/isoformat]

/** Return ``[precision, comparable]`` for a FHIR date / dateTime / instant. */
export function normaliseDatetime(value: Json): Normal {
  const text = strip(str(value));
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
    const d = dateFromIso(text);
    if (d) return ["date", isoformat(d)];
  } else if (text.includes("T")) {
    const parsed = datetimeFromIso(text.replaceAll("Z", "+00:00"));
    if (parsed) {
      if (parsed.offset !== null) return ["instant", isoformat(toUtc(parsed))];
      return ["local-datetime", isoformat(parsed)];
    }
  }
  return ["literal", text];
}

export function compareDate(g: Json, a: Json, _ctx: ComparatorContext): ComparatorVerdict {
  const ng = normaliseDatetime(g), na = normaliseDatetime(a);
  const ok = ng[0] === na[0] && ng[1] === na[1];
  let why: string;
  if (ok) why = "Identical after normalising format and time zone.";
  else if (ng[0] !== na[0]) why = `Different precision (${ng[0]} vs ${na[0]}); values are not assumed equal.`;
  else why = "Different date/time after normalising format and time zone.";
  return verdict(ok, "Q4", "Q4 (date)", why);
}

export function compareNumber(g: Json, a: Json, _ctx: ComparatorContext): ComparatorVerdict {
  const ok = isBool(g) || isBool(a) ? sameType(g, a) && pyEq(g, a) : pyEq(g, a);
  return verdict(ok, "Q4", "Q4 (number)", ok ? "Values identical." : `Values differ: ${str(g)} vs ${str(a)}.`);
}

function sameConcept(g: Json, a: Json, ctx: ComparatorContext): [boolean, string] {
  const cg = pickCoding(g), ca = pickCoding(a);
  if (cg && ca && cg.code && ca.code) {
    if (isSnomed(cg.system) || isSnomed(ca.system)) {
      const d = m1(cg, ca, ctx.terminology, { acceptUnresolvedExact: truthy(ctx.config.convention("exact_code_match_without_resolution") as Json) });
      return [d.result === "MATCH", `M1: ${d.reason}`];
    }
    const same = cg.code === ca.code && (cg.system || "") === (ca.system || "");
    return [same, same ? "Identical code." : `Codes differ: ${cg.code} vs ${ca.code}.`];
  }
  const textG = cg ? (cg.display || cg.text) : (isStr(g) ? g : null);
  const textA = ca ? (ca.display || ca.text) : (isStr(a) ? a : null);
  if (textG && textA) {
    const v = compareText(textG, textA, ctx);
    return [v.match, "No code on at least one side; compared as free text. " + v.explanation];
  }
  return [false, "Concept could not be read on one side."];
}

export function compareCoded(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const reasons: string[] = [];
  const same = (x: Json, y: Json) => { const [ok, why] = sameConcept(x, y, ctx); reasons.push(why); return ok; };
  const ok = matchLists(asList(g), asList(a), same);
  let why = reasons.length ? reasons[reasons.length - 1] : "Different number of coded values.";
  if (asList(g).length !== asList(a).length) why = `Different number of coded values (${asList(g).length} vs ${asList(a).length}).`;
  return verdict(ok, "Q4", "Q4 (coded)", why);
}

export function compareReference(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const targetType = (value: Json, index: BundleIndex | null): Json => {
    const resource = index ? index.resolve(value) : null;
    if (resource !== null) return str(get(resource, "resourceType"));
    const ref = isDict(value) ? get(value, "reference") : value;
    if (typeof ref === "string" && ref.includes("/")) return ref.split("/").slice(-2)[0];
    const t = isDict(value) ? get(value, "type") : null;
    return truthy(t) ? t : null;
  };
  const tg = targetType(g, ctx.gIndex), ta = targetType(a, ctx.aIndex);
  const ok = tg !== null && pyEq(tg, ta);
  return verdict(ok, "Q4", "Q4 (reference)", ok
    ? `Both references point to a ${str(tg)}; resource ids are not compared (invariance, Table A3.5).`
    : `References point to different kinds of resource (${truthy(tg) ? str(tg) : "unresolved"} vs ${truthy(ta) ? str(ta) : "unresolved"}).`);
}

const DROP_KEYS = new Set(["id", "extension", "modifierExtension", "display", "userSelected", "version"]);

/** Order- and bookkeeping-insensitive form of a composite FHIR value. */
export function canonical(value: Json, config: EsmConfig): Json {
  if (isDict(value)) {
    if (has(value, "value") && (has(value, "unit") || has(value, "code")) && !isDict(get(value, "value"))) {
      const parsed = parseQuantity(value, config);
      if (parsed) return { quantity: [parsed[0].normalize().toString(), parsed[1]] };
    }
    const hasCoding = truthy(get(value, "coding"));
    const out: Dict = {};
    for (const key of Object.keys(value)) {
      let item = value[key];
      if (DROP_KEYS.has(key) || (key === "text" && hasCoding) || isAbsent(item)) continue;
      if (key === "reference") item = str(item).includes("/") ? str(item).split("/").slice(-2)[0] : "ref";
      Object.defineProperty(out, key, { value: canonical(item, config), writable: true, enumerable: true, configurable: true });
    }
    return out;
  }
  if (Array.isArray(value)) {
    const items = value.filter((v) => !isAbsent(v)).map((v) => canonical(v, config));
    const keyed = items.map((v) => [jsonDumps(v, true), v] as const);
    keyed.sort((x, y) => cmpStr(x[0], y[0]));
    return keyed.map((k) => k[1]);
  }
  if (typeof value === "string") {
    const [precision, normal] = normaliseDatetime(value);
    return precision === "literal" ? strip(value) : `${precision}:${normal}`;
  }
  return value;
}

function onlyText(value: Json): string | null {
  const items = asList(value);
  if (items.every((i) => isDict(i) && (() => {
    const keys = Object.keys(i).filter((k) => !isAbsent(i[k]));
    return keys.length === 1 && keys[0] === "text";
  })())) return items.map((i) => str((i as Dict).text)).join(" ");
  if (items.every(isStr)) return items.join(" ");
  return null;
}

export function compareComposite(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const textG = onlyText(g), textA = onlyText(a);
  if (textG !== null && textA !== null) return { ...compareText(textG, textA, ctx), detail: "Q4 (composite, free text)" };
  const ok = pyEq(canonical(g, ctx.config), canonical(a, ctx.config));
  return verdict(ok, "Q4", "Q4 (composite)", ok ? "Composite value identical after ignoring order, ids and display text."
    : "Composite value differs after ignoring order, ids and display text.");
}

/** ``int(x)`` for a JSON value. */
function pyInt(v: Json): number {
  if (typeof v === "boolean") return v ? 1 : 0;
  if (isNumber(v)) {
    const n = Number(v);
    if (!Number.isFinite(n)) throw new PyError(Number.isNaN(n) ? "ValueError" : "OverflowError");
    return Math.trunc(n);
  }
  if (typeof v === "string") {
    const t = strip(v).replace(/(?<=\d)_(?=\d)/g, "");
    if (!/^[+-]?\d+$/.test(t)) throw new PyError("ValueError", "invalid literal for int()");
    return Number(t);
  }
  throw new PyError("TypeError", "int() argument must be a string or a number");
}

/** Canonical dosing-frequency token for a structured Timing, e.g. ``2xdaily``. */
export function timingFrequencyToken(timing: Json): string | null {
  if (Array.isArray(timing)) timing = timing.length === 1 ? timing[0] : null;
  const repeat = isDict(timing) ? get(timing, "repeat") : null;
  if (!isDict(repeat)) return null;
  const frequency = get(repeat, "frequency"), period = has(repeat, "period") ? repeat.period : 1, unit = get(repeat, "periodUnit");
  if (frequency === null || unit === null) return null;
  if (pyEq(unit, "d")) {
    const p = Decimal.of(period);
    if (p === null) throw new PyError("InvalidOperation");
    if (p.equals(Decimal.fromInt(1))) return `${pyInt(frequency)}xdaily`;
  }
  return `${str(frequency)}x${str(period)}${str(unit)}`;
}

/** Dosing-frequency token stated in dosage text ("twice daily", "BD"), if any. */
export function textFrequencyToken(text: Json, config: EsmConfig): string | null {
  const tokens = conceptTokens(asList(text).map(str).join(" "), config).filter((t) => /^\d+xdaily$/.test(t));
  return tokens.length && new Set(tokens).size === 1 ? tokens[0] : null;
}

export function compareTiming(g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  const fg = timingFrequencyToken(g), fa = timingFrequencyToken(a);
  let ok: boolean, why: string;
  if (fg !== null && fa !== null) {
    ok = fg === fa;
    why = `Dosing frequency ${ok ? "identical" : "differs"} (${fg} vs ${fa}).`;
  } else {
    ok = pyEq(canonical(g, ctx.config), canonical(a, ctx.config));
    why = ok ? "Timing identical after normalisation." : "Timing differs after normalisation.";
  }
  return verdict(ok, "Q4", "Q4 (timing)", why);
}

const BY_DATATYPE: Record<string, (g: Json, a: Json, ctx: ComparatorContext) => ComparatorVerdict> = {
  quantity: compareQuantity, status: compareStatus, interpretation: compareInterpretation, coded: compareCoded,
  number: compareNumber, date: compareDate, text: compareText, reference: compareReference, timing: compareTiming,
  composite: compareComposite,
};

/** Dispatch to the comparator chosen by the field's datatype (Table A6.1). */
export function compareField(spec: FieldSpec, g: Json, a: Json, ctx: ComparatorContext): ComparatorVerdict {
  return BY_DATATYPE[spec.datatype](g, a, ctx);
}

/** Label used for one-sided fields (D / I), where no comparator runs. */
export const comparatorLabel = (spec: FieldSpec): string => (spec.comparator !== "Q4" ? spec.comparator : `Q4 (${spec.datatype})`);

// --------------------------------------------------------------------------------------------
// Rendering (display only)
// --------------------------------------------------------------------------------------------
/** Human-readable rendering of a field value for the comparison table. */
export function renderValue(value: Json, datatype: string): string | null {
  if (isAbsent(value)) return null;
  if (Array.isArray(value)) return value.map((v) => renderValue(v, datatype)).filter((v) => v).join("; ");
  if (isDict(value)) {
    if (has(value, "value") && (has(value, "unit") || has(value, "code"))) {
      const unit = truthy(get(value, "unit")) ? get(value, "unit") : truthy(get(value, "code")) ? get(value, "code") : "";
      return strip(`${str(get(value, "value"))} ${str(unit)}`);
    }
    const coding = pickCoding(value);
    if (coding && (coding.display || coding.code || coding.text)) {
      const label = coding.display || coding.text || coding.code;
      return datatype === "interpretation" && coding.code && label !== coding.code ? `${coding.code} (${label})` : str(label);
    }
    if (has(value, "reference")) return str(truthy(get(value, "display")) ? get(value, "display") : value.reference);
    if (datatype === "timing") {
      const token = timingFrequencyToken(value);
      const repeat = truthy(get(value, "repeat")) ? get(value, "repeat") : {};
      if (token) {
        const period = isDict(repeat) && has(repeat, "period") ? repeat.period : 1;
        return `${str(get(repeat, "frequency"))} per ${str(period)} ${str(get(repeat, "periodUnit"))}`;
      }
    }
    if (typeof get(value, "text") === "string") return get(value, "text") as string;
    return [...jsonDumps(value, false)].slice(0, 240).join("");
  }
  return str(value);
}
