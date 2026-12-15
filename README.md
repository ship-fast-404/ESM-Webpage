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

Every number shown on the site is computed by the backend engine; the frontend never calculates a score.

## Tech stack

- **Frontend:** Next.js 16, React 19, TypeScript, Tailwind CSS, Framer Motion
- **Backend:** Python, FastAPI, Pydantic; no database
- **Validation:** the official HL7 FHIR validator with the ABDM package `ndhm.in#6.5.0`
- **Tests:** pytest (225 tests) and a headless-Chrome end-to-end suite (199 checks)

## Getting started

Requirements: Python 3.11+, Node.js 20+, and Java 17+ (for the HL7 validator).
Python packages are listed in `requirements.txt`, frontend packages in `frontend/package.json`.

### 1. HL7 validator (once)

```bash
backend/scripts/setup_validator.sh   # downloads validator_cli.jar and ndhm.in-6.5.0.tgz into backend/vendor/
```

Without these files the API answers 503 rather than score unvalidated records. The first evaluation of
a new pair takes roughly 10–30 seconds.

### 2. Backend — http://localhost:8000

```bash
python3 -m venv backend/.venv
backend/.venv/bin/pip install -r requirements.txt    # all Python dependencies, from the repository root
cd backend
cp .env.example .env
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Interactive API documentation is served at `/docs`.

### 3. Frontend — http://localhost:3000

```bash
cd frontend
npm install
cp .env.example .env.local
npm run dev            # or: npm run build && npm run start
```

## Configuration

All configuration is by environment variable. No secrets are needed.

| Variable | Where | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | Address of the backend (default `http://localhost:8000`) |
| `NEXT_PUBLIC_REVIEW_FORM_URL` | `frontend/.env.local` | Link to the open review form |
| `ESM_CORS_ORIGINS` | `backend/.env` | Frontend addresses allowed to call the API |
| `ESM_HL7_VALIDATOR` | `backend/.env` | `required` (default), `optional` or `off` |

The full list, with defaults, is in `backend/.env.example` and `frontend/.env.example`.

## Tests

```bash
cd backend && .venv/bin/python -m pytest     # 225 tests, about 70 s
cd frontend && npm run test:e2e              # 199 browser checks; needs both servers running and a local Chrome
```

The latest results are in [`docs/TEST_REPORT.md`](docs/TEST_REPORT.md).

## Project structure

```
.
├── backend/
│   ├── app/
│   │   ├── api/          evaluation, dataset and document routes
│   │   ├── esm/          the metric, one module per stage
│   │   ├── config/       versioned v1.3 tables: weights, field catalogue, conventions, terminology subset
│   │   ├── models/       request and result models
│   │   ├── services/     validation, terminology, dataset, documents
│   │   └── utils/        hashing, logging, rate limiting
│   ├── scripts/          setup_validator.sh
│   ├── tests/
│   └── vendor/           HL7 validator files (downloaded, not committed)
├── frontend/
│   ├── app/              the five pages
│   ├── components/       landing, methodology, lab, pdf-viewer, layout, ui
│   ├── lib/              API client, types, paper content with page references
│   ├── public/           PDFs, logos, slide images, narration audio
│   ├── scripts/          asset tools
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
| An importance score | `backend/app/config/resource_type_weights.json`, `section_weights.json` |
| Which fields are scored | `backend/app/config/field_catalogue.json` |
| A convention where the paper is silent | `backend/app/config/conventions.json` |
| Terminology concepts | `backend/app/config/terminology/snomed_subset.json` |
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
