"use client";

import { motion } from "framer-motion";
import { Check, ExternalLink, Minus, X } from "lucide-react";
import { APPROACHES, APPROACH_PROPERTIES, type Verdict } from "@/lib/content";

const MARK: Record<Verdict, { Icon: typeof Check; cls: string; word: string }> = {
  yes: { Icon: Check, cls: "bg-teal-deep text-white", word: "Yes" },
  partly: { Icon: Minus, cls: "bg-amber-100 text-amber-800", word: "Partly" },
  no: { Icon: X, cls: "bg-ink-line/70 text-ink-mute", word: "No" },
};

/** White Paper Table A2.1 as a matrix. Marks appear row by row; each carries the paper's wording as label and tooltip. */
export function ApproachMatrix() {
  return (
    <figure>
      <div className="relative overflow-x-auto rounded-2xl border border-ink-line bg-white">
        <table className="w-full min-w-[54rem] border-collapse">
          <caption className="sr-only">Existing evaluation approaches against the properties needed for AI-generated EMRs</caption>
          <thead>
            <tr className="border-b border-ink-line">
              <th scope="col" className="w-52 px-5 py-3.5 text-left text-xs font-medium text-ink-mute">Approach</th>
              {APPROACH_PROPERTIES.map((property) => <th key={property} scope="col" className="px-2 py-3.5 text-center align-bottom text-xs font-medium leading-tight text-ink-soft">{property}</th>)}
            </tr>
          </thead>
          <tbody>
            {APPROACHES.map((approach, row) => (
              <tr key={approach.name} className={approach.highlight ? "bg-teal-mist" : "border-b border-ink-line"}>
                <th scope="row" className="px-5 py-3.5 text-left">
                  <span className={`block text-sm font-semibold ${approach.highlight ? "text-teal-deep" : "text-ink"}`}>{approach.name}</span>
                  <span className="mt-0.5 block text-xs font-normal leading-relaxed text-ink-mute">
                    {approach.sources.map((source, index) => (
                      <span key={source.label}>
                        {index > 0 && ", "}
                        {source.href ? (
                          <a data-source href={source.href} title={source.title} target="_blank" rel="noopener noreferrer"
                            className="whitespace-nowrap text-teal-deep underline decoration-teal-deep/30 underline-offset-2 hover:decoration-teal-deep">
                            {source.label}<ExternalLink className="ml-0.5 inline h-3 w-3 align-[-1px]" aria-hidden="true" />
                            <span className="sr-only"> (opens in a new tab)</span>
                          </a>
                        ) : source.label}
                      </span>
                    ))}
                  </span>
                </th>
                {approach.cells.map(([verdict, text], column) => {
                  const { Icon, cls, word } = MARK[verdict];
                  return (
                    <td key={APPROACH_PROPERTIES[column]} className="px-2 py-3.5 text-center" title={text}>
                      <motion.span data-reveal className={`mx-auto flex h-7 w-7 items-center justify-center rounded-full ${cls}`}
                        initial={{ opacity: 0, scale: 0.4 }} whileInView={{ opacity: 1, scale: 1 }} viewport={{ once: true, margin: "-40px" }}
                        transition={{ type: "spring", stiffness: 380, damping: 22, delay: row * 0.18 + column * 0.04 }}>
                        <Icon className="h-4 w-4" aria-hidden="true" />
                      </motion.span>
                      <span className="sr-only">{text}</span>
                      <span className="mt-1.5 block text-[10px] leading-tight text-ink-mute" aria-hidden="true">{text.replace(/^(Yes|No|Partly) ?/, "").replace(/^\((.*)\)$/, "$1") || word}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <figcaption className="mt-3 text-sm text-ink-mute">As assessed by the white paper&rsquo;s authors (Table A2.1, p. 18). ESM is <em>designed</em> to meet these properties; whether it does is what the review is for. Linked names open the sources the paper cites.</figcaption>
    </figure>
  );
}
