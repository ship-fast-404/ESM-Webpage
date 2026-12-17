// Editorial content quoted or paraphrased from the ESM v1.3 documents.
// Page numbers: ESM White Paper v1.3 (26 pages). Slide numbers: Presentation v1.3 (13 slides).
// Worked-example figures here are quoted from the paper for explanation only; live results come from the evaluation API.

export const DOCS = {
  whitePaper: { id: "white-paper", title: "EMR Similarity Metric — White Paper v1.3", short: "White Paper", url: "/documents/ESM_White_Paper_v1.3.pdf", pages: 26, unit: "page" },
  presentation: { id: "presentation", title: "EMR Evaluation Metric — Presentation v1.3", short: "Presentation", url: "/documents/EMR_Evaluation_Metric_v1.3.pdf", pages: 13, unit: "slide" },
} as const;

export type DocKey = keyof typeof DOCS;
export interface Ref { doc: DocKey; locator: string; page: number }

export const NAV = [
  { href: "/", label: "Overview" },
  { href: "/methodology", label: "Methodology" },
  { href: "/lab", label: "Evaluation Lab" },
  { href: "/resources", label: "Resources" },
  { href: "/review", label: "Open Review" },
];

export const FOOTER_NAV = [NAV[0], { href: "/#motivation", label: "Motivation" }, ...NAV.slice(1)];

export const STAGES = [
  {
    id: "gate", number: 1, name: "Compatibility Gate", short: "Gate",
    summary: "Both records must pass FHIR/ABDM validity checks and list exactly the same Sections. Otherwise the pair is reported as not comparable.",
    output: "Pass, or not comparable",
    refs: [{ doc: "whitePaper", locator: "§3.2.2", page: 4 }, { doc: "presentation", locator: "Slide 5", page: 5 }] as Ref[],
  },
  {
    id: "matching", number: 2, name: "Resource Matching", short: "Match",
    summary: "Entities are paired when they have the same ResourceType and the same SNOMED CT code, or the generated code is a more generic one.",
    output: "Matched pairs · missed · fabricated",
    refs: [{ doc: "whitePaper", locator: "§3.2.3", page: 6 }, { doc: "presentation", locator: "Slide 7", page: 7 }] as Ref[],
  },
  {
    id: "fields", number: 3, name: "Field Comparison", short: "Compare",
    summary: "For each matched pair, every evaluatable field is classified as Match, Substitution, Deletion or Insertion by a datatype-specific comparator.",
    output: "M · S · D · I per field",
    refs: [{ doc: "whitePaper", locator: "§3.2.4", page: 6 }, { doc: "presentation", locator: "Slide 8", page: 8 }] as Ref[],
  },
  {
    id: "aggregation", number: 4, name: "Weighted Aggregation", short: "Aggregate",
    summary: "Precision and Recall are combined from entities to Sections to the whole record, weighted by ResourceType and Section importance. ESM is their F1.",
    output: "Precision · Recall · ESM",
    refs: [{ doc: "whitePaper", locator: "§3.2.5", page: 6 }, { doc: "presentation", locator: "Slides 9–11", page: 9 }] as Ref[],
  },
] as const;

export const PRINCIPLES = [
  { title: "Clinically informed", body: "Importance scores rated by clinicians decide how far each error moves the score. A missed medication weighs more than a missed appointment.", ref: { doc: "whitePaper", locator: "§3.3", page: 9 } as Ref },
  { title: "FHIR native", body: "ESM follows the structure ABDM already defines — Artifact, Sections, ResourceType entities and fields — and compares coded concepts rather than strings.", ref: { doc: "whitePaper", locator: "§2", page: 2 } as Ref },
  { title: "Hierarchical", body: "Precision and Recall are computed for each entity, then each Section, then the whole record, and kept apart until the final F1.", ref: { doc: "whitePaper", locator: "§3.2.5", page: 6 } as Ref },
  { title: "Transparent and auditable", body: "Every comparison is rule-based, with no LLM judge. Each point lost can be traced to the Section, entity and field where it occurred.", ref: { doc: "whitePaper", locator: "App. A2, D6–D7", page: 17 } as Ref },
];

