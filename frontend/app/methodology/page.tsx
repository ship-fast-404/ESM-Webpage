import { ArrowRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHead } from "@/components/landing/SectionHead";
import { Bullets } from "@/components/methodology/Bullets";
import { CodeTree, FieldExample, GateFlow } from "@/components/methodology/Diagrams";
import { PipelineDemo } from "@/components/methodology/PipelineDemo";
import { EquationSteps, RollUp } from "@/components/methodology/StageAggregation";
import { StageStepper } from "@/components/methodology/StageStepper";
import { DocRefs } from "@/components/ui/DocRef";
import { Disclosure } from "@/components/ui/Disclosure";
import { Reveal } from "@/components/ui/Reveal";
import { Mx } from "@/components/ui/Mx";
import { LevelsDiagram } from "@/components/methodology/LevelsDiagram";
import { MethodologyTour } from "@/components/methodology/MethodologyTour";
import { LIMITATIONS, STAGES, type Ref } from "@/lib/content";

export const metadata: Metadata = { title: "Methodology", description: "The four stages of the proposed EMR Similarity Metric, explained simply." };

// Methodology, kept short: an animated walk-through of the whole method at the top, then one paragraph per
// stage with a bullet list for its classes or types. A diagram appears only where it adds something.

const band = "scroll-mt-32 border-t border-ink-line py-16 sm:py-20";
const para = "text-[17px] leading-[1.75] text-ink-soft";
const TONE = { m: "bg-outcome-m/10 text-outcome-m", s: "bg-outcome-s/10 text-outcome-s", d: "bg-outcome-d/10 text-outcome-d", i: "bg-outcome-i/10 text-outcome-i", dark: "bg-[#0F172A] text-white" };

function Stage({ index, title, text, example, left, right, children }: { index: number; title: string; text: string; example: string; left: React.ReactNode; right: React.ReactNode; children?: React.ReactNode }) {
  const stage = STAGES[index];
  return (
    <section id={stage.id} aria-labelledby={`${stage.id}-title`} className={band}>
      <div className="container-page">
        {/* The stage name is the heading; its question sits underneath as the smaller line. */}
        <Reveal className="mx-auto flex max-w-2xl flex-col items-center text-center">
          <h2 id={`${stage.id}-title`} className="text-[1.75rem] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[2.1rem]"><span className="text-brand">Stage {stage.number}</span> · {stage.name}</h2>
          <p data-question className="mt-3 text-[13px] font-bold uppercase tracking-[0.1em] text-teal-deep">{title}</p>
          <div data-lead className="mt-4 text-[17px] leading-[1.7] text-ink-soft"><p className={para}>{text}</p></div>
        </Reveal>
        <p data-example className="mx-auto mt-6 max-w-3xl rounded-xl bg-teal-mist px-5 py-3 text-center text-[15px] leading-relaxed text-ink-soft"><span className="mr-2 text-xs font-bold uppercase tracking-[0.1em] text-teal-deep">Example</span>{example}</p>
        <div data-columns className="mt-12 grid items-center gap-x-16 gap-y-10 lg:grid-cols-2">
          <div className="space-y-6">{left}</div>
          <div className="space-y-6">{right}</div>
        </div>
      </div>
      {children && <div className="container-page mt-14">{children}</div>}
    </section>
  );
}

const More = ({ children }: { children: React.ReactNode }) => <div className="rounded-2xl border border-ink-line px-5"><Disclosure title="More from the white paper">{children}</Disclosure></div>;
const Refs = ({ index }: { index: number }) => <DocRefs refs={STAGES[index].refs as readonly Ref[]} />;

const Notes = ({ items }: { items: [string, string][] }) => <ul className="space-y-3 pt-1 text-[15px] leading-relaxed text-ink-soft">{items.map(([term, text]) => <li key={term}><span className="font-semibold text-ink">{term}.</span> {text}</li>)}</ul>;

