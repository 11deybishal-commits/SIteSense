"use client";

import { useEffect, useState } from "react";
import { Download, FileAudio, FileText, Film, Image as ImageIcon, ShieldAlert, X } from "lucide-react";
import { apiFetch, apiFetchBlobUrl } from "@/lib/api";
import { EvidenceItem } from "./types";

export function EvidenceInspectorModal({
  evidenceId,
  onClose,
}: {
  evidenceId: string | null;
  onClose: () => void;
}) {
  const [item, setItem] = useState<EvidenceItem | null>(null);
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (!evidenceId) return;
    let active = true;
    setLoading(true);
    setErr(null);
    setMediaUrl(null);

    apiFetch<EvidenceItem>(`/evidence/${evidenceId}`)
      .then(async (ev) => {
        if (!active) return;
        setItem(ev);
        if (ev.evidence_type === "image" || ev.evidence_type === "audio" || ev.evidence_type === "video") {
          try {
            const url = await apiFetchBlobUrl(`/evidence/${ev.id}/file`);
            if (active) setMediaUrl(url);
          } catch {
            // fallback if demo audio has no file bytes on disk
          }
        }
      })
      .catch((e) => {
        if (active) setErr(e instanceof Error ? e.message : "Failed to load evidence");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [evidenceId]);

  if (!evidenceId) return null;

  async function handleDownload() {
    if (!item) return;
    const url = mediaUrl || (await apiFetchBlobUrl(`/evidence/${item.id}/file`));
    const a = document.createElement("a");
    a.href = url;
    a.download = item.filename;
    a.click();
  }

  return (
    <div className="fixed inset-0 z-50 bg-zinc-950/60 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white border border-zinc-200 rounded-xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-2xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-zinc-200 flex items-center justify-between bg-zinc-50">
          <div className="flex items-center gap-2.5 min-w-0">
            <span className="px-2 py-0.5 rounded bg-zinc-200 text-zinc-800 font-mono text-[11px] uppercase">
              {item?.evidence_type || "evidence"}
            </span>
            <h3 className="text-sm font-semibold text-zinc-900 truncate">
              {item?.filename || "Loading evidence..."}
            </h3>
          </div>
          <div className="flex items-center gap-2">
            {item && (
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-700"
              >
                <Download className="h-3.5 w-3.5" /> Original
              </button>
            )}
            <button onClick={onClose} className="p-1.5 rounded-md text-zinc-400 hover:text-zinc-700 hover:bg-zinc-200/60">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs text-zinc-500">Loading evidence details...</div>
          ) : err ? (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>
          ) : item ? (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-5">
              <div className="lg:col-span-3 space-y-3">
                {item.evidence_type === "image" && mediaUrl ? (
                  <div className="rounded-lg border border-zinc-200 bg-zinc-950 overflow-hidden flex items-center justify-center">
                    <img src={mediaUrl} alt={item.filename} className="max-h-[420px] w-auto object-contain" />
                  </div>
                ) : item.evidence_type === "audio" ? (
                  <div className="p-6 rounded-lg border border-zinc-200 bg-zinc-50 flex flex-col items-center gap-3">
                    <FileAudio className="h-10 w-10 text-amber-600" />
                    <div className="text-xs font-medium text-zinc-800">{item.filename}</div>
                    {mediaUrl ? (
                      <audio controls src={mediaUrl} className="w-full" />
                    ) : (
                      <p className="text-[11px] text-zinc-500">Synthetic demo transcript record (no binary audio stream).</p>
                    )}
                  </div>
                ) : item.evidence_type === "video" && mediaUrl ? (
                  <video controls src={mediaUrl} className="w-full rounded-lg border border-zinc-200 max-h-[380px]" />
                ) : (
                  <div className="p-8 rounded-lg border border-zinc-200 bg-zinc-50 flex flex-col items-center text-zinc-500">
                    {item.evidence_type === "image" ? (
                      <ImageIcon className="h-8 w-8 mb-2" />
                    ) : item.evidence_type === "video" ? (
                      <Film className="h-8 w-8 mb-2" />
                    ) : (
                      <FileText className="h-8 w-8 mb-2" />
                    )}
                    <span className="text-xs">Preview via Download Original</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-2 text-[11px] bg-zinc-50 border border-zinc-200 rounded-lg p-3">
                  <div>
                    <span className="text-zinc-500 block">Capture / Upload Time</span>
                    <span className="font-mono text-zinc-800">
                      {new Date(item.capture_time || item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="text-zinc-500 block">Zone</span>
                    <span className="font-medium text-zinc-800">{item.zone_name || "Unassigned"}</span>
                  </div>
                  <div className="col-span-2">
                    <span className="text-zinc-500 block">MIME / Integrity Metadata</span>
                    <span className="font-mono text-zinc-700 break-all">
                      {item.mime_type} • {JSON.stringify(item.metadata_json)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-3">
                <h4 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
                  Extracted Records ({item.extractions.length})
                </h4>
                {item.extractions.length === 0 ? (
                  <div className="p-4 rounded-lg border border-dashed border-zinc-300 text-xs text-zinc-500">
                    No extracted records yet. Select this item in the Evidence Center and click{" "}
                    <strong>Run Analysis</strong>.
                  </div>
                ) : (
                  item.extractions.map((ex) => (
                    <div key={ex.id} className="p-3.5 rounded-lg border border-zinc-200 bg-zinc-50 space-y-2 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-zinc-900 capitalize">
                          {ex.extraction_type.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-zinc-200 text-zinc-600">
                          {ex.status}
                        </span>
                      </div>
                      <pre className="text-[11px] font-mono bg-white border border-zinc-200 rounded p-2.5 overflow-x-auto max-h-72 text-zinc-800 whitespace-pre-wrap">
                        {JSON.stringify(ex.parsed_output, null, 2)}
                      </pre>
                    </div>
                  ))
                )}
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200/80 text-[11px] text-amber-900 flex items-start gap-2">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-amber-700" />
                  <span>Advisory observation only. Engineers must review and confirm findings before project sign-off.</span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
