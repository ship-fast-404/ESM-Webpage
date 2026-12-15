"use client";

import dynamic from "next/dynamic";
import type { PdfViewerProps } from "./PdfViewerClient";

// PDF.js needs browser APIs, so the viewer is loaded on the client only.
const Client = dynamic(() => import("./PdfViewerClient"), {
  ssr: false,
  loading: () => <div role="status" className="flex h-[24rem] items-center justify-center rounded-2xl bg-ink text-sm text-white/70">Loading viewer…</div>,
});

export function PdfViewer(props: PdfViewerProps) {
  return <Client {...props} />;
}
