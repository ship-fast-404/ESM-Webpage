"use client";

import { Braces, CircleCheck, CircleX, Download, ListTree, NotebookText, Table2, TriangleAlert } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalcInfo, TraceProvider } from "@/components/ui/CalcInfo";
import { api, ApiError, API_URL } from "@/lib/api";
import { fmt } from "@/lib/format";
import type { CaseLibrary, EvaluationResult, Outcome, SyntheticCase, Variant } from "@/lib/types";
import { JsonCompare } from "./JsonCompare";
import { buildModel } from "./model";
import { Legend, Letter } from "./shared";
import { NoteCompare } from "./NoteCompare";
import { TableCompare } from "./TableCompare";
import { TreeCompare } from "./TreeCompare";
import { UploadPanel } from "./UploadPanel";

type Source = "patients" | "paper" | "upload";
type View = "json" | "table" | "tree" | "note";
interface Loaded { result: EvaluationResult; groundTruth: string; generated: string; title: string; note: string; downloads?: { groundTruth: string; generated: string } }

const VIEWS: { id: View; label: string; hint: string; Icon: typeof Braces }[] = [
  { id: "json", label: "Side-by-side FHIR", hint: "", Icon: Braces },
  { id: "table", label: "Field details", hint: "", Icon: Table2 },
  { id: "tree", label: "Metric tree", hint: "", Icon: ListTree },
  { id: "note", label: "Note", hint: "", Icon: NotebookText },
];
const who = (c: SyntheticCase) => (c.patient ? `${c.patient.id} · ${c.patient.sex === "female" ? "F" : "M"}, ${c.patient.age} y` : c.case_id);

function Score({ label, value, id, tone }: { label: string; value: number; id: string; tone: string }) {
  return <div><p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-[0.1em] text-ink-mute">{label}<CalcInfo id={id} label={`${label}`} /></p><p data-score={label} className={`mt-1 font-mono text-3xl font-bold tabular-nums ${tone}`}>{fmt(value)}</p></div>;
}

