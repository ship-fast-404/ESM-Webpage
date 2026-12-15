"use client";

import { useEffect, useState } from "react";
import { DocRef } from "@/components/ui/DocRef";
import { Mx } from "@/components/ui/Mx";
import { api, ApiError } from "@/lib/api";
import { fmtWeight } from "@/lib/format";
import type { Ref } from "@/lib/content";
import type { EsmConfigResponse } from "@/lib/types";

interface Row { name: string; weight: number; rationale: string }

function ScoreTable({ title, symbol, column, rows, refTo }: { title: string; symbol: string; column: string; rows: Row[]; refTo: Ref }) {
  return (
    <div data-scores-table className="self-start overflow-hidden rounded-2xl border border-ink-line bg-white">
      <div className="flex items-center justify-between gap-3 border-b border-ink-line px-5 py-3.5">
        <h3 className="font-sans text-[15px] font-semibold text-ink">{title} <Mx>{symbol}</Mx></h3>
        <DocRef refTo={refTo} />
      </div>
      <table className="w-full">
        <caption className="sr-only">{title} scores, from 1 to 5</caption>
        <thead className="sr-only"><tr><th scope="col">{column}</th><th scope="col">Score</th></tr></thead>
        <tbody className="divide-y divide-ink-line">
          {rows.map((row) => (
            <tr key={row.name} title={row.rationale}>
              <th scope="row" className="px-5 py-2.5 text-left text-sm font-medium text-ink">{row.name}</th>
              <td className="w-px whitespace-nowrap px-5 py-2.5">
                <span className="flex items-center justify-end gap-3">
                  <span className="flex gap-1" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <span key={i} className={`h-2 w-5 rounded-full ${i <= row.weight ? "bg-teal-deep" : "bg-ink-line"}`} />)}</span>
                  <span className="w-3 text-right font-mono text-sm text-ink">{fmtWeight(row.weight)}</span>
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** The importance scores the evaluation service is using, read live from its versioned configuration. */
export function ImportanceScores() {
  const [config, setConfig] = useState<EsmConfigResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api.config().then(setConfig).catch((e) => setError(e instanceof ApiError ? e.message : "The scores could not be loaded.")); }, []);

  if (error) return <p role="alert" className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error} They are also printed in the white paper (Tables 4 and 5, pp. 10–11).</p>;
  if (!config) return <div className="h-64 animate-pulse rounded-2xl bg-ink-line/50" aria-busy="true" />;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <ScoreTable title="Section importance" symbol="W_s" column="Section" refTo={{ doc: "whitePaper", locator: "Table 5", page: 11 }}
        rows={config.section_weights.sections.map((s) => ({ name: s.title, weight: s.weight, rationale: s.rationale }))} />
      <ScoreTable title="ResourceType importance" symbol="w_τ" column="ResourceType" refTo={{ doc: "whitePaper", locator: "Table 4", page: 10 }}
        rows={config.resource_type_weights.weights.map((w) => ({ name: w.resource_type, weight: w.weight, rationale: w.rationale }))} />
    </div>
  );
}
