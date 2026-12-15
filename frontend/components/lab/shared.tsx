"use client";

import type { Outcome } from "@/lib/types";

export const OUTCOME_WORD: Record<Outcome, string> = { M: "Match", S: "Substitution", D: "Deletion", I: "Insertion" };
export const OUTCOME_TONE: Record<Outcome, string> = { M: "bg-outcome-m/10 text-outcome-m", S: "bg-outcome-s/10 text-outcome-s", D: "bg-outcome-d/10 text-outcome-d", I: "bg-outcome-i/10 text-outcome-i" };

export function Letter({ outcome }: { outcome: Outcome }) {
  return <span title={OUTCOME_WORD[outcome]} className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded font-mono text-[11px] font-bold ${OUTCOME_TONE[outcome]}`}>{outcome}<span className="sr-only"> {OUTCOME_WORD[outcome]}</span></span>;
}

export function Legend() {
  return (
    <ul className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-soft" aria-label="Field outcomes">
      {(["M", "S", "D", "I"] as Outcome[]).map((o) => <li key={o} className="flex items-center gap-1.5"><Letter outcome={o} />{OUTCOME_WORD[o]}</li>)}
    </ul>
  );
}