export function Lab() {
  const params = useSearchParams(), router = useRouter();
  const [source, setSource] = useState<Source>(params.get("mode") === "upload" ? "upload" : "patients");
  const [library, setLibrary] = useState<CaseLibrary | null>(null);
  const [libraryError, setLibraryError] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [view, setView] = useState<View>("json");
  const resultRef = useRef<HTMLElement>(null);
  const reveal = () => window.setTimeout(() => resultRef.current?.scrollIntoView({ block: "start" }), 80);

  const runCase = useCallback(async (item: SyntheticCase, variant: Variant, scroll = true) => {
    setPicked(`${item.case_id}/${variant.variant_id}`); setBusy(true); setError(null); setLoaded(null);
    if (scroll) { router.replace(`/lab?case=${item.case_id}&variant=${variant.variant_id}`, { scroll: false }); reveal(); }
    try {
      const [records, result] = await Promise.all([api.records(item.case_id, variant.variant_id), api.evaluateDataset(item.case_id, variant.variant_id)]);
      setLoaded({ result, groundTruth: records.ground_truth, generated: records.generated, title: item.patient ? `${item.title} · patient ${who(item)}` : `${item.title} · ${variant.title}`, note: variant.description,
        downloads: { groundTruth: api.downloadUrl(item.case_id, variant.variant_id, "ground-truth"), generated: api.downloadUrl(item.case_id, variant.variant_id, "generated") } });
    } catch (e) { setError(e instanceof ApiError ? e.message : "The comparison failed."); }
    finally { setBusy(false); }
  }, [router]);

  const runUpload = async (pair: { groundTruth: string; generated: string; label: string }) => {
    setPicked("upload"); setBusy(true); setError(null); setLoaded(null); reveal();
    try { setLoaded({ result: await api.evaluateUpload(pair.groundTruth, pair.generated, pair.label), groundTruth: pair.groundTruth, generated: pair.generated, title: pair.label, note: "Uploaded pair. Nothing is stored after the comparison." }); }
    catch (e) { setError(e instanceof ApiError ? e.message : "The comparison failed."); }
    finally { setBusy(false); }
  };

  useEffect(() => {
    let cancelled = false;
    api.cases().then((data) => {
      if (cancelled) return;
      setLibrary(data);
      const wanted = data.cases.find((c) => c.case_id === params.get("case"));
      const variant = wanted?.variants.find((v) => v.variant_id === params.get("variant")) ?? wanted?.variants[0];
      if (wanted && variant) { setSource(wanted.group === "patient" ? "patients" : "paper"); void runCase(wanted, variant, false); }
    }).catch((e) => !cancelled && setLibraryError(e instanceof ApiError ? e.message : "The case library could not be loaded."));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const switchSource = (next: Source) => { setSource(next); router.replace(next === "upload" ? "/lab?mode=upload" : "/lab", { scroll: false }); };
  const find = (value: string) => { for (const item of library?.cases ?? []) for (const variant of item.variants) if (`${item.case_id}/${variant.variant_id}` === value) return { item, variant }; return null; };
  const choose = (value: string) => { const hit = find(value); if (hit) void runCase(hit.item, hit.variant); };
  const patients = library?.cases.filter((c) => c.group === "patient") ?? [];
  const paper = library?.cases.filter((c) => c.group !== "patient") ?? [];
  const model = useMemo(() => (loaded?.result.status === "SCORED" ? buildModel(loaded.result, loaded.groundTruth, loaded.generated) : null), [loaded]);
  const result = loaded?.result, scores = result?.artifact_scores;

  return (
    <div>
      <section aria-labelledby="pick-title" className="rounded-2xl border border-ink-line bg-white p-5">
        <h2 id="pick-title" className="sr-only">Choose two records to compare</h2>
        <div className="flex flex-wrap items-end gap-x-5 gap-y-4">
          <label className="flex min-w-[18rem] flex-1 flex-col gap-1.5 text-xs font-bold uppercase tracking-[0.08em] text-ink-mute">FHIR pair to compare
            <select id="pair-select" value={picked && picked !== "upload" ? picked : ""} disabled={!library} onChange={(e) => choose(e.target.value)} className="w-full rounded-lg border border-ink-line bg-white px-3 py-2.5 text-[15px] font-normal normal-case tracking-normal text-ink disabled:opacity-60">
              <option value="" disabled>{library ? "Choose a ground-truth and AI-generated pair…" : "Loading cases…"}</option>
              <optgroup label="Synthetic patients">{patients.map((c) => <option key={c.case_id} value={`${c.case_id}/${c.variants[0].variant_id}`}>{who(c)} · {c.title}</option>)}</optgroup>
              {paper.map((c) => <optgroup key={c.case_id} label={`White paper · ${c.title}`}>{c.variants.map((v) => <option key={v.variant_id} value={`${c.case_id}/${v.variant_id}`}>{v.title}</option>)}</optgroup>)}
            </select>
          </label>
          <button type="button" className="btn-primary !py-2.5" disabled={!picked || picked === "upload" || busy} onClick={() => picked && choose(picked)}>{busy ? "Comparing…" : "Compare"}</button>
          <button type="button" aria-pressed={source === "upload"} aria-expanded={source === "upload"} className="btn-secondary !py-2.5" onClick={() => switchSource(source === "upload" ? "patients" : "upload")}>{source === "upload" ? "Hide upload" : "Upload your own pair"}</button>
        </div>
        {libraryError && (
          <div role="alert" className="mt-4 flex gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900"><TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><p><span className="font-semibold">{libraryError}</span> Expected the evaluation service at <span className="font-mono">{API_URL}</span>.</p></div>
        )}
        {source === "upload" && <div className="mt-5"><UploadPanel onReady={(pair) => void runUpload(pair)} /></div>}
      </section>

      <section ref={resultRef} aria-labelledby="result-title" aria-live="polite" className="mt-10 scroll-mt-24">
        <h2 id="result-title" className="sr-only">Comparison</h2>
        {!busy && !loaded && !error && <p className="mt-2 rounded-2xl border border-dashed border-ink-line px-5 py-10 text-center text-[15px] text-ink-mute">Choose a pair above to compare.</p>}
        {busy && <div className="mt-4 rounded-2xl bg-paper px-5 py-10 text-center" aria-busy="true"><p className="text-[15px] font-semibold text-ink">Comparing the two records…</p><p className="mt-1 text-sm text-ink-mute">Validating with ndhm.in#6.5.0, then scoring.</p></div>}
        {error && <p role="alert" className="mt-4 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-900">{error}</p>}

        {loaded && result && (
          <TraceProvider key={result.evaluation_id} steps={result.trace}>
            <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
              <p className="max-w-3xl text-sm text-ink-soft"><span className="font-semibold text-ink">{loaded.title}.</span> {loaded.note}</p>
              {loaded.downloads && <p className="flex gap-2 text-sm"><a className="btn-ghost !py-1.5" href={loaded.downloads.groundTruth}><Download className="h-4 w-4" aria-hidden="true" />Ground truth</a><a className="btn-ghost !py-1.5" href={loaded.downloads.generated}><Download className="h-4 w-4" aria-hidden="true" />AI-generated</a></p>}
            </div>

            {scores && model ? (
              <div data-scores className="mt-5 grid gap-x-10 gap-y-5 rounded-2xl border border-ink-line bg-white p-5 sm:grid-cols-2 lg:grid-cols-[auto_auto_auto_1fr] lg:items-center">
                <Score label="ESM" value={scores.esm} id="artifact.esm" tone="text-[#0F172A]" />
                <Score label="Recall" value={scores.recall} id="artifact.recall" tone="text-teal-deep" />
                <Score label="Precision" value={scores.precision} id="artifact.precision" tone="text-amber-700" />
                <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-ink-soft lg:justify-end">
                  <span className="flex items-center gap-1.5 font-semibold text-teal-deep"><CircleCheck className="h-4 w-4" aria-hidden="true" />Gate passed</span>
                  <span data-counts>{model.pairs} matched · {model.missed} missed · {model.fabricated} fabricated</span>
                  <span className="flex items-center gap-2.5">{(["M", "S", "D", "I"] as Outcome[]).map((o) => <span key={o} className="flex items-center gap-1 font-mono text-[13px]"><Letter outcome={o} />{model.totals[o]}</span>)}</span>
                </div>
              </div>
            ) : (
              <div data-gate="failed" role="alert" className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-sm text-rose-900">
                <p className="flex items-center gap-2 text-base font-bold"><CircleX className="h-5 w-5" aria-hidden="true" />Not comparable: no score is given</p>
                <ul className="mt-2 list-disc space-y-1 pl-5">{result.gate.reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                <p className="mt-3 text-rose-800">A record that fails the gate is refused, not marked down. The two files are shown below as they were received.</p>
              </div>
            )}
            {(result.warnings.length > 0 || result.case.expected?.esm != null) && (
              <details className="mt-2 text-xs text-ink-mute"><summary className="cursor-pointer select-none hover:text-ink">Notes</summary>
                <ul className="mt-1.5 space-y-1">{result.case.expected?.esm != null && <li>The white paper reports ESM {fmt(result.case.expected.esm)} for this scenario ({result.case.expected.source}).</li>}{result.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
              </details>
            )}

            {scores && model ? (
              <>
                <div className="mt-8 flex flex-wrap items-end justify-between gap-4 border-b border-ink-line">
                  <div role="tablist" aria-label="Comparison view" className="flex gap-1">
                    {VIEWS.map(({ id, label, Icon }) => <button key={id} type="button" role="tab" id={`view-${id}`} aria-selected={view === id} aria-controls="view-panel" onClick={() => setView(id)} className={`-mb-px flex items-center gap-2 border-b-2 px-4 py-3 text-sm font-semibold transition-colors ${view === id ? "border-teal-deep text-teal-deep" : "border-transparent text-ink-mute hover:text-ink"}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}</button>)}
                  </div>
                  <div className="pb-3"><Legend /></div>
                </div>
                <div id="view-panel" role="tabpanel" aria-labelledby={`view-${view}`} className="mt-6">
                  {view === "json" && <JsonCompare model={model} groundTruth={loaded.groundTruth} generated={loaded.generated} />}
                  {view === "table" && <TableCompare model={model} scores={scores} />}
                  {view === "tree" && <TreeCompare model={model} scores={scores} />}
                  {view === "note" && <NoteCompare model={model} scores={scores} />}
                </div>
              </>
            ) : <div className="mt-8"><JsonCompare model={null} groundTruth={loaded.groundTruth} generated={loaded.generated} /></div>}
          </TraceProvider>
        )}
      </section>
    </div>
  );
}
