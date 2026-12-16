# Architecture

## Principle

The ESM engine (`frontend/lib/esm/`) is the only place a metric is computed. It runs on the server, behind
the app's own API routes; the pages render the response and format numbers, and never derive a second
score. Explanatory pages quote the paper's worked example from `frontend/lib/content.ts`, clearly
labelled as the paper's example.

One Next.js project serves both the pages and the API:

```
Browser                                    Next.js server (Node.js runtime)
┌──────────────────────────┐   JSON   ┌──────────────────────────────────────────────────────────┐
│ /lab  LabWorkspace       │ ───────▶ │ app/api/evaluations/{dataset|upload}   POST              │
│   CaseLibrary, Preview   │          │ app/api/datasets/cases …               GET               │
│   Lab (3 comparators)    │ ◀─────── │ app/api/documents · app/api/config     GET               │
│ /resources PdfViewer     │          │   thin wrappers around lib/server/api.ts                 │
│ /review   summary + link │          │   (reviews are collected in an external Google Form)     │
└──────────────────────────┘          └───────────────┬───────────────────────┬──────────────────┘
                                                      ▼                       ▼
                                   lib/esm/engine.evaluate()        lib/server/hl7-validator
                                   — orchestration only             — java -jar validator_cli.jar
        gate → matching → field comparison → entity → Section → artifact     (ndhm.in#6.5.0)
                                   │                │
                        lib/esm/terminology   lib/esm/config (one EsmConfig object)
```

## Engine (`frontend/lib/esm/`)

- **Pure functions**, no web imports. `gate.ts` (Stage 1), `stages.ts` (matching, field comparison and the
  three aggregation levels), `comparators.ts` (Q1–Q4), `terminology.ts` (subset + rule M1), `sections.ts`
  (Composition traversal), `explainer.ts` (the trace), `engine.ts` (orchestration). Matching receives the
  Stage 3 tie-break as an injected function, so the modules stay independent.
- **`py.ts`** — the metric was first written and validated in Python. To keep every score, label and
  explanation identical, this module reproduces the places where Python and JavaScript differ: JSON parsing
  (ints vs floats, `NaN`, error messages for B1), float formatting (`repr`, `:.3f`, `:g` with
  round-half-even), `Decimal` equality, `datetime.fromisoformat`, `str()`, equality and string ordering.
  Engine code reads records only through `jsonLoads`, never `JSON.parse`.
- **`config/`** — every table lives in JSON with its provenance (document, table, page). `config.ts` loads
  them into one `EsmConfig`; no other module hardcodes a weight.
- **Replaceable edges** — `TerminologyService` (interface; local subset shipped) and `RecordValidator`
  (the gate's view of the HL7 validator; the server supplies the Java runner, tests a stub).
- **Result shape** — `EvaluationResult` (`frontend/lib/types.ts`) carries the gate result, entity views,
  matching (pairs, Del, Ins, every candidate with its M1 reason), field outcomes with raw values, entity
  scores, Section rows, artifact scores, and a `trace` list linking Artifact ESM → P/R → Sections →
  entities → fields. After a blocking gate failure all scoring fields are empty/`null` and `status` is
  `NOT_COMPARABLE`.

## Server (`frontend/lib/server/`, `frontend/app/api/`)

- **Route handlers** run on the Node.js runtime and are never cached (`dynamic = "force-dynamic"`). Each is
  a one-line wrapper around a function in `lib/server/api.ts`, wrapped by `handle()` which turns errors
  into JSON responses.
- **HL7 validator** — `hl7-validator.ts`. Each evaluation gets a `GateValidator` that answers in this order:
  1. **Stored reports** (`data/validator-reports/<sha256>.json`, read on demand) for every synthetic record, made with `validator_cli.jar`
     by `scripts/precompute-validator.ts`. A test fails if a library record is missing.
  2. **The local jar**, started as a child process (one run at a time, both records in one run), when Java
     and the jar are present.
  3. **A hosted validator** (`ESM_VALIDATOR_SERVICE_URL`, e.g. `validator.fhir.org`, the official
     validator-wrapper API) when they are not, as on Vercel. Same engine, same package, terminology server
     off; its reports are identical to the jar's (tested). Uploaded records are sent to it.
  If a record needs a live validator and none is available, `required` mode answers 503.
- **Serverless** — nothing needs a long-lived process. `next.config.mjs` traces the synthetic dataset, the
  PDFs and the stored reports into the functions that read them; evaluation routes allow 300 s.
  `vercel.json` places the functions in Mumbai (`bom1`).
- **Caching** — responses that depend only on the deployment carry `Vercel-CDN-Cache-Control` (one year;
  every deployment purges the CDN): the case library, records, downloads, documents, `/api/config` and
  library evaluations, which the Lab requests by `GET /api/evaluations/dataset/{case}/{variant}` (the POST
  form remains for API clients). Browsers always revalidate. Errors and uploads are `no-store`.
- **Process-wide state** — the validator caches, rate-limit windows and settings live on `globalThis`,
  because Next.js bundles each route separately.

## Security and privacy

| Concern | Handling |
| --- | --- |
| Uploads | Sent as JSON text and evaluated for that request only. With the local validator they are read from a private temporary directory (mode 0700) that is deleted as soon as it exits. With a hosted validator (`ESM_VALIDATOR_SERVICE_URL`) they are sent to that service, and the upload panel says so. Never stored by this app, never served at a URL |
| Validator | `lib/server/hl7-validator.ts` runs `validator_cli.jar` with `ndhm.in#6.5.0` on every record; terminology server off by default so nothing leaves the machine; results cached in memory by SHA-256; reports for the synthetic library ship with the app. `ESM_HL7_VALIDATOR=required` (default) returns 503 rather than score an unvalidated record |
| Size limits | 2 MB per record (`ESM_MAX_UPLOAD_BYTES`), enforced client-side, on the request body and per field |
| Validation | Every request body is checked field by field (`lib/server/http.ts`); case/variant ids restricted to `[A-Za-z0-9_-]`; dataset paths confined to the dataset folder |
| Logs | Ids, sizes, statuses and hashes only; validation errors never echo submitted values (tested) |
| Rate limiting | In-memory sliding window per client: 60/min general, 20/min evaluations (use a shared limiter in front of several instances) |
| Errors | Generic messages to the client; details stay server-side |
| Feedback | Not collected by this application; `/review` links to an external form (`NEXT_PUBLIC_REVIEW_FORM_URL`). Nothing is stored server-side |
| Secrets | None in code; only `NEXT_PUBLIC_REVIEW_FORM_URL` reaches the browser. `ESM_*` settings are read by the server only |

No compliance or certification is claimed.

## Frontend

- App Router pages are server components; interactive parts are client components.
- **Motion** — Framer Motion with `MotionConfig reducedMotion="user"`. Revealed elements carry
  `data-reveal`, and CSS forces them visible under `prefers-reduced-motion` and when JavaScript is off.
  Score counters animate only to a value the API returned, and the final value is in the DOM from
  the first render. The progress indicator shows only while a request is in flight.
- **Calculation popovers** — `components/ui/CalcInfo.tsx`. Each ⓘ button shows the formula, the numbers
  substituted into it, the result and the reference. In the dashboard the content is looked up by id in the
  engine's `trace`; on the landing page it quotes the paper's worked example.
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
- **Bulk evaluation**: `lib/esm/engine.evaluate` is stateless; a batch route can map over pairs.
- **Real terminology**: implement `TerminologyService` against a pinned SNOMED CT release.
