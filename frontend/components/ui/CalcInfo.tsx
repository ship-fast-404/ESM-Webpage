"use client";

import { Info, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { fmt } from "@/lib/format";
import type { TraceStep } from "@/lib/types";
import { Mx } from "./Mx";

export type CalcStep = Pick<TraceStep, "title" | "equation" | "substitution" | "reference"> & { value?: number | null; valueText?: string; note?: string };

const TraceContext = createContext<Map<string, TraceStep>>(new Map());
/** Makes the engine's calculation trace available to every ⓘ button below it. */
export function TraceProvider({ steps, children }: { steps: TraceStep[]; children: ReactNode }) {
  const [map] = useState(() => new Map(steps.map((s) => [s.id, s])));
  return <TraceContext.Provider value={map}>{children}</TraceContext.Provider>;
}

const WIDTH = 352;

/**
 * ⓘ button that opens the numerical working for one value: the equation as written in the white paper,
 * the numbers substituted into it, the result and the reference. In the dashboard every number shown
 * comes from the evaluation service's trace (`id`); nothing is calculated here.
 */
export function CalcInfo({ id, step, dark = false, label }: { id?: string; step?: CalcStep; dark?: boolean; label?: string }) {
  const trace = useContext(TraceContext);
  const data: CalcStep | undefined = step ?? (id ? trace.get(id) : undefined);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const place = useCallback(() => {
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - width / 2), window.innerWidth - width - 8);
    const height = panel.current?.offsetHeight ?? 220;
    const above = rect.bottom + height + 12 > window.innerHeight && rect.top - height - 12 > 0;
    setPos({ left, top: above ? rect.top - height - 8 : rect.bottom + 8, above });
  }, []);

  useLayoutEffect(() => { if (open) place(); }, [open, place]);
  useEffect(() => {
    if (!open) return;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent) { if (event.key === "Escape") { setOpen(false); button.current?.focus(); } return; }
      const target = event.target as Node;
      if (!panel.current?.contains(target) && !button.current?.contains(target)) setOpen(false);
    };
    window.addEventListener("keydown", close);
    window.addEventListener("pointerdown", close);
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("keydown", close); window.removeEventListener("pointerdown", close);
      window.removeEventListener("scroll", place, true); window.removeEventListener("resize", place);
    };
  }, [open, place]);

  if (!data) return null;
  const result = data.valueText ?? (data.value != null ? fmt(data.value) : null);

  return (
    <>
      <button ref={button} type="button" aria-expanded={open} aria-controls={open ? panelId : undefined}
        aria-label={`How ${label ?? data.title} is calculated`} title="Show the calculation"
        onClick={(event) => { event.stopPropagation(); setOpen((v) => !v); }}
        className={`inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full align-middle transition-colors ${dark ? "text-white/60 hover:bg-white/15 hover:text-white" : "text-ink-mute hover:bg-teal-soft hover:text-teal-deep"} ${open ? (dark ? "bg-white/15 text-white" : "bg-teal-soft text-teal-deep") : ""}`}>
        <Info className="h-4 w-4" aria-hidden="true" />
      </button>
      {open && typeof document !== "undefined" && createPortal(
        <div ref={panel} id={panelId} role="dialog" aria-label={`Calculation: ${data.title}`}
          style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? -9999, width: Math.min(WIDTH, (typeof window !== "undefined" ? window.innerWidth : WIDTH) - 16), zIndex: 60 }}
          className="rounded-2xl border border-ink-line bg-white p-4 text-left font-sans text-sm font-normal normal-case tracking-normal text-ink shadow-[0_18px_50px_-12px_rgba(41,46,56,0.35)]">
          <div className="flex items-start justify-between gap-3">
            <p className="text-[13px] font-semibold leading-snug text-ink"><Mx prose>{data.title}</Mx></p>
            <button type="button" onClick={() => { setOpen(false); button.current?.focus(); }} aria-label="Close calculation" className="-mr-1 -mt-1 rounded-full p-1 text-ink-mute hover:bg-paper hover:text-ink"><X className="h-3.5 w-3.5" aria-hidden="true" /></button>
          </div>
          <dl className="mt-3 space-y-2.5">
            <div><dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-mute">Formula</dt><dd className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-ink px-3 py-2 text-[13px] leading-relaxed text-white"><Mx>{data.equation}</Mx></dd></div>
            {data.substitution && <div><dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-mute">With the numbers</dt><dd className="mt-1 whitespace-pre-wrap break-words rounded-lg bg-paper px-3 py-2 font-mono text-xs leading-relaxed text-ink">{data.substitution.includes("\n") ? "" : "= "}<Mx prose>{data.substitution}</Mx></dd></div>}
            {result && <div className="flex items-baseline justify-between gap-3 border-t border-ink-line pt-2.5"><dt className="text-[10px] font-semibold uppercase tracking-wider text-ink-mute">Result</dt><dd className="font-mono text-base font-semibold text-teal-deep">{result}</dd></div>}
          </dl>
          {data.note && <p className="mt-2.5 text-xs leading-relaxed text-ink-soft"><Mx prose>{data.note}</Mx></p>}
          <p className="mt-2.5 text-[11px] text-ink-mute">{data.reference}</p>
        </div>, document.body)}
    </>
  );
}
