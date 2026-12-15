# Architecture

## Principle

The backend is the only place a metric is computed. The frontend renders the response and formats
numbers; it never derives a second score. Explanatory pages quote the paper's worked example from
`frontend/lib/content.ts`, clearly labelled as the paper's example.

```
Browser (Next.js)                          FastAPI
┌──────────────────────────┐   JSON   ┌──────────────────────────────────────────┐
│ /lab  LabWorkspace       │ ───────▶ │ api/evaluation_routes  POST /api/evaluations/{dataset|upload}
│   CaseLibrary, Preview   │          │ api/dataset_routes     GET  /api/datasets/cases …
│   Lab (3 comparators)    │ ◀─────── │ api/document_routes    GET  /api/documents
│ /resources PdfViewer     │          │ GET /api/config  (weights, catalogue, conventions)
│ /review   summary + link │          │   (reviews are collected in an external Google Form)
└──────────────────────────┘          └───────────────┬──────────────────────────┘
                                                      ▼
                                   esm/esm_engine.evaluate()  — orchestration only
        stage_1 gate → stage_2 matching → stage_3 fields → stage_4 entity → stage_5 Section → stage_6 artifact
                                   │                │
                    services/terminology_service   config/esm_v1_3 (one EsmConfig object)
```

## Backend

- **`esm/`** — pure functions, no web or database imports. Each stage takes explicit inputs and returns
  a Pydantic model. `stage_2` receives the Stage 3 tie-break as an injected callable, so the modules stay
  independent. `terminology_matcher.py` and `field_comparators.py` are testable on their own.
- **`config/`** — every table lives in JSON with its provenance (document, table, page). `esm_v1_3.py`
  loads them into one frozen `EsmConfig`; no other module hardcodes a weight.
- **`services/`** — replaceable edges: `TerminologyService` (protocol; local subset shipped),
  `fhir_validation_service` (built-in structural diagnostics), `DatasetService`.
- **`models/`** — the response contract, mirrored by `frontend/lib/types.ts`.
- **Result shape** — `EvaluationResult` carries the gate result, entity views, matching (pairs, Del, Ins,
  every candidate with its M1 reason), field outcomes with raw values, entity scores, Section rows,
  artifact scores, and a `trace` list linking Artifact ESM → P/R → Sections → entities → fields.
  After a blocking gate failure all scoring fields are empty/`null` and `status` is `NOT_COMPARABLE`.

## Security and privacy

| Concern | Handling |
| --- | --- |
| Uploads | Sent as JSON text and evaluated for that request only. The HL7 validator reads them from a private temporary directory (mode 0700) that is deleted as soon as it exits. Never stored, never served at a URL |
| Validator | `services/hl7_validator_service.py` runs `validator_cli.jar` with `ndhm.in#6.5.0` on every record; terminology server off by default so nothing leaves the machine; results cached in memory by SHA-256; the synthetic library is validated once at startup. `ESM_HL7_VALIDATOR=required` (default) returns 503 rather than score an unvalidated record |
| Size limits | 2 MB per record (`ESM_MAX_UPLOAD_BYTES`), enforced client-side, by a body-size middleware and per field |
| Validation | Pydantic models on every request; case/variant ids restricted to `[A-Za-z0-9_-]`; dataset paths confined to the dataset folder |
| Logs | Ids, sizes, statuses and hashes only; validation errors never echo submitted values (tested) |
| Rate limiting | In-memory sliding window per client: 60/min general, 20/min evaluations (use a shared limiter behind multiple workers) |
| Errors | Generic messages to the client; details stay server-side |
| Feedback | Not collected by this application; `/review` links to an external form (`NEXT_PUBLIC_REVIEW_FORM_URL`). Nothing is stored server-side |
| Secrets | None in code; only `NEXT_PUBLIC_API_URL` and `NEXT_PUBLIC_REVIEW_FORM_URL` reach the browser |

No compliance or certification is claimed.

## Frontend

- App Router pages are server components; interactive parts are client components.
- **Motion** — Framer Motion with `MotionConfig reducedMotion="user"`. Revealed elements carry
  `data-reveal`, and CSS forces them visible under `prefers-reduced-motion` and when JavaScript is off.
  Score counters animate only to a value the backend returned, and the final value is in the DOM from
  the first render. The progress indicator shows only while a request is in flight.
- **Calculation popovers** — `components/ui/CalcInfo.tsx`. Each ⓘ button shows the formula, the numbers
  substituted into it, the result and the reference. In the dashboard the content is looked up by id in the
  backend `trace`; on the landing page it quotes the paper's worked example.
- **Evaluation Lab** — `components/lab/`. `model.ts` rearranges one evaluation response into Sections →
  rows (matched pair, missed, fabricated, misfiled) and looks up each entity's resource in the two files;
  it computes no score. The pair is chosen from one dropdown (or uploaded). Three views render that model: `JsonCompare.tsx`
  (side-by-side FHIR: one collapsible row per ground-truth resource beside its AI counterpart, opening to
  the two resources with fields tinted by outcome), `TableCompare.tsx` (field details: one flat, filterable
  row per code and field comparison, then entity and Sections-to-record tables) and `TreeCompare.tsx` (metric
  tree: the white paper's bottom-up aggregation as boxes and arrows, fields → entity → Section → record →
  ESM, with the calculation for the selected box). Every number comes from the response and
  every working shown comes from its `trace`.
- **Accessibility** — skip link, visible focus, keyboard-operable tabs (arrow/Home/End), labelled form
  controls, `aria-live` regions for results; outcomes and statuses use letter + icon + word, and the
  weight chart uses solid vs hatched bars, so nothing depends on colour alone.
- **PDF viewer** — `react-pdf` (PDF.js), loaded client-side only. The worker is copied from the installed
  `pdfjs-dist` into `public/` by `scripts/copy-pdf-worker.mjs` (runs on install, dev and build), so it is
  served locally and always matches the library version. Load failures show an error with open/download
  links. Citations across the site deep-link to `/resources?doc=…&page=…`.

## Extending

- **Another artifact** (e.g. DiagnosticReportRecord): add its Section table, field catalogue and
  importance scores as new config, a LOINC rule in the matcher, and a decision on nested resources (OQ9).
  Do not add it to `SUPPORTED_ARTIFACTS` until its own perturbation suite passes.
- **Bulk evaluation**: `esm_engine.evaluate` is stateless; a batch endpoint can map over pairs.
- **Real terminology**: implement `TerminologyService` against a pinned SNOMED CT release.
