import { ArrowRight, BookOpen, Cpu, FlaskConical, MessageSquareText, Stethoscope } from "lucide-react";
import Link from "next/link";
import { ApproachMatrix } from "@/components/landing/ApproachMatrix";
import { EditExamples } from "@/components/landing/EditExamples";
import { FactCheck, RecordAnatomy, ScoreMeters, ScribeFlow } from "@/components/landing/Explainers";
import { Hero } from "@/components/landing/Hero";
import { PdfLink } from "@/components/landing/PdfLink";
import { PresentationPlayer } from "@/components/landing/PresentationPlayer";
import { SectionHead } from "@/components/landing/SectionHead";
import { Reveal } from "@/components/ui/Reveal";
import { DOCS } from "@/lib/content";
import { CHAPTERS } from "@/lib/presentation";

// Overview. Written so that a clinician who reads only the headings gets the whole argument: AI writes the record, a small
// slip matters, today's checks compare words, a record is a list of facts, ESM compares fact by fact, three numbers come out,
// and what is planned next.
// Every section has the same three parts (eyebrow, heading, lead) on one grid; bands alternate white and light grey.

const band = "scroll-mt-24 py-16 sm:py-20";
const TLDR = [
  ["How", "border-t-teal-deep text-teal-deep", "Four steps", ["Check that both records are complete and readable.", "Pair up the entities that are the same clinical item.", "Compare each pair field by field.", "Add it up, counting the important items more."]],
  ["Result", "border-t-teal-deep text-teal-deep", "Three numbers", ["Recall: how much of what the clinician wrote did the AI capture?", "Precision: how much of what the AI wrote is right?", "ESM combines the two.", "Every lost point traces back to one field."]],
  ["Evidence", "border-t-teal-deep text-teal-deep", "Tested on synthetic records", ["A different order or wording alone does not lower the score.", "A missed entity lowers Recall.", "A fabricated entity lowers Precision.", "A record with a missing Section is refused, not scored."]],
  ["Limits", "border-t-teal-deep text-teal-deep", "What it cannot do yet", ["ESM measures agreement with the clinician’s record.", "It does not check whether that record is right."]],
] as const;
// White Paper §5.3 (p. 12), with the importance-score work of OQ7 (p. 10) drawn out as its own step and the needs of Appendix A5.4 (p. 24).
const PLANS = [
  ["Act on the open review", "Collate the review responses, revise the method, and publish the next version.", null],
  ["Rate importance with several clinicians", "Importance scores currently come from one clinical rater. A multi-clinician process and a sensitivity analysis are planned.", null],
  ["Test ESM against clinicians’ judgement", "Clinicians rank AI-written records that carry known errors. We check that ESM ranks them the same way.", null],
  ["Check SNOMED CT codes in the records", "Every code in an EMR will be checked against an official SNOMED CT release, so a wrong or made-up code is caught. Today codes are checked against a small hand-built list.", "For engineers: a pinned SNOMED CT release behind a terminology server, used both to validate codes and for the parent and grandparent matches of rule M1."],
  ["Extend to two more kinds of record", "Diagnostic reports and wellness records come next.", "For engineers: the ABDM DiagnosticReportRecord and WellnessRecord."],
] as const;
const NEXT = [
  ["/methodology", "Methodology", "Follow two records through the four stages, one step at a time.", BookOpen],
  ["/lab", "Evaluation Lab", "Pick two synthetic records and see exactly where the score comes from.", FlaskConical],
  ["/review", "Open Review", "Tell us what we got wrong, in a short form.", MessageSquareText],
] as const;

const CHECKS = [
  ["Word-matching scores", "BLEU, ROUGE, BERTScore", "Count how many words the two texts share. Fast and repeatable, but blind to what the words mean."],
  ["Expert review with a checklist", "PDQI-9 and similar rubrics", "A clinician reads and rates the note. Understands the medicine, but is slow, and two reviewers may not agree."],
  ["Asking another AI to judge", "LLM-as-a-judge", "A second AI model grades the first. Flexible, but hard to repeat and hard to audit."],
] as const;
const AUDIENCE = [
  ["If you are a clinician", Stethoscope, ["See where an AI-written record differs from yours, in clinical terms.", "No formulas needed: the Evaluation Lab has a plain side-by-side Note view.", "Tell us whether the importance ratings match your clinical judgement."]],
  ["If you build or evaluate AI", Cpu, ["One repeatable score to compare models and catch regressions.", "Every lost point traces to a Section, an entity and a field.", "Works on ABDM OPConsultRecord documents (FHIR R4); configuration is versioned."]],
] as const;

