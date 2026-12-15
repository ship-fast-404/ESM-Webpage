import type { Metadata } from "next";
import { Suspense } from "react";
import { DocumentSection, type DocumentInfo } from "@/components/pdf-viewer/DocumentSection";
import { ImportanceScores } from "@/components/pdf-viewer/ImportanceScores";

export const metadata: Metadata = { title: "Resources", description: "The ESM v1.3 white paper, presentation and proposed clinical importance scores." };

// Page and slide numbers verified against the supplied v1.3 PDFs (26 pages; 13 slides).
const DOCUMENTS: DocumentInfo[] = [
  {
    id: "white-paper", title: "EMR Similarity Metric — White Paper v1.3", url: "/documents/ESM_White_Paper_v1.3.pdf", fileName: "ESM_White_Paper_v1.3.pdf",
    unit: "page", pages: 26, kind: "White paper",
    references: [
      { label: "Introduction and motivation", locator: "Section 1", page: 1 }, { label: "EMR structure and terminology", locator: "Section 2", page: 2 },
      { label: "Conceptual overview", locator: "Section 3.1", page: 3 }, { label: "Stage 1 · Gate", locator: "Section 3.2.2", page: 4 },
      { label: "Stage 2 · Resource matching, M1", locator: "Section 3.2.3", page: 6 }, { label: "Stage 3 · Field comparison", locator: "Section 3.2.4", page: 6 },
      { label: "Stage 4 · Hierarchical aggregation", locator: "Section 3.2.5", page: 6 }, { label: "Field outcome tables", locator: "Tables 3c–3e", page: 8 },
      { label: "Clinical rationale for importance scores", locator: "Section 3.3", page: 9 }, { label: "Artifact scores; ResourceType scores", locator: "Tables 3g, 4", page: 10 },
      { label: "Open questions OQ1–OQ10", locator: "Section 4.1", page: 10 }, { label: "Section importance scores", locator: "Table 5", page: 11 },
      { label: "Feedback form", locator: "Section 4.2", page: 11 }, { label: "Clinical gap analysis", locator: "Appendix A1", page: 14 },
      { label: "Design requirements D1–D9", locator: "Appendix A2", page: 16 }, { label: "Sensitivity analysis", locator: "Appendix A3", page: 18 },
      { label: "Expected behaviour of ESM", locator: "Table A3.5", page: 22 }, { label: "Limitations and assumptions", locator: "Appendix A4", page: 22 },
      { label: "Extension to other artifacts", locator: "Appendix A5", page: 23 }, { label: "Leaf comparators Q1–Q4", locator: "Appendix A6", page: 24 },
      { label: "Reference pseudocode", locator: "Appendix A7", page: 25 }, { label: "OPConsultRecord Sections", locator: "Appendix A8", page: 25 },
      { label: "Section aggregation equals pooling", locator: "Appendix A9", page: 25 },
    ],
  },
  {
    id: "presentation", title: "EMR Evaluation Metric — Presentation v1.3", url: "/documents/EMR_Evaluation_Metric_v1.3.pdf", fileName: "EMR_Evaluation_Metric_v1.3.pdf",
    unit: "slide", pages: 13, kind: "Presentation",
    references: [
      { label: "Motivation", locator: "Slide 2", page: 2 }, { label: "EMR structure and terminology", locator: "Slides 3–4", page: 3 },
      { label: "Evaluation metric overview", locator: "Slide 5", page: 5 }, { label: "Example records", locator: "Slide 6", page: 6 },
      { label: "Example: resource matching", locator: "Slide 7", page: 7 }, { label: "Example: field-value comparisons", locator: "Slide 8", page: 8 },
      { label: "Example: Section-level aggregation", locator: "Slide 9", page: 9 }, { label: "Example: Section normalised weights", locator: "Slide 10", page: 10 },
      { label: "Example: artifact-level ESM", locator: "Slide 11", page: 11 }, { label: "Importance scores", locator: "Slide 12", page: 12 },
      { label: "Project team and partners", locator: "Slide 13", page: 13 },
    ],
  },
];

export default function ResourcesPage() {
  return (
    <div className="container-page pb-8 pt-14">
      <header className="max-w-prose">
        <p className="eyebrow">Resources</p>
        <h1 className="mt-3 text-3xl leading-tight sm:text-4xl">Research documents</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-soft">The white paper, the presentation and the clinical importance scores.</p>
        <nav aria-label="On this page" className="mt-6 flex flex-wrap gap-2 text-sm">
          <a href="#white-paper" className="chip hover:border-teal">White paper</a><a href="#presentation" className="chip hover:border-teal">Presentation</a>
          <a href="#importance-scores" className="chip hover:border-teal">Importance scores</a>
        </nav>
      </header>
      <div className="mt-14 space-y-20">
        <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-ink-line/50" aria-busy="true" />}>
          {DOCUMENTS.map((doc) => <DocumentSection key={doc.id} doc={doc} />)}
        </Suspense>
        <section id="importance-scores" aria-labelledby="scores-title" className="scroll-mt-24">
          <p className="eyebrow">Clinical weights</p>
          <h2 id="scores-title" className="mt-2 text-2xl sm:text-3xl">Clinical importance scores</h2>
          <p className="mt-3 max-w-prose text-[15px] leading-relaxed text-ink-soft">Proposed values, rated from 1 to 5 by the project&rsquo;s clinical team. Hover a row for the reason.</p>
          <div className="mt-6"><ImportanceScores /></div>
        </section>
      </div>
    </div>
  );
}
