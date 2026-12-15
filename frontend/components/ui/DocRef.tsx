import Link from "next/link";
import { FileText } from "lucide-react";
import { DOCS, type Ref } from "@/lib/content";

/** Citation chip: document, locator and the verified page / slide number. Opens the embedded viewer. */
export function DocRef({ refTo, className = "" }: { refTo: Ref; className?: string }) {
  const doc = DOCS[refTo.doc];
  return (
    <Link href={`/resources?doc=${doc.id}&page=${refTo.page}#${doc.id}`} title={`Open ${doc.title} at ${doc.unit} ${refTo.page}`}
      className={`chip hover:border-teal hover:text-teal-deep ${className}`}>
      <FileText className="h-3 w-3" aria-hidden="true" />
      <span>{doc.short} {refTo.locator}</span>
      <span className="text-ink-mute">· {doc.unit === "page" ? "p." : "slide"} {refTo.page}</span>
    </Link>
  );
}

export function DocRefs({ refs, className = "" }: { refs: readonly Ref[]; className?: string }) {
  return <div className={`flex flex-wrap gap-2 ${className}`}>{refs.map((r) => <DocRef key={`${r.doc}-${r.locator}`} refTo={r} />)}</div>;
}
