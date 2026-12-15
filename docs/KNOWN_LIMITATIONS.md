# Known limitations, assumptions and unresolved questions

ESM v1.3 is a proposal. This file lists where this implementation had to decide something the paper
leaves open, where it deviates, and what it does not do. The machine-readable list is
`frontend/lib/esm/config/conventions.json`, served at `/api/config` and shown on the Resources page.

## One deviation from v1.3

**Identical codes that cannot be resolved still match.** Table 3a (p. 7) says M1 is NOT COMPUTABLE when
either code cannot be resolved. Only a 21-concept terminology subset ships here, so under the literal
rule almost every uploaded record would be entirely unmatched. Two identical codes from the same system
are therefore accepted as an exact match and flagged *unverified*; parent/grandparent matches always
require resolution. Set `ESM_STRICT_TERMINOLOGY=true` to apply the paper's rule literally. This does not
affect any published number: all codes in the shipped cases resolve.

## Not implemented

| Item | Paper | Status here |
| --- | --- | --- |
| HL7 FHIR reference validator with `ndhm.in#6.5.0` | §3.2.2 | **Integrated.** Every record evaluated through the API is run through `validator_cli.jar` (tested with 7.0.10) with the pinned package file; `fatal > 0` blocks, everything else is kept as diagnostics. Caveats: (1) the terminology server is disabled (`-tx n/a`) so that no part of a record leaves the machine, which means code-system and value-set bindings are **not** checked — set `ESM_VALIDATOR_TX` to a terminology server to enable that; (2) the jar is the latest release at download time, not a pinned version; (3) each new pair takes roughly 10–30 s because the validator loads its packages on every run; (4) on serverless hosting (Vercel) uploads are validated by HL7's hosted validator (`validator.fhir.org`), which runs whatever validator version HL7 deploys — its reports matched the pinned 7.0.10 jar exactly when tested, but a future HL7 release could add or reword messages; uploaded records are sent to that service. |
| SNOMED CT release and terminology server | A4.2 | Replaced by a hand-built subset. 197 of its 203 entries are marked `unverified` (182 were added for the synthetic patient cases): codes and is-a edges written from memory for the synthetic data. Only codes quoted in the paper/slides are marked as such. **Verify against an official release before any real use.** |
| Embedding comparator for free text (e.g. BERTScore) | §3.2.4, OQ3 | The paper pins no model or threshold. A deterministic lexical stand-in is used (phrase table + token F1 ≥ 0.6, with a rule that numbers and dosing frequency must agree). It reproduces the paper's free-text examples but is not a semantic model and will miss paraphrases outside its small lexicon. |
| UCUM library | A6 Q1 | A pinned alias table of common units, not full UCUM. |
| Pinned field catalogue | §3.2.1, A4.2 | The paper publishes no catalogue. `field_catalogue.json` covers every field the paper uses plus a conservative set of FHIR R4 elements. Changing it changes scores. |
| DiagnosticReportRecord, WellnessRecord | A5 | Not supported. Only `OPConsultRecord`. |
| Granularity collapse in general | §3.2.4, OQ4 | Implemented only for MedicationRequest structured `timing` versus dosage `text`. Counted as one field. |
| Nested sections, nested resources | OQ9 | Not scored; reported as diagnostics. Resources referenced by no Section are not scored. |
| Spoken quantities | A6 Q1 | Digits and standard number words ("five hundred milligrams"). Colloquial forms such as "one ten" are not parsed and count as a mismatch. |
| Bulk evaluation | — | One pair per request. |
| Persistent evaluation history | — | Results are not stored. The application has no database. |

## Decisions where the paper is silent or ambiguous

| Decision | Why |
| --- | --- |
| An interpretation present only in the generated entity is **S**, not I | A6 Q3 (p. 25) and Table A3.5 (p. 22) say it is a mismatch and that Precision *and* Recall fall; §3.2.4's general rule would say Insertion. |
| A status present only in the ground truth is **D** | A6 Q2 (p. 24) calls it a MISMATCH; §3.2.4 and Table A3.5 classify a missing field as Deletion. The general rule was followed. |
| Entity P = 1 when M+S+I = 0; R = 1 when M+S+D = 0 | Not defined; by analogy with the empty-Section convention. |
| Artifact P or R = 1 when that side has no scored entity at all | Not defined; same analogy. |
| Matching tie-breaks after "more matching fields": same Section, then document order | Needed for determinism (D7). The greedy precedence order does not globally maximise the number of pairs in every contrived case (OQ6). |
| `subject`/`patient` references match when both resolve to the same ResourceType | Ids are invariant by design; the paper does not define reference comparison. |
| Dates of different precision (date vs dateTime) do not match | No precision is assumed that a record does not state. |
| ResourceTypes with no Table 4 score (e.g. DocumentReference, Binary) are excluded | Table A8.1 lists them for the Document reference Section but Table 4 gives no score. |
| Sections not in Table 5 are scored with importance 1 and flagged | Table 5 lists twelve Sections. |
| FamilyMemberHistory is identified by its first condition code; Appointment by `serviceType` | The paper does not say which element identifies them. |
| Section identity: title first, then section code | The paper names Sections by title; section codes in config are an implementation aid from the ABDM IG and were written from memory. |

## Dataset caveats

- The reconstructed synthetic records pass the validator with fatal = 0 but are **not** ABDM-conformant: each
  reports roughly 25–30 non-blocking profile errors (for example missing elements the OPConsultRecord
  profiles require). They were written to reproduce the paper's field counts, not to be exemplary ABDM
  documents.

- The cases are reconstructions from the paper's descriptions, not TANUH's original files.
- The running-example records omit `subject`, exactly as the paper's tables do, so that the field counts
  match. The gate reports this as a non-blocking error.
- Scenario X8 (uncoded entity) has no published value.

## Open questions carried over from the paper

OQ1–OQ10 (White Paper §4.1, pp. 10–11) are unresolved by design and are presented to reviewers on the
Open Review page. The paper's own analysis flags three results that argue against the current design:
misfiling costs more than omission (OQ8), a low Section score hides a safety-critical allergy (OQ10),
and a ten-fold dose error costs no more than a wrong status (OQ1). All three reproduce here.

## Branding

The header logos (TANUH, Ministry of Education, IISc) were copied from the public assets of dpi.tanuh.ai, and the
Overview follows that site's layout conventions. Confirm with TANUH that these are the right files and that all
three institutions should appear on this site. The colour palette is still the one from the original brief.

## Operational

- Rate limiting is in-memory and per process.
- Fonts are fetched from Google Fonts at build time by `next/font`.