// Running example, quoted from White Paper Tables 3b–3g (pp. 7–10) and Presentation slides 6–11.
export const EXAMPLE = {
  sections: ["Chief complaints", "Physical examination", "Medications"],
  truth: [
    { id: "g1", section: 0, type: "Condition", name: "Type 2 diabetes mellitus", code: "44054006", w: 5 },
    { id: "g2", section: 1, type: "Observation", name: "Systolic blood pressure", code: "271649006", w: 5 },
    { id: "g3", section: 2, type: "MedicationRequest", name: "Metformin", code: "109081006", w: 4 },
    { id: "g4", section: 2, type: "MedicationRequest", name: "Glimepiride", code: "325259007", w: 4 },
  ],
  generated: [
    { id: "a1", section: 0, type: "Condition", name: "Diabetes mellitus", code: "73211009", w: 5 },
    { id: "a2", section: 0, type: "Condition", name: "Foot swelling", code: "297142003", w: 5 },
    { id: "a3", section: 1, type: "Observation", name: "Systolic blood pressure", code: "271649006", w: 5 },
    { id: "a4", section: 2, type: "MedicationRequest", name: "Metformin", code: "109081006", w: 4 },
  ],
  pairs: [
    { g: "g1", a: "a1", relation: "Generalisation", note: "c(a1) is the parent of c(g1)" },
    { g: "g2", a: "a3", relation: "Exact match", note: "Identical concept on both sides" },
    { g: "g3", a: "a4", relation: "Exact match", note: "Identical concept on both sides" },
  ],
  missed: ["g4"],
  fabricated: ["a2"],
  fieldTables: [
    {
      pair: "(g1, a1)", title: "Condition · Type 2 diabetes mellitus vs Diabetes mellitus", table: "Table 3c", page: 8,
      rows: [
        { field: "clinicalStatus", g: "active", a: "relapse", q: "Q2", outcome: "S" },
        { field: "onsetDateTime", g: "2017-08-23", a: "2017-08-23", q: "Q4 (date)", outcome: "M" },
        { field: "note", g: "“Poorly controlled, reports increased thirst”", a: "“Diabetes not well controlled; complains of excessive thirst”", q: "Q4 (free text)", outcome: "M" },
      ],
      p: "2 / (2 + 1 + 0) = 0.67", r: "2 / (2 + 1 + 0) = 0.67",
    },
    {
      pair: "(g2, a3)", title: "Observation · Systolic blood pressure", table: "Table 3d", page: 8,
      rows: [
        { field: "status", g: "final", a: "final", q: "Q2", outcome: "M" },
        { field: "valueQuantity", g: "148 mmHg", a: "148 mmHg", q: "Q1", outcome: "M" },
        { field: "interpretation", g: "H (High)", a: "N (Normal)", q: "Q3", outcome: "S" },
        { field: "bodySite", g: null, a: "Right arm", q: "—", outcome: "I" },
      ],
      p: "2 / (2 + 1 + 1) = 0.50", r: "2 / (2 + 1 + 0) = 0.67",
    },
    {
      pair: "(g3, a4)", title: "MedicationRequest · Metformin", table: "Table 3e", page: 9,
      rows: [
        { field: "status", g: "active", a: "active", q: "Q2", outcome: "M" },
        { field: "intent", g: "order", a: "order", q: "Q2", outcome: "M" },
        { field: "doseQuantity", g: "500 mg", a: "50 mg", q: "Q1", outcome: "S" },
        { field: "timing", g: "twice daily", a: null, q: "—", outcome: "D" },
      ],
      p: "2 / (2 + 1 + 0) = 0.67", r: "2 / (2 + 1 + 1) = 0.50",
    },
  ],
  aggregation: [
    { section: "Chief complaints", W: 4, mG: 5, mA: 10, wR: 20, wP: 40, aR: "20/80 = 0.25", aP: "40/80 = 0.50", Rs: "1.00 × 0.67 = 0.67", Ps: "0.50 × 0.67 + 0.50 × 0 = 0.33", R: "0.67", P: "0.33" },
    { section: "Physical examination", W: 4, mG: 5, mA: 5, wR: 20, wP: 20, aR: "20/80 = 0.25", aP: "20/80 = 0.25", Rs: "1.00 × 0.67 = 0.67", Ps: "1.00 × 0.50 = 0.50", R: "0.67", P: "0.50" },
    { section: "Medications", W: 5, mG: 8, mA: 4, wR: 40, wP: 20, aR: "40/80 = 0.50", aP: "20/80 = 0.25", Rs: "0.50 × 0.50 + 0.50 × 0 = 0.25", Ps: "1.00 × 0.67 = 0.67", R: "0.25", P: "0.67" },
  ],
  result: { precision: "0.458", recall: "0.458", esm: "0.46" },
} as const;

