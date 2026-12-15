"use client";

import { motion } from "framer-motion";
import { ArrowRight } from "lucide-react";

const EDITS = [
  { context: "Metformin dose", before: "500 mg", after: "50 mg", metric: "One character missed", clinical: "A ten-fold dose error" },
  { context: "Diabetes mellitus", before: "Type 1", after: "Type 2", metric: "A one-word edit", clinical: "A different disease" },
];
const view = { once: true, margin: "-60px" } as const;

/** Two small edits, animated: the value changes, then the two readings of it appear. */
export function EditExamples() {
  return (
    <div className="space-y-4">
      {EDITS.map((edit, index) => {
        const base = index * 0.3;
        return (
          <motion.div key={edit.before} data-reveal initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }} viewport={view} transition={{ duration: 0.5, delay: base }}
            className="grid overflow-hidden rounded-2xl border border-ink-line bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)] sm:grid-cols-[1.1fr_1fr]">
            <div className="border-b border-ink-line px-6 py-6 sm:border-b-0 sm:border-r">
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-mute">{edit.context}</p>
              <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-2xl text-[#0F172A] sm:text-[1.7rem]">
                <span>{edit.before}</span>
                <motion.span data-reveal initial={{ opacity: 0, x: -10 }} whileInView={{ opacity: 1, x: 0 }} viewport={view} transition={{ duration: 0.4, delay: base + 0.5 }}><ArrowRight className="h-5 w-5 text-ink-mute" aria-hidden="true" /></motion.span>
                <motion.span data-reveal initial={{ opacity: 0, scale: 0.8 }} whileInView={{ opacity: 1, scale: 1 }} viewport={view} transition={{ type: "spring", stiffness: 320, damping: 16, delay: base + 0.8 }}
                  className="rounded-lg bg-outcome-d/10 px-2 text-outcome-d">{edit.after}</motion.span>
              </p>
            </div>
            <div className="grid grid-cols-2 divide-x divide-ink-line">
              <motion.div data-reveal initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={view} transition={{ duration: 0.4, delay: base + 1.2 }} className="px-5 py-6">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">To a text metric</p><p className="mt-1.5 text-[15px] text-ink-soft">{edit.metric}</p>
              </motion.div>
              <motion.div data-reveal initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={view} transition={{ duration: 0.4, delay: base + 1.6 }} className="px-5 py-6">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-mute">To a clinician</p><p className="mt-1.5 text-[15px] font-semibold text-outcome-d">{edit.clinical}</p>
              </motion.div>
            </div>
          </motion.div>
        );
      })}
    </div>
  );
}
