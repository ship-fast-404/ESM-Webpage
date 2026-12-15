"use client";

import { ChevronLeft, ChevronRight, Download, ExternalLink, Maximize2, Minimize2, MoveHorizontal, ZoomIn, ZoomOut } from "lucide-react";
import { Component, useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

// Worker served from this site (copied from the installed pdfjs-dist by scripts/copy-pdf-worker.mjs).
// It must be configured in the same module that renders <Document>.
pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3];

/** Catches render-time failures inside PDF.js / react-pdf so a broken document never takes the page down. */
class ViewerBoundary extends Component<{ onError: (message: string) => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { this.props.onError(error?.message ? `The viewer reported: ${error.message}` : "The viewer stopped unexpectedly."); }
  render() { return this.state.failed ? null : this.props.children; }
}

export interface PdfViewerProps { url: string; title: string; unit: "page" | "slide"; page: number; onPageChange: (page: number) => void; fileName: string; compact?: boolean }

export default function PdfViewerClient({ url, title, unit, page, onPageChange, fileName, compact = false }: PdfViewerProps) {
  const frameRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<number | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);            // 1 = fit to width
  const [fullscreen, setFullscreen] = useState(false);
  const [draft, setDraft] = useState(String(page));

  useEffect(() => setDraft(String(page)), [page]);
  useEffect(() => {
    const node = scrollRef.current;
    if (!node) return;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === frameRef.current);
    document.addEventListener("fullscreenchange", onChange);
    return () => document.removeEventListener("fullscreenchange", onChange);
  }, []);

  const go = useCallback((next: number) => {
    const clamped = Math.min(Math.max(1, Math.round(next) || 1), pages ?? 1);
    onPageChange(clamped);
    scrollRef.current?.scrollTo({ top: 0 });
  }, [onPageChange, pages]);
  const stepZoom = (direction: 1 | -1) => setZoom((z) => ZOOMS[Math.min(Math.max(ZOOMS.findIndex((v) => v >= z) + direction, 0), ZOOMS.length - 1)]);
  const toggleFullscreen = () => (document.fullscreenElement ? document.exitFullscreen() : frameRef.current?.requestFullscreen?.())?.catch?.(() => undefined);
  const onKeyDown = (event: React.KeyboardEvent) => {
    if ((event.target as HTMLElement).tagName === "INPUT") return;
    if (event.key === "ArrowRight" || event.key === "PageDown") { event.preventDefault(); go(page + 1); }
    if (event.key === "ArrowLeft" || event.key === "PageUp") { event.preventDefault(); go(page - 1); }
  };

  const Unit = unit === "slide" ? "Slide" : "Page";
  const tool = "inline-flex h-9 min-w-9 items-center justify-center gap-1.5 rounded-lg px-2 text-sm text-white/85 hover:bg-white/10 disabled:opacity-40";

  return (
    <div ref={frameRef} className={`flex flex-col overflow-hidden rounded-2xl border border-ink-line bg-ink ${fullscreen ? "h-screen rounded-none" : ""}`}>
      <div role="toolbar" aria-label={`${title} viewer controls`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-b border-white/10 px-2 py-1.5">
        <div className="flex items-center gap-1">
          <button type="button" className={tool} onClick={() => go(page - 1)} disabled={page <= 1} aria-label={`Previous ${unit}`}><ChevronLeft className="h-4 w-4" aria-hidden="true" /></button>
          <form className="flex items-center gap-1.5 text-sm text-white/85" onSubmit={(event) => { event.preventDefault(); go(Number(draft)); }}>
            <label htmlFor={`${fileName}-page`} className="hidden sm:inline">{Unit}</label>
            <input id={`${fileName}-page`} aria-label={`${Unit} number`} inputMode="numeric" value={draft} onChange={(e) => setDraft(e.target.value.replace(/\D/g, ""))} onBlur={() => go(Number(draft))}
              className="h-8 w-11 rounded-md border border-white/20 bg-white/10 text-center text-sm text-white focus:border-teal focus:outline-none" />
            <span className="text-white/60">of {pages ?? "…"}</span>
          </form>
          <button type="button" className={tool} onClick={() => go(page + 1)} disabled={!pages || page >= pages} aria-label={`Next ${unit}`}><ChevronRight className="h-4 w-4" aria-hidden="true" /></button>
        </div>
        <div className="flex items-center gap-0.5">
          <button type="button" className={tool} onClick={() => stepZoom(-1)} disabled={zoom <= ZOOMS[0]} aria-label="Zoom out"><ZoomOut className="h-4 w-4" aria-hidden="true" /></button>
          <span className="w-12 text-center font-mono text-xs text-white/70" aria-live="polite">{Math.round(zoom * 100)}%</span>
          <button type="button" className={tool} onClick={() => stepZoom(1)} disabled={zoom >= ZOOMS[ZOOMS.length - 1]} aria-label="Zoom in"><ZoomIn className="h-4 w-4" aria-hidden="true" /></button>
          <button type="button" className={tool} onClick={() => setZoom(1)} aria-pressed={zoom === 1}><MoveHorizontal className="h-4 w-4" aria-hidden="true" /><span className="hidden md:inline">Fit width</span><span className="sr-only md:hidden">Fit to width</span></button>
          <button type="button" className={tool} onClick={toggleFullscreen} aria-pressed={fullscreen}>
            {fullscreen ? <Minimize2 className="h-4 w-4" aria-hidden="true" /> : <Maximize2 className="h-4 w-4" aria-hidden="true" />}<span className="hidden md:inline">{fullscreen ? "Exit full screen" : "Full screen"}</span><span className="sr-only md:hidden">Full screen</span>
          </button>
          <a className={tool} href={url} download={fileName}><Download className="h-4 w-4" aria-hidden="true" /><span className="hidden md:inline">Download</span><span className="sr-only md:hidden">Download PDF</span></a>
          <a className={tool} href={`${url}#page=${page}`} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" aria-hidden="true" /><span className="hidden lg:inline">New tab</span><span className="sr-only lg:hidden">Open in new tab</span></a>
        </div>
      </div>

      <div ref={scrollRef} tabIndex={0} onKeyDown={onKeyDown} aria-label={`${title}, ${unit} ${page}${pages ? ` of ${pages}` : ""}. Use the arrow keys to change ${unit}.`}
        className={`overflow-auto bg-[#3a404c] p-3 sm:p-5 ${fullscreen ? "flex-1" : unit === "slide" ? "max-h-[70vh] min-h-[16rem]" : compact ? "h-[38rem] max-h-[80vh]" : "h-[75vh] min-h-[24rem]"}`}>
        {failed ? (
          <div role="alert" className="mx-auto max-w-md rounded-xl bg-white p-6 text-center">
            <p className="font-semibold text-ink">This document could not be displayed here.</p>
            <p className="mt-2 text-sm text-ink-soft">{failed}</p>
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <a href={url} target="_blank" rel="noopener noreferrer" className="btn-primary">Open the PDF in a new tab</a>
              <a href={url} download={fileName} className="btn-secondary">Download PDF</a>
            </div>
          </div>
        ) : (
          <ViewerBoundary onError={setFailed}>
          {/* suspense={false}: use the explicit loading / error props and onLoadError rather than Suspense. */}
          <Document file={url} suspense={false} onLoadSuccess={(doc) => setPages(doc.numPages)}
            onLoadError={(error) => setFailed(error?.message ? `The viewer reported: ${error.message}` : "The file may be missing or your browser may be blocking the viewer.")}
            loading={<p role="status" className="py-24 text-center text-sm text-white/70">Loading document…</p>} error={<span />}>
            {width > 0 && <Page pageNumber={Math.min(page, pages ?? page)} width={Math.max(Math.floor((width - 2) * zoom), 200)}
              loading={<p role="status" className="py-24 text-center text-sm text-white/70">Rendering {unit} {page}…</p>} />}
          </Document>
          </ViewerBoundary>
        )}
      </div>
    </div>
  );
}
