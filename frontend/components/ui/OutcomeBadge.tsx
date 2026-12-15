import { Check, Minus, Plus, Replace } from "lucide-react";
import type { Outcome } from "@/lib/types";

// Letter + icon + word: outcomes never rely on colour alone.
const STYLE: Record<Outcome, { word: string; cls: string; Icon: typeof Check }> = {
  M: { word: "Match", cls: "border-outcome-m/30 bg-outcome-m/10 text-outcome-m", Icon: Check },
  S: { word: "Substitution", cls: "border-outcome-s/30 bg-outcome-s/10 text-outcome-s", Icon: Replace },
  D: { word: "Deletion", cls: "border-outcome-d/30 bg-outcome-d/10 text-outcome-d", Icon: Minus },
  I: { word: "Insertion", cls: "border-outcome-i/30 bg-outcome-i/10 text-outcome-i", Icon: Plus },
};

export function OutcomeBadge({ outcome, compact = false }: { outcome: Outcome; compact?: boolean }) {
  const { word, cls, Icon } = STYLE[outcome];
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-semibold ${cls}`} title={word}>
      <Icon className="h-3 w-3" aria-hidden="true" />
      <span className="font-mono">{outcome}</span>
      {!compact && <span className="font-medium">{word}</span>}
      {compact && <span className="sr-only">{word}</span>}
    </span>
  );
}
