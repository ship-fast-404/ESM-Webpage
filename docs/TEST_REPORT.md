# Test report

Run on 2026-12-15 · Node 26.14 · Next.js 16.5 · Vitest 3.2 · OpenJDK 21 · headless Chrome.
Raw output: `test-reports/vitest.txt`, `test-reports/e2e-browser.txt`.

| Suite | Result |
| --- | --- |
| Engine and API (`npm test`, Vitest) | **232 passed**, 0 failed (includes the real HL7 validator with `ndhm.in#6.5.0`); the live comparison with the hosted validator also passes when enabled (`ESM_TEST_VALIDATOR_SERVICE`) |
| Browser end-to-end (`npm run test:e2e`) | **199 passed**, 0 failed, 0 console errors (run with the Vercel set-up: no Java, hosted validator) |
| Production build (`next build`) | compiles, type-checks, 5 pages and 9 API routes |

## Port from Python

The engine and API were first written in Python (FastAPI). Before the Python code was removed, the
TypeScript engine was checked against it on 2,589 record pairs: the 47 library pairs plus 2,542 randomly
mutated ones. Every pair the Python engine completed (1,071) produced an identical result, field by field
(scores, gate checks, labels, explanations and trace); every input that made the Python engine raise an
error (1,518 malformed records) also raises in TypeScript. With the real HL7 validator in the loop, all 47
library pairs returned identical responses from both servers, including every validator diagnostic.

## Acceptance against the documents

| Reference | Expected | Obtained |
| --- | --- | --- |
| Running example, Table 3g / slide 11 | P 0.458 · R 0.458 · ESM 0.46 | P 0.4583 · R 0.4583 · ESM 0.4583 |
| Table 3f Section values | R_s 0.67 / 0.67 / 0.25 · P_s 0.33 / 0.50 / 0.67 | identical |
| Table 3g weights | α^R 0.25 / 0.25 / 0.50 · α^P 0.50 / 0.25 / 0.25 · Σ = 80 | identical |
| Table A3.1 baseline | 7 Sections · 12 entities · 42 fields | identical (Σ W·m = 194) |
| Table A3.2, scenarios A–I and B+C+D | 9 scored values, 1 gate failure | all match to 3 decimals |
| Table A3.3 edge cases | 0.991 · 0.951 · 0.897 · 0.987 · 0.983 | all match |
| Table A3.4 per-Section detail | 14 rows of m^G/m^A, α^R/α^P, P, R | all match |
| Appendix A3 text | allergy omitted → 0.974 | 0.974 |
| Appendix A9 | pooled weighting equals hierarchical | equal |

## Checklist from the brief

| # | Requirement | Covered by | Result |
| --- | --- | --- | --- |
| 1 | Each metric stage independently | `tests/esm/stage_1…6_*.test.ts` | pass |
| 2 | Full pipeline end to end | `running_example_v1_3.test.ts`, `appendix_a3_scenarios.test.ts`, `tests/api/api.test.ts`, browser Lab flow | pass |
| 3 | v1.3 worked example | `running_example_v1_3.test.ts` (7 tests incl. intermediates and trace) | pass |
| 4 | Blocking compatibility failures | `stage_1_compatibility.test.ts` B1–B5; variants X9, X10 | pass |
| 5 | Section mismatches | B6 missing / extra / order-insensitive; variant H | pass |
| 6 | Exact and hierarchical SNOMED CT matching | the M1 Table 3a tests (exact, parent, grandparent, >2 levels, more specific, unrelated), asymmetry | pass |
| 7 | Duplicate entities | `test_duplicate_entities_match_one_to_one`, variant X1 | pass |
| 8 | Missing and fabricated entities | variants B, D, I; `test_omission_lowers_only_recall…` | pass |
| 9 | All four comparators | `test_q1…q4_*` (30 cases) | pass |
| 10 | Empty Sections, zero denominators | `test_empty_side_conventions`, `test_zero_denominators…`, `test_record_with_no_entities…` | pass |
| 11 | Incorrect Section placement | `test_misfiled_entity…`, variant E | pass |
| 12 | Independent G and A aggregation weights | `test_ground_truth_and_generated_weights_are_normalised_independently` | pass |
| 13 | Failed gate never returns an ESM | `test_failed_gate_never_returns_a_score`, `test_gate_failure_returns_not_comparable…`, browser | pass |
| 14 | Embedded PDF viewing and downloads | browser: both PDFs render, page nav, zoom, jump-to, deep link, download bytes, error fallback | pass |
| 15 | Mobile and desktop layouts | browser: 5 routes at 1440×900 and 390×844, no horizontal overflow, mobile menu | pass |
| 16 | Keyboard and reduced motion | browser: skip link, Tab order, tab-list keys, Escape; reduced-motion content and scores visible at once | pass |

Also tested in the browser: the ⓘ calculation popovers (hero, overview, Section table, entity scores; open, content, Escape), the side-by-side comparison in table and JSON form including missed and fabricated entities, and the landing page's stage explorer, approach matrix and scenario chart.

HL7 validator (`tests/api/hl7_validator.test.ts`, 17 tests): both records validated in one run; `fatal > 0` blocks and returns no score; the paper's "fatal 0, error 1, warning 197" case passes with all 198 messages kept as diagnostics; unparseable JSON fails B1 and only the other record is sent; the API returns 503 when the required validator is missing; and the real `validator_cli.jar` with `ndhm.in#6.5.0` reports fatal = 0 on the running example, which then scores 0.46.

Also tested: upload confirmation and size limit, rate limiting (429), uploaded content absent from logs
and error responses, config tables equal to Tables 4 and 5, determinism,
invariance to ids / ordering, swap asymmetry, monotonic improvement when errors are fixed.

## Not tested

- A tablet-width viewport specifically (layouts are fluid between the two tested widths).
- Browsers other than Chrome; real assistive technology (screen readers).
- The full-screen button (the Fullscreen API is unavailable in headless Chrome).
- PostgreSQL persistence.
- Terminology-binding validation (the validator's terminology server is disabled) and anything needing a real SNOMED CT release.
