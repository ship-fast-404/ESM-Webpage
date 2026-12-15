"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Mx } from "@/components/ui/Mx";
import { fmt } from "@/lib/format";
import type { ArtifactResult, FieldOutcome, TraceStep } from "@/lib/types";
import { codeOf, codeVerdict, entityIds, flawed, KIND, name, type Model, type Row, type SectionModel } from "./model";
import { Letter, OUTCOME_WORD } from "./shared";

type Selected = { type: "esm" } | { type: "recall" } | { type: "precision" } | { type: "section"; section: SectionModel } | { type: "row"; row: Row } | { type: "field"; field: FieldOutcome } | { type: "code"; row: Row };

// Node styles: process (grey), score (teal), missed (rose), fabricated (violet), result (dark).
const TONE = {
  score: "border-teal/50 bg-teal-mist", plain: "border-ink-line bg-white", missed: "border-outcome-d/50 bg-outcome-d/10", fabricated: "border-outcome-i/50 bg-outcome-i/10",
  warn: "border-outcome-s/50 bg-outcome-s/10", precision: "border-amber-300 bg-amber-50", result: "border-[#0F172A] bg-[#0F172A] text-white",
};

function Box({ id, tone, active, onClick, children, wide }: { id: string; tone: keyof typeof TONE; active: boolean; onClick: () => void; children: React.ReactNode; wide?: boolean }) {
  return (
    <button type="button" data-id={id} aria-pressed={active} onClick={onClick}
      className={`relative z-10 ${wide ? "w-56" : "w-40"} shrink-0 rounded-lg border px-2.5 py-2 text-center text-[12px] leading-snug transition-shadow ${TONE[tone]} ${active ? "ring-2 ring-teal-deep ring-offset-1" : "hover:shadow-card"}`}>
      {children}
    </button>
  );
}
const Level = ({ label, hint, children }: { label: string; hint: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-4">
    <p className="w-20 shrink-0 text-[11px] font-bold uppercase leading-tight tracking-[0.08em] text-ink-mute">{label}{hint}</p>
    <div className="flex flex-1 justify-center gap-3">{children}</div>
  </div>
);

function Steps({ steps }: { steps: (TraceStep | undefined)[] }) {
  return (
    <div className="grid items-start gap-3 md:grid-cols-2 xl:grid-cols-4">
      {steps.filter((s): s is TraceStep => !!s).map((s) => (
        <div key={s.id} className="rounded-xl border border-ink-line bg-white p-3">
          <p className="text-xs font-bold tracking-[0.02em] text-ink-mute"><Mx prose>{s.title}</Mx></p>
          <p className="mt-1.5 text-[14px] text-ink-soft"><Mx>{s.equation}</Mx></p>
          <p className="mt-1 break-words font-mono text-[13px] text-ink">= <Mx prose>{s.substitution}</Mx></p>
          {s.value !== null && s.value !== undefined && <p className="mt-1 font-mono text-base font-bold text-teal-deep">= {fmt(s.value)}</p>}
          <p className="mt-1.5 text-[11px] text-ink-mute">{s.reference}</p>
        </div>
      ))}
    </div>
  );
}

function Panel({ selected, model }: { selected: Selected; model: Model }) {
  const t = (id: string) => model.trace.get(id);
  const title = (text: string, lead: string) => <><h4 className="text-base font-bold text-ink">{text}</h4><p className="mb-3 mt-1 max-w-4xl text-sm text-ink-soft">{lead}</p></>;
  if (selected.type === "esm") return <>{title("ESM", "The last step: Recall and Precision are kept apart all the way up and combined only here, as their F1.")}<Steps steps={[t("artifact.esm")]} /></>;
  if (selected.type === "recall") return <>{title("Record Recall", "How much of what the clinician wrote was captured. Each Section’s Recall is multiplied by its share and added up.")}<Steps steps={[t("artifact.recall")]} /></>;
  if (selected.type === "precision") return <>{title("Record Precision", "How much of what the AI wrote is right. Each Section’s Precision is multiplied by its share and added up.")}<Steps steps={[t("artifact.precision")]} /></>;
  if (selected.type === "section") {
    const s = selected.section.section;
    return <>{title(s.title, `Its entities are averaged by ResourceType importance. It then passes ${fmt(s.recall_contribution)} up to Recall and ${fmt(s.precision_contribution)} up to Precision.`)}<Steps steps={[t(`section.${s.key}.recall`), t(`section.${s.key}.alpha_r`), t(`section.${s.key}.precision`), t(`section.${s.key}.alpha_p`)]} /></>;
  }
  if (selected.type === "row") {
    const { row } = selected, ids = entityIds(row);
    const share = [row.gRow && `It is ${fmt(row.gRow.normalised_weight)} of this Section’s Recall`, row.aRow && `${row.gRow ? "and " : "It is "}${fmt(row.aRow.normalised_weight)} of its Precision`].filter(Boolean).join(" ");
    return <>{title(name(row.g ?? row.a), `${row.kind === "pair" ? "Its Recall and Precision are counted from the field outcomes below it." : KIND[row.kind].note} ${share}.`)}{ids && <Steps steps={[t(ids.recall), t(ids.precision)]} />}</>;
  }
  if (selected.type === "code") {
    const v = codeVerdict(selected.row);
    return (
      <>
        {title("Code matching", "Stage 2 decides which entities pair up. The code is not counted as a field.")}
        <dl className="space-y-2 text-sm">
          <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">Ground-truth code</dt><dd className="break-words font-mono text-[13px] text-ink">{codeOf(selected.row.g) ?? "no entity"}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">AI-generated code</dt><dd className="break-words font-mono text-[13px] text-ink">{codeOf(selected.row.a) ?? "no entity"}</dd></div>
          <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">Rule M1 · {v.label}</dt><dd className="text-ink-soft">{v.detail}</dd></div>
        </dl>
        <p className="mt-3 text-xs text-ink-mute">Two entities pair when they are the same ResourceType and the generated code is identical to the ground-truth code, or its parent or grandparent. White Paper §3.2.3, p. 6.</p>
      </>
    );
  }
  const { field } = selected;
  return (
    <>
      <h4 className="font-mono text-base font-bold text-ink">{field.field}</h4>
      <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-ink"><Letter outcome={field.outcome} />{OUTCOME_WORD[field.outcome]}</p>
      <dl className="mt-3 space-y-2 text-sm">
        <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">Ground truth</dt><dd className="break-words text-ink">{field.ground_truth ?? "absent"}</dd></div>
        <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">AI-generated</dt><dd className="break-words text-ink">{field.generated ?? "absent"}</dd></div>
        <div><dt className="text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">Comparator {field.comparator}</dt><dd className="text-ink-soft">{field.explanation}</dd></div>
      </dl>
    </>
  );
}

/** Metric tree: the white paper's bottom-up aggregation, drawn as boxes and arrows. Fields feed an entity, entities a Section, Sections the record, and the record ESM. */
export function TreeCompare({ model, scores }: { model: Model; scores: ArtifactResult }) {
  const firstSection = model.sections.find((s) => s.rows.some(flawed)) ?? model.sections.find((s) => s.rows.length) ?? model.sections[0];
  const [sectionKey, setSectionKey] = useState(firstSection?.section.key ?? "");
  const section = model.sections.find((s) => s.section.key === sectionKey) ?? firstSection;
  const defaultRow = (s?: SectionModel) => (s?.rows.find((r) => r.kind === "pair" && flawed(r)) ?? s?.rows.find((r) => r.kind === "pair") ?? s?.rows[0])?.key ?? "";
  const [rowKey, setRowKey] = useState(() => defaultRow(firstSection));
  const row = section?.rows.find((r) => r.key === rowKey) ?? section?.rows[0];
  const [activeId, setActiveId] = useState("esm");
  const [selected, setSelected] = useState<Selected>({ type: "esm" });
  const pick = (id: string, value: Selected) => { setActiveId(id); setSelected(value); };

  // Edges are measured from the rendered boxes, child (below) to parent (above), so the arrows always point up.
  const edges = useMemo(() => {
    const list: [string, string, string][] = [["recall", "esm", "#116F79"], ["precision", "esm", "#B45309"]];
    for (const s of model.sections) { if (s.section.m_g > 0) list.push([`s:${s.section.key}`, "recall", "#116F79"]); if (s.section.m_a > 0) list.push([`s:${s.section.key}`, "precision", "#B45309"]); }
    for (const r of section?.rows ?? []) list.push([`r:${r.key}`, `s:${section!.section.key}`, "#6B7280"]);
    if (row) { list.push(["f:code", `r:${row.key}`, "#6B7280"]); if (row.kind === "pair") for (const o of row.outcomes) list.push([`f:${o.field}`, `r:${row.key}`, "#6B7280"]); }
    return list;
  }, [model, section, row]);
  const canvas = useRef<HTMLDivElement>(null);
  const [lines, setLines] = useState<{ d: string; color: string }[]>([]);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const draw = () => {
      const base = el.getBoundingClientRect();
      const at = (id: string) => { const n = el.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`); if (!n) return null; const r = n.getBoundingClientRect(); return { x: r.left - base.left + r.width / 2, top: r.top - base.top, bottom: r.bottom - base.top }; };
      setSize({ w: el.scrollWidth, h: el.scrollHeight });
      setLines(edges.flatMap(([from, to, color]) => { const a = at(from), b = at(to); if (!a || !b) return []; const mid = (a.top + b.bottom) / 2; return [{ d: `M ${a.x} ${a.top} V ${mid} H ${b.x} V ${b.bottom + 1}`, color }]; }));
    };
    draw();
    const observer = new ResizeObserver(draw); observer.observe(el);
    return () => observer.disconnect();
  }, [edges]);

  if (!section) return <p className="text-sm text-ink-mute">This record has no Sections to draw.</p>;
  const chooseSection = (s: SectionModel) => { setSectionKey(s.section.key); setRowKey(defaultRow(s)); pick(`s:${s.section.key}`, { type: "section", section: s }); };
  const v = row ? codeVerdict(row) : null;

  return (
    <div className="space-y-5">
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-ink-soft">
          <p className="text-sm text-ink-mute">Read from the bottom up. Select any box.</p>
          <ul className="flex flex-wrap gap-x-4 gap-y-1" aria-label="Box colours">
            {([["matched", TONE.score], ["field error", TONE.warn], ["missed", TONE.missed], ["fabricated", TONE.fabricated]] as const).map(([label, tone]) => <li key={label} className="flex items-center gap-1.5"><span className={`h-3 w-3 rounded border ${tone}`} aria-hidden="true" />{label}</li>)}
          </ul>
        </div>
        <div className="mt-3 overflow-x-auto rounded-2xl border border-ink-line bg-white">
          <div ref={canvas} data-tree className="relative min-w-max space-y-9 p-5">
            <svg aria-hidden="true" className="pointer-events-none absolute left-0 top-0" width={size.w} height={size.h}>
              <defs>{["#116F79", "#B45309", "#6B7280"].map((c) => <marker key={c} id={`arrow-${c.slice(1)}`} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 L8 4 L0 8 Z" fill={c} /></marker>)}</defs>
              {lines.map((l, i) => <path key={i} d={l.d} fill="none" stroke={l.color} strokeWidth="1.2" opacity="0.75" markerEnd={`url(#arrow-${l.color.slice(1)})`} />)}
            </svg>

            <Level label="Result" hint="">
              <Box id="esm" tone="result" wide active={activeId === "esm"} onClick={() => pick("esm", { type: "esm" })}><b className="block text-[13px]">ESM = {fmt(scores.esm)}</b></Box>
            </Level>
            <Level label="Record" hint="">
              <Box id="recall" tone="score" wide active={activeId === "recall"} onClick={() => pick("recall", { type: "recall" })}><b className="block text-[13px] text-teal-deep">Recall <Mx>R</Mx> = {fmt(scores.recall)}</b></Box>
              <Box id="precision" tone="precision" wide active={activeId === "precision"} onClick={() => pick("precision", { type: "precision" })}><b className="block text-[13px] text-amber-800">Precision <Mx>P</Mx> = {fmt(scores.precision)}</b></Box>
            </Level>
            <Level label="Sections" hint="">
              {model.sections.map((s) => { const on = s.section.key === section.section.key; return (
                <Box key={s.section.key} id={`s:${s.section.key}`} tone={on ? "score" : "plain"} active={activeId === `s:${s.section.key}`} onClick={() => chooseSection(s)}>
                  <b className="block text-ink">{s.section.title}</b>
                  <span className="font-mono text-[11px]"><span className="text-teal-deep"><Mx>R_s</Mx> {fmt(s.section.recall)}</span> · <span className="text-amber-700"><Mx>P_s</Mx> {fmt(s.section.precision)}</span></span>
                </Box>
              ); })}
            </Level>
            <Level label="Entities" hint="">
              {!section.rows.length && <p className="py-3 text-sm text-ink-mute">No entities on either side.</p>}
              {section.rows.map((r) => { const pair = r.kind === "pair", tone = pair ? (flawed(r) ? "warn" : "score") : r.g ? "missed" : "fabricated"; return (
                <Box key={r.key} id={`r:${r.key}`} tone={tone} active={activeId === `r:${r.key}`} onClick={() => { setRowKey(r.key); pick(`r:${r.key}`, { type: "row", row: r }); }}>
                  <b className="block text-ink">{name(r.g ?? r.a)}</b>
                  <span className="font-mono text-[11px]">{r.gRow && <span className="text-teal-deep"><Mx>R</Mx> {fmt(pair ? r.score?.recall ?? 0 : 0)}</span>}{r.gRow && r.aRow && " · "}{r.aRow && <span className="text-amber-700"><Mx>P</Mx> {fmt(pair ? r.score?.precision ?? 0 : 0)}</span>}</span>
                  {!pair && <span className="block text-[10.5px] text-ink-mute">{KIND[r.kind].label.toLowerCase()}</span>}
                </Box>
              ); })}
            </Level>
            {row && v && (
              <Level label="Fields" hint="">
                <Box id="f:code" tone={v.ok ? "score" : row.g ? "missed" : "fabricated"} active={activeId === "f:code"} onClick={() => pick("f:code", { type: "code", row })}>
                  <b className="block font-mono text-ink">code</b>
                  <span className="block font-mono text-[10.5px] text-ink-soft">{[row.g?.code?.code, row.a?.code?.code].filter(Boolean).join(row.g && row.a ? " ↔ " : "") || "no code"}</span>
                </Box>
                {row.kind === "pair" && row.outcomes.map((o) => (
                  <Box key={o.field} id={`f:${o.field}`} tone={o.outcome === "M" ? "plain" : o.outcome === "S" ? "warn" : o.outcome === "D" ? "missed" : "fabricated"} active={activeId === `f:${o.field}`} onClick={() => pick(`f:${o.field}`, { type: "field", field: o })}>
                    <span className="flex items-center justify-center gap-1.5"><Letter outcome={o.outcome} /><b className="font-mono text-ink">{o.field}</b></span>
                    <span className="mt-0.5 block break-words text-[10.5px] text-ink-soft">{o.outcome === "M" ? o.ground_truth : `${o.ground_truth ?? "absent"} → ${o.generated ?? "absent"}`}</span>
                  </Box>
                ))}
              </Level>
            )}
          </div>
        </div>
      </div>
      <aside aria-label="Calculation for the selected box" aria-live="polite" className="rounded-2xl bg-paper p-5">
        <p className="mb-2 text-xs font-bold uppercase tracking-[0.1em] text-teal-deep">Calculation</p>
        <Panel selected={selected} model={model} />
      </aside>
    </div>
  );
}
