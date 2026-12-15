import { ArrowUpRight, FileText } from "lucide-react";

/** A small, quiet link to a PDF that opens in a new tab. */
export function PdfLink({ href, label, meta }: { href: string; label: string; meta: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer"
      className="group inline-flex items-center gap-2 rounded-lg border border-ink-line bg-white px-3 py-2 text-sm text-ink transition-colors hover:border-teal hover:text-teal-deep">
      <FileText className="h-4 w-4 text-teal-deep" aria-hidden="true" />
      <span className="font-medium">{label}</span>
      <span className="text-ink-mute">{meta}</span>
      <ArrowUpRight className="h-3.5 w-3.5 text-ink-mute transition-colors group-hover:text-teal-deep" aria-hidden="true" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