export default function MethodologyPage() {
  return (
    <div className="bg-white">
      {/* Page header: plain, so the Overview keeps the only hero on the site */}
      <MethodologyTour />
      <section className="container-page grid items-center gap-x-16 gap-y-10 pb-16 pt-12 sm:pt-14 lg:grid-cols-2">
        <div>
          <span className="text-[13px] font-bold uppercase tracking-[0.1em] text-teal-deep">Methodology · ESM v1.3 (proposed)</span>
          <h1 className="mt-3 text-[1.9rem] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[2.25rem]">How ESM compares two records</h1>
          <p className={`mt-4 ${para}`}>Take two records of the same consultation: one written by a clinician, one by an AI. This page follows them through four stages, from the first check to the final score.</p>
          <DocRefs refs={[{ doc: "whitePaper", locator: "§2.4", page: 3 }, { doc: "whitePaper", locator: "§3.1", page: 3 }]} className="mt-6" />
        </div>
        <PipelineDemo />
      </section>

      <section id="levels" aria-labelledby="levels-title" className={band}>
        <div className="container-page">
          <SectionHead id="levels" eyebrow="Vocabulary" title="Four levels, one inside the other" align="center"><p className={para}>A record is built like boxes inside boxes. ESM compares at every level, so these four words come up again and again.</p></SectionHead>
          <div className="mt-10"><LevelsDiagram /></div>
        </div>
      </section>

      <StageStepper />

      <Stage index={0} title="Can these two records be compared at all?"
        text="First, a sanity check. If a record is broken, or the two records do not have the same Sections, they cannot be compared fairly. ESM then stops and gives no score at all, instead of a low one."
        example="Both records in the running example parse, each holds one OPConsultRecord Composition, and both list Chief complaints, Physical examination and Medications. The gate passes."
        left={<>
          <GateFlow />
          <More><Notes items={[
            ["Non-blocking errors", "Only errors that stop a record from being parsed, identified, traversed or compared are blocking. Other validator output, such as “section.code matches no defined slice”, is kept for diagnosis and the record still passes."],
            ["Fatal validator findings", "If the validator reports any fatal issue, the record is blocked."],
            ["Why refuse rather than score low", "A low number could be averaged with scores of valid records, hiding the fact that the record was unusable."],
          ]} /></More>
        </>}
        right={<>
          <Bullets title="A record is blocked when" items={[
            { mark: "B1", term: "It cannot be read", text: "the JSON does not parse" },
            { mark: "B2", term: "It is not one consultation record", text: "there is no unique OPConsultRecord Composition" },
            { mark: "B3", term: "A reference is broken", text: "a Section points to something that is not in the record" },
            { mark: "B4–5", term: "A resource cannot be identified", text: "identifying fields are missing, or its type does not fit its content" },
            { mark: "B6", term: "The Sections differ", text: "one record has a Section the other lacks" },
          ]} />
          <Refs index={0} />
        </>} />

      <Stage index={1} title="Which entities describe the same clinical item?"
        text="Next, ESM finds the entities that are the same clinical item in both records. It goes by the SNOMED CT code, not the wording, and accepts a slightly more general code. Whatever is left over in the ground truth is missed. Whatever is left over in the AI-generated record is fabricated."
        example="The generated Diabetes mellitus pairs with Type 2 diabetes mellitus as its parent code. Glimepiride is missed; Foot swelling is fabricated."
        left={<>
          <Bullets title="Three possible results" items={[
            { mark: "✓", term: "Match", text: "the same code, or a parent or grandparent of it" },
            { mark: "✕", term: "Mismatch", text: "more specific, unrelated, or more than two levels above", tone: TONE.d },
            { mark: "?", term: "Not computable", text: "a code cannot be resolved, so the entity stays unmatched", tone: TONE.s },
          ]} />
          <Bullets columns={2} title="When several candidates match, prefer" items={[
            { mark: "1", term: "Identical code", text: "first choice" },
            { mark: "2", term: "Parent", text: "one level up" },
            { mark: "3", term: "Grandparent", text: "two levels up" },
            { mark: "4", term: "More matching fields", text: "breaks a tie" },
          ]} />
          <More><Notes items={[
            ["One-way by design", "A more general generated code carries no clinical error, so it is accepted. A more specific one claims more than the evidence, so it is not. Swapping the two records can therefore change the score."],
            ["Never a field error", "An unmatched concept counts as one missed and one fabricated entity. It is never turned into a field-level substitution."],
          ]} /></More>
          <Refs index={1} />
        </>}
        right={<CodeTree />} />

      <Stage index={2} title="Where do matched entities agree, field by field?"
        text="Then each matched pair is opened up and compared field by field: dose with dose, status with status. Every field gets one of four outcomes, and every field counts the same."
        example="For Metformin, status and intent match, the dose is a substitution (500 mg became 50 mg) and the timing is a deletion. That gives Precision 2/3 and Recall 2/4."
        left={<>
          <Bullets columns={2} title="Four outcomes" items={[
            { mark: "M", term: "Match", text: "same value in both", tone: TONE.m },
            { mark: "S", term: "Substitution", text: "in both, but different", tone: TONE.s },
            { mark: "D", term: "Deletion", text: "only in the ground truth", tone: TONE.d },
            { mark: "I", term: "Insertion", text: "only in the AI-generated record", tone: TONE.i },
          ]} />
          <Reveal className="rounded-2xl bg-paper px-5 py-4">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">Which gives each entity</p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink"><Mx>Precision = M / (M + S + I)</Mx></p><p className="text-[15px] leading-relaxed text-ink"><Mx>Recall = M / (M + S + D)</Mx></p>
          </Reveal>
          <More><Notes items={[
            ["What is compared", "Fields come from the FHIR R4 definition of each resource, excluding bookkeeping (id, meta, identifier), the generated narrative and the identifying code itself. A null or empty value counts as absent."],
            ["Different levels of structure", "If one record gives a dosing frequency as text and the other as structured timing, both are collapsed to their common parent and compared as a whole."],
            ["Free text", "Narrative fields are compared by embedding similarity with a pinned model and threshold, not by an LLM judge, so the result stays reproducible."],
          ]} /></More>
          <Refs index={2} />
        </>}
        right={<>
          <FieldExample />
        </>} />

      <Stage index={3} title="How much does each error matter?"
        text="Finally, everything is added up from the bottom. Fields give each entity a score. Entities are averaged into their Section, and Sections into the record, with the more important ones counting more. Two numbers come out, Recall and Precision, and ESM combines them."
        example="In Medications, Metformin scores 0.50 and the missed Glimepiride scores 0. Each is half the Section, so Section Recall is 0.25."
        left={<>
          <Bullets title="Bottom-up, in four steps" items={[
            { mark: "1", term: "Entity", text: "Precision and Recall from its fields; a missed or fabricated entity scores 0" },
            { mark: "2", term: "Section", text: "entities averaged by ResourceType importance, rated 1–5 by clinicians" },
            { mark: "3", term: "Record", text: "Sections averaged by Section importance × the weight of their entities" },
            { mark: "4", term: "ESM", text: "the F1 of record-level Precision and Recall", tone: TONE.dark },
          ]} />
          <More><Notes items={[
            ["Two kinds of importance", "An entity’s weight in the record is its Section score × its ResourceType score: a Metformin prescription in Medications weighs 5 × 4 = 20, a follow-up appointment 1 × 1 = 1."],
            ["Why F1 of averages", "Averaging Precision and Recall first keeps them readable as “how much of what was generated is right” and “how much of what should be there is there”. Section F1 scores are never averaged."],
            ["Misfiled entities", "A correct entity filed in the wrong Section is missed in its own Section and fabricated in the other, so misfiling can cost more than omission."],
            ["Empty Sections", "A Section with no entities on one side has weight 0 on that side and does not affect that score."],
          ]} /></More>
        </>}
        right={<>
          <Bullets title="Two numbers, kept apart until the end" items={[
            { mark: "R", term: "Recall", text: "how much of what should be in the record is there. It falls when something the clinician wrote is missing or wrong." },
            { mark: "P", term: "Precision", text: "how much of what the AI wrote is right. It falls when something was fabricated or wrong.", tone: "bg-amber-100 text-amber-900" },
          ]} />
          <Reveal className="rounded-2xl bg-paper px-5 py-4">
            <p className="text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">Which gives the record</p>
            <p className="mt-2 text-[15px] leading-relaxed text-ink"><Mx>ESM = 2PR / (P + R)</Mx></p>
          </Reveal>
          <Refs index={3} />
        </>}>
        <h3 className="text-lg font-bold text-[#0F172A]">See it build, bottom-up</h3>
        <p className="mt-2 max-w-3xl text-[16px] leading-relaxed text-ink-soft">Press Play to climb from the fields to the final score, or choose a level. Select any box to see its numbers.</p>
        <div className="mt-5"><RollUp /></div>
        <div className="mt-6 rounded-2xl border border-ink-line px-5"><Disclosure title="The five equations, as written in the white paper"><EquationSteps /></Disclosure></div>
      </Stage>

      {/* Scope */}
      <section id="limitations" aria-labelledby="limitations-title" className={band}>
        <div className="container-page">
          <SectionHead id="limitations" eyebrow="Scope" title="What ESM does not claim" align="center"><p className={para}>ESM answers one question: how closely do two records agree? Read every score with these limits in mind.</p></SectionHead>
          <div className="mx-auto mt-10 max-w-5xl"><Bullets columns={2} items={LIMITATIONS.map((item, i) => ({ mark: i + 1, term: item.title, text: item.body, tone: "bg-amber-100 text-amber-900" }))} /></div>
          <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
            <Link href="/lab" className="btn-primary px-6 py-3">Try a Synthetic Case <ArrowRight className="h-4 w-4" aria-hidden="true" /></Link>
            <DocRefs refs={[{ doc: "whitePaper", locator: "App. A4", page: 22 }]} />
          </div>
        </div>
      </section>
    </div>
  );
}