export default function HomePage() {
  return (
    <>
      <Hero />

      {/* 1 · The setting: centred, the consultation-to-record animation below */}
      <section id="about" aria-labelledby="about-title" className={`${band} bg-white`}>
        <div className="container-page">
          <SectionHead id="about" eyebrow="The setting" title="AI now writes the medical record" align="center">
            <p>During a consultation the doctor talks, examines and decides. An AI scribe listens and drafts the electronic medical record (EMR): the complaints, the findings, the medicines. It saves typing, but whatever it gets wrong becomes part of the patient&rsquo;s record. So each AI-written record has to be checked against what the clinician would have written. The <strong className="font-semibold text-ink">EMR Similarity Metric (ESM)</strong> is TANUH&rsquo;s proposal for making that check automatic. It is a draft, tested on synthetic records so far, and open for review.</p>
          </SectionHead>
          <Reveal delay={0.1} className="mx-auto mt-10 max-w-5xl"><ScribeFlow /></Reveal>
        </div>
      </section>

      {/* 2 · The problem: heading left, examples right */}
      <section id="motivation" aria-labelledby="motivation-title" className={`${band} bg-[#F9FAFB]`}>
        <div className="container-page">
          <div className="grid items-center gap-x-14 gap-y-10 lg:grid-cols-12">
            <div className="lg:col-span-5">
              <SectionHead id="motivation" eyebrow="The problem" title="One wrong digit can change the treatment" align="left">
                <p>In ordinary writing, a typo is harmless. In a medical record, 500 mg and 50 mg differ by one character, and by a tenth of the dose.</p>
                <p className="mt-4">A clinician reading the record would catch it. But reading every AI-written record by hand does not scale.</p>
              </SectionHead>
            </div>
            <div className="lg:col-span-7"><EditExamples /></div>
          </div>
        </div>
      </section>

      {/* 3 · Today's checks: centred, three plain cards, then the paper's comparison table */}
      <section id="today" aria-labelledby="today-title" className={`${band} bg-white`}>
        <div className="container-page">
          <SectionHead id="today" eyebrow="Today" title="Today’s checks compare words, not meaning" align="center">
            <p>There are three common ways to check an AI-written note today. Most compare the wording, and each one gives up something a medical record needs.</p>
          </SectionHead>
          <ul data-checks className="mx-auto mt-10 grid max-w-5xl gap-5 md:grid-cols-3">
            {CHECKS.map(([name, examples, body], index) => (
              <Reveal as="li" key={name} delay={index * 0.08} className="rounded-2xl border border-ink-line bg-white p-6">
                <p className="text-lg font-bold text-[#0F172A]">{name}</p>
                <p className="mt-0.5 text-[13px] text-ink-mute">{examples}</p>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">{body}</p>
              </Reveal>
            ))}
          </ul>
          <Reveal className="mt-12">
            <p className="mb-4 text-center text-[15px] font-semibold text-[#0F172A]">How today’s checks compare</p>
            <ApproachMatrix />
          </Reveal>
        </div>
      </section>

      {/* 4 · What a record is: animation left, heading right */}
      <section id="record" aria-labelledby="record-title" className={`${band} bg-[#F9FAFB]`}>
        <div className="container-page grid items-center gap-x-14 gap-y-10 lg:grid-cols-12">
          <div className="lg:order-2 lg:col-span-5 lg:justify-self-end">
            <SectionHead id="record" eyebrow="The starting point" title="A medical record is a list of facts" align="right">
              <p>An electronic record is not a paragraph of text. It is filled in like a form: under each heading sits a list of items, and each item has its own details. Each of those is a fact that can be right or wrong. ESM uses three words for these levels, and so does the rest of this site.</p>
              <p data-engineers className="mt-4 text-[15px] text-ink-mute">For engineers: ESM v1.3 reads the ABDM OPConsultRecord, a FHIR R4 document. A Section is a Composition section, an entity is a resource, and a field is one of its elements.</p>
            </SectionHead>
          </div>
          <Reveal className="lg:order-1 lg:col-span-7"><RecordAnatomy /></Reveal>
        </div>
      </section>

      {/* 5 · The idea: centred, the fact-by-fact animation, then the four cards */}
      <section id="white-paper-tldr" aria-labelledby="white-paper-tldr-title" className={`${band} bg-white`}>
        <div className="container-page">
          <SectionHead id="white-paper-tldr" eyebrow="The idea" title="ESM checks every fact, like a clinician" align="center">
            <p>ESM lines up the items in the clinician&rsquo;s record with the items in the AI&rsquo;s record, as a clinician would when reading the two side by side. Then it checks each pair, detail by detail.</p>
          </SectionHead>
          <Reveal delay={0.1} className="mt-10"><FactCheck /></Reveal>
          <Reveal delay={0.1} className="mt-10 flex flex-col items-center gap-6">
            <ol className="grid w-full max-w-md grid-cols-2 gap-2 sm:flex sm:items-center sm:gap-0" aria-label="The four stages">
              {["Gate", "Match", "Compare", "Aggregate"].map((stage, index) => (
                <li key={stage} className="flex items-center sm:flex-1">
                  <span className="stage-pulse flex w-full items-center gap-1.5 rounded-full border border-ink-line bg-white px-3 py-1.5 text-[13px] font-medium text-ink-soft sm:w-auto" style={{ animationDelay: `${index * 2}s` }}>
                    <span className="font-mono text-[11px] opacity-70">{index + 1}</span>{stage}
                  </span>
                  {index < 3 && <span className="mx-1.5 hidden h-px flex-1 overflow-hidden bg-ink-line sm:block" aria-hidden="true"><span className="stage-flow block h-full w-1/2 bg-teal" style={{ animationDelay: `${index * 0.5}s` }} /></span>}
                </li>
              ))}
            </ol>
          </Reveal>
          <ul data-idea className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {TLDR.map(([label, tone, title, body], index) => (
              <Reveal as="li" key={label} delay={index * 0.08} className={`rounded-2xl border border-ink-line border-t-[3px] bg-white p-6 shadow-[0_1px_2px_rgba(15,23,42,0.04)] transition-transform duration-300 hover:-translate-y-1 ${tone.split(" ")[0]}`}>
                <span className={`text-[11px] font-bold uppercase tracking-[0.1em] ${tone.split(" ")[1]}`}>{label}</span>
                <h3 className="mt-2 text-lg font-bold text-[#0F172A]">{title}</h3>
                <ul className="mt-3 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink-soft marker:text-ink-mute">
                  {body.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </Reveal>
            ))}
          </ul>
          <p className="mt-8 text-center"><PdfLink href={DOCS.whitePaper.url} label="ESM White Paper v1.3" meta="PDF · 26 pages" /></p>
        </div>
      </section>

      {/* 6 · The result: heading left, score animation right */}
      <section id="scores" aria-labelledby="scores-title" className={`${band} bg-[#F9FAFB]`}>
        <div className="container-page grid items-center gap-x-14 gap-y-10 lg:grid-cols-12">
          <div className="lg:col-span-5">
            <SectionHead id="scores" eyebrow="The result" title="Three scores show what was missed or made up" align="left">
              <p>ESM reports three numbers: Recall, Precision and ESM itself. Each runs from 0 to 1, and 1 means the two records agree. A missed item lowers Recall. A fabricated item lowers Precision. A wrong detail lowers both.</p>
              <p className="mt-4">Not every error costs the same. Clinicians rated how much each part of the record matters, so a missed medicine costs more than a missed follow-up date.</p>
            </SectionHead>
          </div>
          <Reveal className="lg:col-span-7"><ScoreMeters /></Reveal>
        </div>
      </section>

      {/* 7 · Who it is for: centred, two cards */}
      <section id="audience" aria-labelledby="audience-title" className={`${band} bg-white`}>
        <div className="container-page">
          <SectionHead id="audience" eyebrow="Who it is for" title="Made for clinicians and AI teams" align="center">
            <p>The same result can be read at two depths: a plain account of what differs, or the full calculation behind every number.</p>
          </SectionHead>
          <ul className="mx-auto mt-10 grid max-w-5xl gap-5 md:grid-cols-2">
            {AUDIENCE.map(([title, Icon, points], index) => (
              <Reveal as="li" key={title} delay={index * 0.08} className="rounded-2xl border border-ink-line bg-white p-6">
                <p className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-soft text-teal-deep"><Icon className="h-5 w-5" aria-hidden="true" /></span><span className="text-lg font-bold text-[#0F172A]">{title}</span></p>
                <ul className="mt-4 list-disc space-y-1.5 pl-5 text-[15px] leading-relaxed text-ink-soft marker:text-ink-mute">
                  {points.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>

      {/* Presentation: centred */}
      <section id="presentation" aria-labelledby="presentation-title" className={`${band} bg-[#F9FAFB]`}>
        <div className="container-page">
          <SectionHead id="presentation" eyebrow="In slides" title="The method in eight slides" align="center">
            <p>The key slides, playing on a loop. Pause or step through at your own pace.</p>
          </SectionHead>
          <Reveal delay={0.1} className="mx-auto mt-10 max-w-4xl rounded-2xl border border-ink-line bg-white p-4 shadow-[0_20px_50px_-30px_rgba(15,23,42,0.35)] sm:p-5"><PresentationPlayer /></Reveal>
          <h3 className="mt-14 text-center text-[15px] font-semibold text-[#0F172A]">Summary</h3>
          <ol className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {CHAPTERS.map((chapter, index) => (
              <Reveal as="li" key={chapter.title} delay={index * 0.07} className="rounded-2xl border border-ink-line bg-white p-5">
                <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-soft font-mono text-sm font-medium text-teal-deep">{index + 1}</span>
                <p className="mt-4 text-[15px] font-bold text-[#0F172A]">{chapter.title}</p>
                <ul className="mt-3 list-disc space-y-1.5 pl-4 text-sm leading-relaxed text-ink-soft marker:text-ink-mute">
                  {chapter.points.map((point) => <li key={point}>{point}</li>)}
                </ul>
              </Reveal>
            ))}
          </ol>
          <p className="mt-8 text-center"><PdfLink href={DOCS.presentation.url} label="Presentation v1.3" meta="PDF · 13 slides" /></p>
        </div>
      </section>

      {/* What is planned: centred, a numbered path */}
      <section id="plans" aria-labelledby="plans-title" className={`${band} bg-white`}>
        <div className="container-page">
          <SectionHead id="plans" eyebrow="Next steps" title="What we plan to do next" align="center">
            <p>ESM is a proposal, not a finished standard. Five pieces of work are planned to test it and widen it.</p>
          </SectionHead>
          <ol data-plans className="mx-auto mt-12 max-w-3xl">
            {PLANS.map(([title, body, engineers], index) => (
              <Reveal as="li" key={title} delay={index * 0.1} className="relative flex gap-5 pb-8 last:pb-0">
                {index < PLANS.length - 1 && <span className="absolute bottom-0 left-5 top-10 w-px bg-teal/40" aria-hidden="true" />}
                <span className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-teal bg-teal-soft font-mono text-[15px] font-bold text-teal-deep">{index + 1}</span>
                <div className="flex-1 rounded-2xl border border-ink-line bg-white p-5">
                  <h3 className="text-lg font-bold text-[#0F172A]">{title}</h3>
                  <p className="mt-2 text-[15px] leading-relaxed text-ink-soft">{body}</p>
                  {engineers && <p data-engineers className="mt-3 text-[15px] leading-relaxed text-ink-mute">{engineers}</p>}
                </div>
              </Reveal>
            ))}
          </ol>
          <p className="mt-8 text-center"><PdfLink href={`${DOCS.whitePaper.url}#page=12`} label="White Paper v1.3, Section 5.3" meta="PDF · page 12" /></p>
        </div>
      </section>

      {/* Explore: centred */}
      <section id="next" aria-labelledby="next-title" className={`${band} bg-[#F9FAFB]`}>
        <div className="container-page">
          <SectionHead id="next" eyebrow="Your turn" title="See it for yourself" align="center" />
          <ul className="mx-auto mt-10 grid max-w-5xl gap-5 md:grid-cols-3">
            {NEXT.map(([href, title, body, Icon], index) => (
              <Reveal as="li" key={href} delay={index * 0.08}>
                <Link href={href} className="group flex h-full flex-col rounded-2xl border border-ink-line bg-white p-6 transition-all duration-300 hover:-translate-y-1 hover:border-teal hover:shadow-card">
                  <span className="flex items-center gap-3"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-teal-soft text-teal-deep"><Icon className="h-5 w-5" aria-hidden="true" /></span><span className="text-lg font-bold text-[#0F172A]">{title}</span></span>
                  <span className="mt-4 flex-1 text-[15px] leading-relaxed text-ink-soft">{body}</span>
                  <span className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-teal-deep">Open <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" aria-hidden="true" /></span>
                </Link>
              </Reveal>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
