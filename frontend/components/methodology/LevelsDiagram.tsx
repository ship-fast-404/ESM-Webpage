"use client";

import { useEffect, useState } from "react";
import { useTourCue } from "@/lib/useTourCue";

/**
 * The four levels ESM reads a record at, drawn one inside the other (White Paper §2.4, §3.1).
 * ResourceType is not a level: it is the kind of an entity, so it is shown on the Entity ring.
 * Everything is visible without JavaScript; the only motion is the highlight stepping inwards.
 */
const LEVELS = [
  { id: "artifact", term: "Artifact", example: "OPConsultRecord", cy: 215, r: 205, labelY: 44, fill: "#F0F7F6", text: "The whole record of one consultation. ESM gives one score per artifact." },
  { id: "section", term: "Section", example: "Medications", cy: 265, r: 155, labelY: 144, fill: "#E3F1F0", text: "A named part of the artifact. Each Section has an importance score." },
  { id: "entity", term: "Entity", example: "Metformin · MedicationRequest", cy: 315, r: 105, labelY: 244, fill: "#BFE3DF", text: "One clinical item, such as a prescription. Its ResourceType says what kind of item it is and sets its importance." },
  { id: "field", term: "Field", example: "dose = 500 mg", cy: 365, r: 55, labelY: 360, fill: "#15998D", text: "One detail of an entity. This is the smallest thing ESM compares." },
] as const;

export function LevelsDiagram() {
  const [active, setActive] = useState(0);
  const [auto, setAuto] = useState(false);
  useEffect(() => { setAuto(!window.matchMedia("(prefers-reduced-motion: reduce)").matches); }, []);
  useEffect(() => {
    if (!auto) return;
    const timer = window.setInterval(() => setActive((v) => (v + 1) % LEVELS.length), 2600);
    return () => window.clearInterval(timer);
  }, [auto]);
  const choose = (index: number) => { setAuto(false); setActive(index); };
  useTourCue("levels", choose);                    // the narrated tour highlights the level it is describing

  return (
    <div className="grid items-center gap-x-16 gap-y-8 lg:grid-cols-2">
      <svg viewBox="0 0 520 430" role="img" aria-label="Four nested circles: an Artifact contains Sections, a Section contains entities, an entity contains fields" className="mx-auto w-full max-w-[30rem]">
        {LEVELS.map((level, index) => {
          const on = index === active, inner = level.id === "field";
          return (
            <g key={level.id} data-ring={level.id} data-active={on} onClick={() => choose(index)} className="cursor-pointer">
              <circle cx="260" cy={level.cy} r={level.r} fill={level.fill} stroke={on ? "#116F79" : "#15998D"} strokeOpacity={on ? 1 : 0.35} strokeWidth={on ? 3.5 : 1.2} style={{ transition: "stroke-width .4s ease, stroke-opacity .4s ease" }} />
              <text x="260" y={level.labelY} textAnchor="middle" fontSize="17" fontWeight="800" fill={inner ? "#fff" : on ? "#116F79" : "#292E38"} style={{ transition: "fill .4s ease" }}>{level.term}</text>
              <text x="260" y={level.labelY + 19} textAnchor="middle" fontSize="12.5" fill={inner ? "#E3F1F0" : "#4A5160"}>{level.example}</text>
            </g>
          );
        })}
      </svg>

      <div>
        <ol aria-label="The four levels, from the whole record down to one field" className="space-y-2">
          {LEVELS.map((level, index) => {
            const on = index === active;
            return (
              <li key={level.id}>
                <button type="button" aria-pressed={on} onClick={() => choose(index)} className={`flex w-full items-start gap-3.5 rounded-xl border px-4 py-3 text-left transition-colors duration-300 ${on ? "border-teal-deep bg-teal-mist" : "border-transparent hover:border-ink-line"}`}>
                  <span className="mt-0.5 h-5 w-5 shrink-0 rounded-full border border-teal/40" style={{ background: level.fill }} aria-hidden="true" />
                  <span className="min-w-0"><span className="block text-[15px] font-bold text-ink">{level.term}</span><span className="mt-0.5 block text-[15px] leading-relaxed text-ink-soft">{level.text}</span></span>
                </button>
              </li>
            );
          })}
        </ol>
        <p data-resource-type className="mt-4 rounded-xl bg-paper px-4 py-3 text-sm leading-relaxed text-ink-soft"><span className="font-bold text-ink">ResourceType</span> is not a fifth level. A Section lists its entities directly, and each entity has a ResourceType that says what kind it is: Condition, Observation, MedicationRequest and so on. One Section can hold entities of several ResourceTypes.</p>
      </div>
    </div>
  );
}
