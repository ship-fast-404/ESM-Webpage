"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { PdfViewer } from "./PdfViewer";

export interface DocumentInfo {
  id: string; title: string; url: string; fileName: string; unit: "page" | "slide"; pages: number; kind: string;
  references: { label: string; locator: string; page: number }[];
}

export function DocumentSection({ doc }: { doc: DocumentInfo }) {
  const params = useSearchParams();
  const requested = params.get("doc") === doc.id ? Number(params.get("page")) : NaN;
  const [page, setPage] = useState(Number.isFinite(requested) && requested >= 1 && requested <= doc.pages ? requested : 1);
  useEffect(() => { if (Number.isFinite(requested) && requested >= 1 && requested <= doc.pages) setPage(requested); }, [requested, doc.pages]);
  const jump = (target: number) => { setPage(target); document.getElementById(`${doc.id}-viewer`)?.scrollIntoView({ block: "start" }); };

  return (
    <section id={doc.id} aria-labelledby={`${doc.id}-title`} className="scroll-mt-24">
      <p className="eyebrow">{doc.kind}</p>
      <h2 id={`${doc.id}-title`} className="mt-2 text-2xl sm:text-3xl">{doc.title}</h2>
      <div className="mt-6 grid gap-8 xl:grid-cols-[minmax(0,1fr)_19rem]">
        <div id={`${doc.id}-viewer`} className="min-w-0 scroll-mt-24">
          <PdfViewer url={doc.url} title={doc.title} unit={doc.unit} page={page} onPageChange={setPage} fileName={doc.fileName} />
        </div>
        <aside className="space-y-6">
          <div>
            <h3 className="font-sans text-sm font-semibold text-ink">Jump to</h3>
            <ul className="mt-3 max-h-[32rem] space-y-0.5 overflow-auto text-sm">
              {doc.references.map((reference) => (
                <li key={reference.label}>
                  <button type="button" onClick={() => jump(reference.page)} aria-current={page === reference.page ? "true" : undefined}
                    className={`flex w-full items-baseline justify-between gap-3 rounded-lg px-2 py-1.5 text-left hover:bg-teal-soft ${page === reference.page ? "bg-teal-soft text-teal-deep" : "text-ink-soft"}`}>
                    <span>{reference.label}<span className="block text-xs text-ink-mute">{reference.locator}</span></span>
                    <span className="shrink-0 font-mono text-xs text-ink-mute">{doc.unit === "page" ? "p." : "slide"} {reference.page}</span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </aside>
      </div>
    </section>
  );
}
