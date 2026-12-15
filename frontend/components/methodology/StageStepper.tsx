"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { STAGES } from "@/lib/content";

/** Sticky progress bar for the four stages: follows the scroll position and jumps to a stage on click. */
export function StageStepper() {
  const [active, setActive] = useState(-1);
  useEffect(() => {
    const update = () => {
      const line = window.innerHeight * 0.4;
      let current = -1;
      STAGES.forEach((stage, index) => { const node = document.getElementById(stage.id); if (node && node.getBoundingClientRect().top <= line) current = index; });
      setActive(current);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => { window.removeEventListener("scroll", update); window.removeEventListener("resize", update); };
  }, []);

  return (
    <nav aria-label="Stages" className="sticky top-20 z-30 border-b border-ink-line bg-white/90 backdrop-blur-md">
      <div className="container-page relative">
        <ol className="grid grid-cols-4">
          {STAGES.map((stage, index) => {
            const on = index === active, done = index < active;
            return (
              <li key={stage.id}>
                <a href={`#${stage.id}`} aria-current={on ? "step" : undefined}
                  className={`block px-2 py-3 text-center text-sm transition-colors sm:text-left ${on ? "font-semibold text-[#0F172A]" : done ? "text-ink-soft" : "text-ink-mute hover:text-ink"}`}>
                  <span className="mr-2 font-mono text-xs text-ink-mute">{stage.number}</span><span className="hidden sm:inline">{stage.name}</span><span className="sr-only sm:hidden">{stage.name}</span>
                </a>
              </li>
            );
          })}
        </ol>
        <span className="absolute inset-x-5 bottom-0 h-0.5 overflow-hidden sm:inset-x-8" aria-hidden="true">
          <motion.span className="block h-full origin-left bg-[#0F172A]" initial={false} animate={{ scaleX: Math.max(active + 1, 0) / STAGES.length }} transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }} />
        </span>
      </div>
    </nav>
  );
}
