import type { Metadata } from "next";
import { Suspense } from "react";
import { Lab } from "@/components/lab/Lab";

export const metadata: Metadata = { title: "Evaluation Lab", description: "Compare a ground-truth and an AI-generated OPConsultRecord with the proposed ESM v1.3 metric, as JSON, as a table and as a tree." };

export default function LabPage() {
  return (
    <div className="container-page pb-16 pt-12 sm:pt-14">
      <header className="max-w-3xl">
        <span className="text-[13px] font-bold uppercase tracking-[0.1em] text-teal-deep">Evaluation Lab · synthetic data only</span>
        <h1 className="mt-3 text-[1.9rem] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[2.25rem]">Compare two records</h1>
        <p className="mt-4 text-[17px] leading-relaxed text-ink-soft">Compare a ground-truth and an AI-generated <span className="font-mono text-[15px]">OPConsultRecord</span>. ESM v1.3 is a proposed metric.</p>
      </header>
      <div className="mt-10">
        <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-ink-line/50" aria-busy="true" />}><Lab /></Suspense>
      </div>
    </div>
  );
}
