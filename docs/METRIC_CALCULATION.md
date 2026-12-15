# Metric calculation — ESM v1.3 as implemented

References are to the ESM White Paper v1.3 (page numbers of the supplied PDF).

## Stage 1 · Gate (§3.2.2, p. 5) — `lib/esm/gate.ts`

Each record is checked independently (1a), then the pair (1b). Any failure → `NOT_COMPARABLE`; no
later stage runs and no score is returned.

| Code | Condition | Implemented as |
| --- | --- | --- |
| B1 | JSON not parseable | `json.loads` fails |
| B2 | No unique OPConsultRecord Composition | Compositions with profile `…/OPConsultRecord` or type `371530004`; count ≠ 1 |
| B3 | Reference needed for interpretation unresolvable | a Section entry or `medicationReference` not found in the Bundle |
| B4 | Fields needed to identify a resource missing | entry without resource / `resourceType` / id-or-fullUrl; Section with neither title nor code |
| B5 | resourceType incompatible with content | top level is not a Bundle; a typed reference resolves to another type |
| FATAL | Validator reports fatal > 0 | HL7 FHIR validator (`validator_cli.jar`, FHIR R4 4.0.1, `ndhm.in#6.5.0`) run on every parseable record; any `fatal` issue blocks |
| B6 | Sections of G and A differ | set of Section keys differs (title first, then section code) |

The validator's errors, warnings and information messages are returned as diagnostics, as the paper
specifies. Non-blocking findings from the built-in checks (missing required elements, atypical ResourceType for a Section, unreferenced
resources, uncoded entities) are returned as diagnostics.

## Stage 2 · Resource matching (§3.2.3, p. 6; Table 3a, p. 7) — `lib/esm/stages.ts` (`matchResources`)

Entities are the resources referenced from Sections whose ResourceType has an importance score.
Candidates: same ResourceType and `M1 = MATCH`.

- M1 `MATCH`: identical code, or the generated code is an ancestor of the ground-truth code at most two
  is-a levels up. `MISMATCH`: more specific, unrelated, or more than two levels up. `NOT COMPUTABLE`:
  a code is missing or unresolvable.
- One-to-one, whole record. Candidates are taken in order of: identical > parent > grandparent, then
  more matching fields (OQ6), then same Section, then document order.
- Output: `Matched_Pairs`, `Del`, `Ins`, plus every candidate with its reason.

## Stage 3 · Field comparison (§3.2.4, p. 6; Appendix A6, p. 24) — `lib/esm/stages.ts` (`comparePair`), `lib/esm/comparators.ts`

For each matched pair and each catalogue field present on either side: both present and equivalent →
**M**; both present and different → **S**; ground truth only → **D**; generated only → **I**. Absent
from both → not counted. Null or empty = absent. Every field has weight 1.

| Comparator | Rule |
| --- | --- |
| Q1 Quantity | value and unit identical after unit-spelling normalisation (`unit_aliases.json`); never converted |
| Q2 Status | codes identical |
| Q3 Interpretation | codes identical; extracted from text when only text is given |
| Q4 Default | coded → M1; numbers identical; dates identical after time-zone normalisation; free text → similarity ≥ threshold |

## Stage 4 · Hierarchical aggregation (§3.2.5, pp. 6–8; Appendix A7, p. 25)

**Entity** — `lib/esm/stages.ts` (`scoreEntity`)

    P_e = M / (M + S + I)        R_e = M / (M + S + D)

**Section** — `lib/esm/stages.ts` (`aggregateSections`, Eqs. 1–2)

    m_s^G = Σ_{g∈G_s} w_τ(g)     v_g = w_τ(g) / m_s^G     R_s = Σ_{g∈G_s} v_g · R_g
    m_s^A = Σ_{a∈A_s} w_τ(a)     v_a = w_τ(a) / m_s^A     P_s = Σ_{a∈A_s} v_a · P_a

`R_g` is the pair's Recall if the partner is referenced by the same Section, otherwise 0 (missed or
misfiled); `P_a` likewise. `R_s = 1` when `G_s` is empty, `P_s = 1` when `A_s` is empty.

**Artifact** — `lib/esm/stages.ts` (`aggregateArtifact`, Eqs. 3–5)

    α_s^R = W_s · m_s^G / Σ_s' W_s' · m_s'^G        R = Σ_s α_s^R · R_s
    α_s^P = W_s · m_s^A / Σ_s' W_s' · m_s'^A        P = Σ_s α_s^P · P_s
    ESM = 2PR / (P + R)                             (ESM = 0 if P + R = 0)

The two sides are normalised independently. Section F1 scores are never averaged. Numerically, R is
evaluated as `(Σ W·m^G·R_s) / (Σ W·m^G)` — the same expression with Eq. 4 substituted — so a perfect
record gives exactly 1.0.

## Worked example (Tables 3c–3g)

| Section | W | m^G | α^R | R_s | m^A | α^P | P_s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Chief complaints | 4 | 5 | 20/80 = 0.25 | 0.667 | 10 | 40/80 = 0.50 | 0.333 |
| Physical examination | 4 | 5 | 20/80 = 0.25 | 0.667 | 5 | 20/80 = 0.25 | 0.500 |
| Medications | 5 | 8 | 40/80 = 0.50 | 0.250 | 4 | 20/80 = 0.25 | 0.667 |

R = 0.4583, P = 0.4583, ESM = 0.4583 (reported as 0.46). Reproduced by
`frontend/tests/esm/running_example_v1_3.test.ts`; Appendix A9's pooled form is checked in the same file.

## Zero denominators

| Case | Value | Source |
| --- | --- | --- |
| `G_s` empty | R_s = 1 (weight 0) | paper |
| `A_s` empty | P_s = 1 (weight 0) | paper |
| P + R = 0 | ESM = 0 | paper |
| matched pair, M + S + I = 0 | P_e = 1 | implementation choice, by analogy |
| matched pair, M + S + D = 0 | R_e = 1 | implementation choice, by analogy |
| no scored entity on one side of the whole record | that side's artifact score = 1 | implementation choice, by analogy |

Each is recorded in `conventions_applied` on the affected result and listed in `/api/config`.
