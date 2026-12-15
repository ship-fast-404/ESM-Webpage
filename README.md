# TANUH ESM — EMR Similarity Metric

A research and review website for **ESM v1.3**, a *proposed* way to check an AI-written electronic medical
record (EMR) against the record a clinician would have written. The site explains the method, lets
reviewers run it on synthetic records, and collects feedback through an open review form.

> **ESM is a proposal under review.** It is not an established or certified clinical standard.
> The Evaluation Lab accepts synthetic or appropriately de-identified test records only. Do not upload
> real patient information.

## What the site contains

| Page | What it does |
| --- | --- |
| **Overview** (`/`) | The idea in plain words for clinicians and AI teams, with animated explainers and the planned next steps |
| **Methodology** (`/methodology`) | The four stages of ESM, followed step by step on a worked example |
| **Evaluation Lab** (`/lab`) | Compare two records and see where every lost point comes from; 25 synthetic patients are built in, and you can upload your own pair |
| **Open Review** (`/review`) | What we want reviewers' views on, and the link to the review form |
| **Resources** (`/resources`) | The white paper, the presentation and the importance-score tables |

## How ESM works, in brief

ESM compares two structured records (ABDM `OPConsultRecord`, FHIR R4) in four stages:

1. **Compatibility gate** — reject records that cannot be compared.
2. **Resource matching** — pair up entities that are the same clinical item.
3. **Field comparison** — classify every field of a pair as Match, Substitution, Deletion or Insertion.
4. **Weighted aggregation** — roll the results up into Precision, Recall and ESM, counting clinically
   important items more.

Every number shown on the site is computed by the ESM engine (`frontend/lib/esm/`), which runs on the server
behind the app's own API routes; the pages never calculate a score.

## Tech stack

- **App:** one Next.js 16 project: React 19, TypeScript, Tailwind CSS, Framer Motion. The evaluation API
  is served by its route handlers (`frontend/app/api/`); no separate backend, no database
- **Validation:** the official HL7 FHIR validator with the ABDM package `ndhm.in#6.5.0`, run by the
  server as a Java child process
- **Tests:** Vitest (225 tests) and a headless-Chrome end-to-end suite (199 checks)

## Getting started

Requirements: Node.js 20+ and Java 17+ on the machine that runs the server (for the HL7 validator).

```bash
cd frontend
npm install
npm run setup:validator   # once: downloads validator_cli.jar and ndhm.in-6.5.0.tgz into frontend/vendor/
cp .env.example .env.local
npm run dev               # http://localhost:3000   (or: npm run build && npm start)
```

Without the validator files the API answers 503 rather than score unvalidated records. On start-up the
server validates the synthetic library in the background (about a minute); after that library cases
answer from cache. The first evaluation of a new uploaded pair takes roughly 10–30 seconds.

The site needs a Node.js server (not a static export or a serverless function), because the API starts a
Java process. Any host that can run `npm start` with Java installed works, for example a container.

## Configuration

All configuration is by environment variable. No secrets are needed.

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_REVIEW_FORM_URL` | `frontend/.env.local` | Link to the open review form |
| `ESM_HL7_VALIDATOR` | `frontend/.env.local` | `required` (default), `optional` or `off` |
| `ESM_JAVA_PATH` | `frontend/.env.local` | Java to use (default: Homebrew OpenJDK, then `java` on `PATH`) |

`ESM_*` variables are read by the server only. The full list, with defaults, is in `frontend/.env.example`.

## Tests

```bash
cd frontend
npm test            # 225 tests, about 70 s (the two real-validator tests are skipped if Java or the jar is missing)
npm run test:e2e    # 199 browser checks; needs the app running (npm run build && npm start) and a local Chrome
```

The latest results are in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## Project structure

```
.
├── frontend/             the Next.js app (everything that runs)
│   ├── app/              the five pages, and app/api/ — the evaluation, dataset and document routes
│   ├── components/       landing, methodology, lab, pdf-viewer, layout, ui
│   ├── lib/
│   │   ├── esm/          the metric: gate, matching, comparators, aggregation, trace
│   │   │   └── config/   versioned v1.3 tables: weights, field catalogue, conventions, terminology subset
│   │   ├── server/       API logic: HL7 validator runner, dataset, documents, limits, settings
│   │   └── …             API client, types, paper content with page references
│   ├── instrumentation.ts  warms the validator cache when the server starts
│   ├── public/           PDFs, logos, slide images, narration audio
│   ├── scripts/          setup-validator.sh and asset tools
│   ├── tests/            Vitest: engine (tests/esm) and API + validator (tests/api)
│   ├── vendor/           HL7 validator files (downloaded, not committed)
│   └── e2e/              browser test suite
├── synthetic_dataset/
│   ├── ground_truth/ · generated_variants/ · catalogue.json    records loaded in the Evaluation Lab
│   ├── additional_emrs/  20 more record pairs for the Lab's upload panel
│   └── build_dataset.py  regenerates all of the above
└── docs/                 architecture, metric calculation, known limitations, test report
```

## Where to change things

| To change… | Edit |
| --- | --- |
| An importance score | `frontend/lib/esm/config/resource_type_weights.json`, `section_weights.json` |
| Which fields are scored | `frontend/lib/esm/config/field_catalogue.json` |
| A convention where the paper is silent | `frontend/lib/esm/config/conventions.json` |
| Terminology concepts | `frontend/lib/esm/config/snomed_subset.json` |
| Synthetic records | `synthetic_dataset/` (see its README) |
| The PDFs | `frontend/public/documents/` |
| Header logos | `frontend/public/images/logos/` and `frontend/components/layout/SiteHeader.tsx` |
| Brand colours | `frontend/tailwind.config.ts`, `frontend/app/globals.css` |

## Verified against the white paper

- **Running example** (Tables 3b–3g): Precision 0.458, Recall 0.458, ESM 0.46, with every intermediate
  Section value asserted.
- **Sensitivity analysis** (Appendix A3): all 17 scored scenarios and 3 gate failures match
  Tables A3.2–A3.4 to three decimals.

## Read before relying on a score

[`docs/KNOWN_LIMITATIONS.md`](docs/KNOWN_LIMITATIONS.md) lists every assumption, the one deviation from
v1.3, and what is not implemented. The most important points:

- The terminology table is a small hand-built subset, not a SNOMED CT release. Most of its codes are
  unverified and must be checked against an official release before any real use.
- Free text is compared with a deterministic lexical stand-in, not a semantic model.
- All records in this repository are synthetic. Their clinical content has not been reviewed by a clinician.

## Further reading

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — how the pieces fit together
- [`docs/METRIC_CALCULATION.md`](docs/METRIC_CALCULATION.md) — the calculation, stage by stage
- [`frontend/public/documents/ESM_White_Paper_v1.3.pdf`](frontend/public/documents/ESM_White_Paper_v1.3.pdf) — the white paper

## Acknowledgement

Developed under TANUH's Voice to Medical Records (V2MR) initiative.
