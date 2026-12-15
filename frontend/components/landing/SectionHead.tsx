import type { ReactNode } from "react";
import { Reveal } from "@/components/ui/Reveal";

const ALIGN = { center: "mx-auto items-center text-center", left: "items-start text-left", right: "items-start text-left lg:items-end lg:text-right" };

/** Eyebrow, heading and lead. The same three parts in every section; only the alignment changes. */
export function SectionHead({ id, eyebrow, title, align, children, still = false }: { id: string; eyebrow: string; title: string; align: keyof typeof ALIGN; children?: ReactNode; still?: boolean }) {
  const Wrap = still ? "div" : Reveal;
  return (
    <Wrap className={`flex max-w-2xl flex-col ${ALIGN[align]}`}>
      <span className="text-brand eyebrow-tone text-[13px] font-bold uppercase tracking-[0.1em]">{eyebrow}</span>
      <h2 id={`${id}-title`} className="mt-3 text-[1.75rem] font-extrabold leading-tight tracking-tight text-[#0F172A] sm:text-[2.1rem]">{title}</h2>
      {children && <div data-lead className="mt-4 text-[17px] leading-[1.7] text-ink-soft">{children}</div>}
    </Wrap>
  );
}