export const EQUATIONS = [
  { id: "entity", label: "Entity level", eq: ["P = M / (M + S + I)", "R = M / (M + S + D)"], note: "Every evaluatable field has weight 1. A missed entity has Recall 0; a fabricated entity has Precision 0.", ref: { doc: "whitePaper", locator: "§3.2.4", page: 6 } as Ref },
  { id: "mass", label: "Entity weights within a Section (Eq. 2)", eq: ["m_s^G = Σ_{g∈G_s} w_τ(g)        v_g = w_τ(g) / m_s^G", "m_s^A = Σ_{a∈A_s} w_τ(a)        v_a = w_τ(a) / m_s^A"], note: "An entity’s weight is its ResourceType importance score. The two sides are normalised separately.", ref: { doc: "whitePaper", locator: "Eq. 2", page: 7 } as Ref },
  { id: "section", label: "Section level (Eq. 1)", eq: ["R_s = Σ_{g∈G_s} v_g · R_g", "P_s = Σ_{a∈A_s} v_a · P_a"], note: "By convention R_s = 1 when G_s is empty and P_s = 1 when A_s is empty; the Section’s weight on that side is then 0.", ref: { doc: "whitePaper", locator: "Eq. 1", page: 7 } as Ref },
  { id: "alpha", label: "Section weights in the record (Eq. 4)", eq: ["α_s^R = W_s · m_s^G / Σ_{s′} W_{s′} · m_{s′}^G", "α_s^P = W_s · m_s^A / Σ_{s′} W_{s′} · m_{s′}^A"], note: "Recall uses the ground-truth side and Precision the AI-generated side, so the two normalised weights can differ; each set sums to 1.", ref: { doc: "whitePaper", locator: "Eq. 4", page: 8 } as Ref },
  { id: "artifact", label: "Artifact level (Eq. 3)", eq: ["R = Σ_s α_s^R · R_s", "P = Σ_s α_s^P · P_s"], note: "Averaging P and R across Sections first keeps them interpretable as “how much of what was generated is right” and “how much of what should be there is there”.", ref: { doc: "whitePaper", locator: "Eq. 3", page: 7 } as Ref },
  { id: "esm", label: "ESM (Eq. 5)", eq: ["ESM = 2PR / (P + R)        (ESM = 0 if P + R = 0)"], note: "ESM is the F1 of the artifact-level Precision and Recall. Section F1 scores are never averaged.", ref: { doc: "whitePaper", locator: "Eq. 5", page: 8 } as Ref },
];

// White Paper Appendix A4 (pp. 22-23).
export const LIMITATIONS = [
  { title: "Agreement, not correctness", body: "ESM measures agreement between two structured records. If the ground truth is wrong, a AI-generated record that repeats the error still scores well." },
  { title: "Not the audio or transcript", body: "ESM never reads the consultation audio or its transcript, so it cannot say whether either record is true to the encounter." },
  { title: "Not reasoning or narrative quality", body: "ESM does not assess clinical reasoning, readability, concision or narrative quality." },
  { title: "One artifact, as specified", body: "Sections, fields and importance scores are defined for the OPConsultRecord only, and scores are reproducible only with the validator, terminology release and field catalogue pinned." },
];

