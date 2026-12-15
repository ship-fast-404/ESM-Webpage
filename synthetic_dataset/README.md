# Synthetic dataset

Every record here is synthetic. Nothing is derived from a real patient.

- `catalogue.json` — case and variant metadata shown in the Evaluation Lab, including the published
  expected values each variant is tested against.
- `ground_truth/<case_id>.json` — the clinician-authored side (one per case).
- `generated_variants/<case_id>/<variant_id>.json` — generated/tampered records. A variant may be
  deliberately invalid (e.g. `X10-unparseable-json`).
- `build_dataset.py` — regenerates everything: `python3 synthetic_dataset/build_dataset.py`.
- `patients_extra.py` — the specifications of patients 11–25 and of the twenty upload pairs written to
  `additional_emrs/` (see the README there). Running the build also adds their codes to the terminology subset.

| Case | Source | Variants |
| --- | --- | --- |
| `ESM-RUN-001` | White Paper Figure 3, Tables 3b–3g; Presentation slides 6–11 | 1 |
| `ESM-A3-001` | White Paper Appendix A3, Tables A3.1–A3.5 | 21 |
| `ESM-SYN-001` … `ESM-SYN-025` | Written for the Evaluation Lab; **not** from the white paper | 1 each |

The twenty-five `ESM-SYN` cases are twenty-five different synthetic patients. Each has one AI-generated
record. Patients 1–10 carry a mix of errors; patients 11–25 each carry one of the error patterns studied in
the white paper's sensitivity analysis (reordering and rewording, a missed or fabricated entity, a dose or
status error, a misfiled entity, a duplicated prescription, a missing Section, a broken reference, …) or a
combination. Two of them (18 and 25) are deliberately refused by the gate. They have **no published
reference score**: `expected.esm` is `null` and the Lab shows whatever the engine computes. Their SNOMED CT
codes were written from memory and are marked `unverified` in the terminology subset.

These are reconstructions from the paper's scenario descriptions, not TANUH's original test files.
Replace them with the originals when available.

## Adding a case

1. Put the ground truth in `ground_truth/` and each variant in `generated_variants/<case_id>/`.
2. Add an entry to `catalogue.json` (copy an existing one). Ids may use letters, digits, `_` and `-`.
   `expected` is optional per value; use `null` where nothing is published.
3. Add any new SNOMED CT codes to `frontend/lib/esm/config/snomed_subset.json`, otherwise
   identical codes still match (flagged unverified) but parent/grandparent matches cannot be found.
4. Run `npm test` in `frontend/`: `tests/esm/appendix_a3_scenarios.test.ts` checks every catalogue entry that has expected values.

If you regenerate with `build_dataset.py`, add the case there instead, or your manual edits to
`catalogue.json` will be overwritten.
