"use client";

import { FileJson, TriangleAlert, Upload } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "@/lib/api";
import type { EsmConfigResponse } from "@/lib/types";

const MAX_BYTES = 2_000_000;

function FileSlot({ label, hint, value, onLoad }: { label: string; hint: string; value: { name: string; text: string } | null; onLoad: (file: { name: string; text: string } | null, error?: string) => void }) {
  const id = useId();
  const onChange = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!/\.json$/i.test(file.name) && file.type !== "application/json") return onLoad(null, `${file.name} is not a .json file.`);
    if (file.size > MAX_BYTES) return onLoad(null, `${file.name} is larger than 2 MB.`);
    onLoad({ name: file.name, text: await file.text() });
  };
  return (
    <div>
      <label htmlFor={id} className="label">{label}</label>
      <label htmlFor={id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-dashed border-ink-line bg-white p-4 transition-colors hover:border-teal focus-within:ring-2 focus-within:ring-teal">
        {value ? <FileJson className="h-5 w-5 shrink-0 text-teal-deep" aria-hidden="true" /> : <Upload className="h-5 w-5 shrink-0 text-ink-mute" aria-hidden="true" />}
        <span className="min-w-0 text-sm">
          <span className="block truncate font-medium text-ink">{value ? value.name : "Choose a JSON file"}</span>
          <span className="block text-xs text-ink-mute">{value ? `${(value.text.length / 1000).toFixed(1)} kB` : hint}</span>
        </span>
        <input id={id} type="file" accept=".json,application/json" className="sr-only" onChange={onChange} />
      </label>
    </div>
  );
}

export function UploadPanel({ onReady }: { onReady: (pair: { groundTruth: string; generated: string; label: string }) => void }) {
  const [truth, setTruth] = useState<{ name: string; text: string } | null>(null);
  const [generated, setGenerated] = useState<{ name: string; text: string } | null>(null);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmId = useId();
  const [validator, setValidator] = useState<EsmConfigResponse["validator"] | null>(null);
  useEffect(() => { api.config().then((c) => setValidator(c.validator)).catch(() => setValidator(null)); }, []);

  return (
    <div className="card p-6">
      <div role="alert" className="flex gap-3 rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        <TriangleAlert className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
        <p><strong>Upload synthetic or appropriately de-identified test records only. Do not upload real patient information.</strong></p>
      </div>
      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <FileSlot label="Ground truth (clinician-authored)" hint="OPConsultRecord Bundle · .json · up to 2 MB" value={truth} onLoad={(file, err) => { setTruth(file); setError(err ?? null); }} />
        <FileSlot label="AI-generated record" hint="The record to evaluate against it · .json · up to 2 MB" value={generated} onLoad={(file, err) => { setGenerated(file); setError(err ?? null); }} />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
      <div className="mt-5 flex items-start gap-3">
        <input id={confirmId} type="checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1 h-4 w-4 rounded border-ink-line text-teal-deep focus:ring-teal" />
        <label htmlFor={confirmId} className="text-sm text-ink-soft">I confirm both files are synthetic or appropriately de-identified test records and contain no real patient information.</label>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-4 border-t border-ink-line pt-5">
        <p className="max-w-md text-xs leading-relaxed text-ink-mute" data-upload-retention>
          Every uploaded record is checked by the HL7 FHIR validator with the ABDM package ndhm.in#6.5.0 before anything is scored.{" "}
          {validator?.backend === "service" ? (
            <>On this site the check is run by HL7&apos;s validation service ({new URL(validator.service!).host}), so each uploaded record is sent there for validation, except the synthetic records published with this site. This site does not store or log the records, and they are not available at any URL. One pair at a time.</>
          ) : validator?.backend === "local" ? (
            <>Retention: records exist only for that request, in memory and in a private temporary folder the validator reads, which is deleted as soon as it finishes. They are not stored, not logged, not sent to any other service and not available at any URL. One pair at a time.</>
          ) : (
            <>One pair at a time.</>
          )}
        </p>
        <button type="button" className="btn-primary" disabled={!truth || !generated || !confirmed}
          onClick={() => truth && generated && onReady({ groundTruth: truth.text, generated: generated.text, label: `${truth.name} vs ${generated.name}`.slice(0, 80) })}>
          Compare this pair
        </button>
      </div>
    </div>
  );
}