// White Paper Table A2.1 (p. 18): existing evaluation approaches against the properties needed for AI-generated EMRs.
export const APPROACH_PROPERTIES = ["Valid record", "Clinical meaning", "Omission vs fabrication", "Clinical weighting", "Interpretable, decomposable", "Objective & reproducible", "Scalable", "Language-independent"];
export type Verdict = "yes" | "partly" | "no";
// Sources are the works the white paper cites for each approach (References, pp. 12-13). WER and DER carry no citation in the paper.
export type ApproachSource = { label: string; title?: string; href?: string };
export const APPROACHES: { name: string; sources: ApproachSource[]; highlight?: boolean; cells: [Verdict, string][] }[] = [
  { name: "ASR / text metrics", sources: [
      { label: "WER" }, { label: "DER" },
      { label: "BLEU", title: "Papineni et al., 2002 · BLEU: a method for automatic evaluation of machine translation", href: "https://aclanthology.org/P02-1040/" },
      { label: "ROUGE", title: "Lin, 2004 · ROUGE: a package for automatic evaluation of summaries", href: "https://aclanthology.org/W04-1013/" },
      { label: "BERTScore", title: "Zhang et al., 2020 · BERTScore: evaluating text generation with BERT", href: "https://arxiv.org/abs/1904.09675" },
    ],
    cells: [["no", "No"], ["no", "No"], ["no", "No"], ["no", "No"], ["no", "No (single score)"], ["yes", "Yes"], ["yes", "Yes"], ["no", "No (degrades on code-mixed speech)"]] },
  { name: "Rubric with human raters", sources: [
      { label: "PDQI-9", title: "Stetson et al., 2012 · Assessing electronic note quality using the Physician Documentation Quality Instrument (PDQI-9)", href: "https://doi.org/10.4338/ACI-2011-11-RA-0070" },
      { label: "Palm et al., 2025", title: "Assessing the quality of AI-generated clinical notes: validated evaluation of a large language model ambient scribe", href: "https://doi.org/10.3389/frai.2025.1691499" },
    ],
    cells: [["no", "No"], ["yes", "Yes"], ["partly", "Partly (hallucination flag)"], ["partly", "Implicit (rater judgement)"], ["partly", "Partly (per criterion)"], ["no", "No"], ["no", "No"], ["partly", "Partly (needs fluent raters)"]] },
  { name: "Checklist of critical elements", sources: [
      { label: "Kernberg et al., 2024", title: "Using ChatGPT-4 to create structured medical notes from audio recordings of physician-patient encounters: comparative study", href: "https://doi.org/10.2196/54419" },
    ],
    cells: [["no", "No"], ["yes", "Yes"], ["yes", "Yes"], ["no", "No (all elements equal)"], ["yes", "Yes (per element)"], ["partly", "Partly (manual)"], ["no", "No"], ["partly", "Partly (manual)"]] },
  { name: "LLM-as-a-judge", sources: [
      { label: "Jaiswal et al., 2026", title: "Evaluating ambient clinical scribes in India: the need for multilingual real-world clinical conversation data", href: "https://arxiv.org/abs/2609.17355" },
    ],
    cells: [["no", "No"], ["partly", "Partly"], ["partly", "Varies"], ["partly", "Implicit"], ["partly", "Varies"], ["no", "No"], ["yes", "Yes"], ["partly", "Partly (model-dependent)"]] },
  { name: "ESM", sources: [{ label: "proposed" }], highlight: true,
    cells: [["yes", "Yes (gate)"], ["yes", "Yes (coded concepts)"], ["yes", "Yes (Precision vs Recall)"], ["yes", "Yes (clinician weights)"], ["yes", "Yes (part → item → field)"], ["yes", "Yes (rule-based; free-text exception, OQ3)"], ["yes", "Yes"], ["yes", "Yes (coded record; free-text exception)"]] },
];

// Worked-example calculations quoted from White Paper Table 3g (p. 10) and Presentation slide 11.
export const EXAMPLE_CALC = {
  precision: { title: "Example · artifact Precision", equation: "P = Σ_s α_s^P · P_s", substitution: "0.50 × 0.33 + 0.25 × 0.50 + 0.25 × 0.67", valueText: "0.458", note: "Chief complaints, Physical examination and Medications, each weighted on the AI-generated side.", reference: "White Paper Table 3g, p. 10 · Presentation slide 11" },
  recall: { title: "Example · artifact Recall", equation: "R = Σ_s α_s^R · R_s", substitution: "0.25 × 0.67 + 0.25 × 0.67 + 0.50 × 0.25", valueText: "0.458", note: "The same three Sections, each weighted on the ground-truth side.", reference: "White Paper Table 3g, p. 10 · Presentation slide 11" },
  esm: { title: "Example · ESM", equation: "ESM = 2PR / (P + R)", substitution: "2 × 0.458 × 0.458 / (0.458 + 0.458)", valueText: "0.46", note: "The F1 of the artifact-level Precision and Recall. This is the paper’s worked example, not a live evaluation.", reference: "White Paper Eq. 5, p. 8 · Presentation slide 11" },
};
