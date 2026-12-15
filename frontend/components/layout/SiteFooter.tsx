import Link from "next/link";
import { DOCS, FOOTER_NAV as NAV } from "@/lib/content";

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-ink-line bg-white">
      <span className="brand-bar" aria-hidden="true" />
      <div className="container-page grid gap-10 py-12 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="text-[15px] font-semibold tracking-[0.2em]">TANUH</p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">
            EMR Similarity Metric (ESM) v1.3 is a proposed framework under review. It is not an established clinical standard and is not certified against any.
          </p>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-ink-soft">The Evaluation Lab is for synthetic or appropriately de-identified test records only.</p>
        </div>
        <nav aria-label="Footer">
          <p className="eyebrow mb-3">Explore</p>
          <ul className="space-y-2 text-sm">{NAV.map((item) => <li key={item.href}><Link href={item.href} className="text-ink-soft hover:text-teal-deep">{item.label}</Link></li>)}</ul>
        </nav>
        <div>
          <p className="eyebrow mb-3">Documents</p>
          <ul className="space-y-2 text-sm">
            {Object.values(DOCS).map((doc) => <li key={doc.id}><Link href={`/resources#${doc.id}`} className="text-ink-soft hover:text-teal-deep">{doc.title}</Link></li>)}
          </ul>
        </div>
      </div>
      <div className="border-t border-ink-line">
        <p className="container-page py-5 text-xs text-ink-mute">Voice to Medical Records (V2MR) initiative · ESM v1.3 · Research review platform</p>
      </div>
    </footer>
  );
}
