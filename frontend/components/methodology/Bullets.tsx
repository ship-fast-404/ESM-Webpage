import type { ReactNode } from "react";
import { Reveal } from "@/components/ui/Reveal";

export interface BulletItem { mark: ReactNode; term: string; text: ReactNode; tone?: string }

/** A short list where each item has a marker (letter, code or icon), a bold term and one line of explanation. */
export function Bullets({ title, items, columns = 1 }: { title?: string; items: BulletItem[]; columns?: 1 | 2 }) {
  return (
    <div>
      {title && <p className="mb-3 text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">{title}</p>}
      <ul className={columns === 2 ? "grid gap-x-8 gap-y-4 sm:grid-cols-2" : "space-y-3"}>
        {items.map((item, index) => (
          <Reveal as="li" key={item.term} delay={index * 0.06} className="flex items-start gap-3.5">
            <span className={`mt-0.5 flex h-8 min-w-8 shrink-0 items-center justify-center rounded-lg px-1.5 font-mono text-xs font-semibold ${item.tone ?? "bg-teal-soft text-teal-deep"}`}>{item.mark}</span>
            <p className="text-[15px] leading-relaxed text-ink-soft"><span className="font-semibold text-ink">{item.term}.</span> {item.text}</p>
          </Reveal>
        ))}
      </ul>
    </div>
  );
}
