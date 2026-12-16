import { ArrowUpRight } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Open Review", description: "What the open review of the proposed EMR Similarity Metric is collecting, and where to send yours." };

// The review itself is collected in a Google Form. Its link is built in, so every deployment shows it;
// NEXT_PUBLIC_REVIEW_FORM_URL overrides it (for example for a test form).
const DEFAULT_FORM_URL = "https://docs.google.com/forms/d/e/1FAIpQLSexZDR42fE-Rr1U9UsUeRk2FWQgo1m1cna8J9tDzWQuAPL8hQ/viewform";
const FORM_URL = process.env.NEXT_PUBLIC_REVIEW_FORM_URL || DEFAULT_FORM_URL;

// Themes of the white paper's open questions (§5, OQ1–OQ10), grouped. No questions are asked on this page.
const TOPICS = [
  ["Usefulness", "Whether ESM scores track your own judgement of a record, and whether you would use it."],
  ["Matching", "How entities are paired, including generic codes and entities that cannot be coded."],
  ["Field comparison", "Whether critical fields such as dose should count more, and how free text is compared."],
  ["Importance scores", "How the clinician ratings were collected, and how Section and ResourceType scores combine."],
  ["Structure", "How a misfiled entity and nested resources are handled."],
] as const;

export default function ReviewPage() {
  return (
    <div className="container-page pb-16 pt-14">
      <header className="mx-auto max-w-2xl text-center">
        <p className="eyebrow">Open Review</p>
        <h1 className="mt-3 text-3xl leading-tight sm:text-4xl">Tell us where ESM is wrong</h1>
        <p className="mt-4 text-[17px] leading-[1.7] text-ink-soft">ESM is a proposal, not a standard. We are asking clinicians, researchers, health informatics specialists and engineers to review it before it is used.</p>
      </header>

      <section aria-labelledby="topics-title" className="mx-auto mt-10 max-w-2xl">
        <h2 id="topics-title" className="text-center text-[15px] font-semibold text-[#0F172A]">What we want your view on</h2>
        <ul data-topics className="mt-4 divide-y divide-ink-line rounded-2xl border border-ink-line bg-white">
          {TOPICS.map(([term, text]) => (
            <li key={term} className="flex flex-col gap-1 px-5 py-3.5 sm:flex-row sm:gap-5">
              <span className="shrink-0 text-sm font-semibold text-ink sm:w-36">{term}</span>
              <span className="text-[15px] leading-relaxed text-ink-soft">{text}</span>
            </li>
          ))}
        </ul>
      </section>

      <div className="mx-auto mt-8 flex max-w-2xl flex-col items-center gap-4 text-center">
        {FORM_URL ? (
          <a data-review-form href={FORM_URL} target="_blank" rel="noopener noreferrer" className="btn-primary inline-flex items-center gap-1.5">Open the review form<ArrowUpRight className="h-4 w-4" aria-hidden="true" /><span className="sr-only"> (opens in a new tab)</span></a>
        ) : (
          <p data-review-form="pending" className="rounded-full border border-ink-line px-4 py-2 text-sm text-ink-mute">The review form will be linked here soon.</p>
        )}
        <p className="text-sm text-ink-mute">Please do not include real patient information in your review.</p>
        <p className="text-sm text-ink-soft">First time here? <Link href="/methodology" className="text-teal-deep hover:underline">Read the methodology</Link> or <Link href="/lab" className="text-teal-deep hover:underline">try a synthetic case</Link>.</p>
      </div>
    </div>
  );
}
