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
    let createdUrl: string | null = null;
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
            if (active) {
              createdUrl = url;
              setMediaUrl(url);
            } else {
              URL.revokeObjectURL(url);
            }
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
      if (createdUrl) URL.revokeObjectURL(createdUrl);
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
    if (!mediaUrl) URL.revokeObjectURL(url);
  }

  return (
    <div className="fixed inset-0 z-50 bg-obsidian/70 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="bg-white border border-canvas-line rounded-2xl max-w-4xl w-full max-h-[90vh] flex flex-col shadow-floating overflow-hidden">
        {/* Matte Obsidian Inspector Header */}
        <div className="px-5 py-4 bg-obsidian text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="px-2.5 py-0.5 rounded-full bg-cobalt/25 border border-cobalt/40 text-cobalt-border font-mono text-[10px] font-semibold uppercase tracking-[0.12em] shrink-0">
              {item?.evidence_type || "evidence"}
            </span>
            <h3 className="font-display font-bold text-lg uppercase tracking-wide text-white truncate">
              {item?.filename || "Loading evidence..."}
            </h3>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {item && (
              <button
                onClick={handleDownload}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border border-white/20 hover:border-white/45 bg-white/5 hover:bg-white/10 text-[11px] font-semibold uppercase tracking-[0.08em] text-white transition"
              >
                <Download className="h-3.5 w-3.5" /> Original
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-6">
          {loading ? (
            <div className="h-64 flex items-center justify-center text-xs font-mono uppercase tracking-[0.12em] text-navy-muted">
              Loading evidence provenance...
            </div>
          ) : err ? (
            <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>
          ) : item ? (
            <div className="grid grid-cols-1 lg:grid-cols-5 gap-6">
              <div className="lg:col-span-3 space-y-4">
                {item.evidence_type === "image" && mediaUrl ? (
                  <div className="rounded-xl border border-obsidian-border bg-obsidian overflow-hidden flex items-center justify-center">
                    <img src={mediaUrl} alt={item.filename} className="max-h-[420px] w-auto object-contain" />
                  </div>
                ) : item.evidence_type === "audio" ? (
                  <div className="p-7 rounded-xl border border-canvas-line bg-canvas-soft flex flex-col items-center gap-3">
                    <div className="h-12 w-12 rounded-full bg-cobalt-soft border border-cobalt-border flex items-center justify-center">
                      <FileAudio className="h-6 w-6 text-cobalt" />
                    </div>
                    <div className="text-xs font-semibold text-navy">{item.filename}</div>
                    {mediaUrl ? (
                      <audio controls src={mediaUrl} className="w-full" />
                    ) : (
                      <p className="text-[11px] text-navy-muted text-center">
                        Synthetic demo transcript record (no binary audio stream).
                      </p>
                    )}
                  </div>
                ) : item.evidence_type === "video" && mediaUrl ? (
                  <video controls src={mediaUrl} className="w-full rounded-xl border border-obsidian-border max-h-[380px] bg-obsidian" />
                ) : (
                  <div className="p-10 rounded-xl border border-dashed border-canvas-line bg-canvas-soft arch-grid-bg flex flex-col items-center text-navy-muted">
                    {item.evidence_type === "image" ? (
                      <ImageIcon className="h-8 w-8 mb-2 text-navy/40" />
                    ) : item.evidence_type === "video" ? (
                      <Film className="h-8 w-8 mb-2 text-navy/40" />
                    ) : (
                      <FileText className="h-8 w-8 mb-2 text-navy/40" />
                    )}
                    <span className="text-xs font-medium">Preview via Download Original</span>
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3 bg-canvas-soft border border-canvas-line rounded-xl p-4">
                  <div>
                    <span className="arch-spec-label block mb-1">Capture / Upload Time</span>
                    <span className="font-mono text-xs text-navy">
                      {new Date(item.capture_time || item.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div>
                    <span className="arch-spec-label block mb-1">Zone</span>
                    <span className="text-xs font-semibold text-navy">{item.zone_name || "Unassigned"}</span>
                  </div>
                  <div className="col-span-2 pt-2 border-t border-canvas-line">
                    <span className="arch-spec-label block mb-1">MIME / Integrity Metadata</span>
                    <span className="font-mono text-[11px] text-navy-muted break-all">
                      {item.mime_type} · {JSON.stringify(item.metadata_json)}
                    </span>
                  </div>
                </div>
              </div>

              <div className="lg:col-span-2 space-y-3">
                <div className="arch-spec-label">
                  Extracted Records ({item.extractions.length})
                </div>
                {item.extractions.length === 0 ? (
                  <div className="p-5 rounded-xl border border-dashed border-[#CFD6E2] bg-canvas-soft/60 text-xs text-navy-muted leading-relaxed">
                    No extracted records yet. Select this item in the Evidence Center and click{" "}
                    <strong className="text-navy">Run Analysis</strong>.
                  </div>
                ) : (
                  item.extractions.map((ex) => (
                    <div key={ex.id} className="p-4 rounded-xl border border-canvas-line bg-canvas-soft/70 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-navy capitalize">
                          {ex.extraction_type.replace(/_/g, " ")}
                        </span>
                        <span className="font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded bg-white border border-canvas-line text-cobalt">
                          {ex.status}
                        </span>
                      </div>
                      <pre className="text-[11px] font-mono bg-white border border-canvas-line rounded-lg p-3 overflow-x-auto max-h-72 text-navy whitespace-pre-wrap">
                        {JSON.stringify(ex.parsed_output, null, 2)}
                      </pre>
                    </div>
                  ))
                )}
                <div className="p-3 rounded-xl bg-cobalt-soft border border-cobalt-border text-[11px] text-navy flex items-start gap-2.5">
                  <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-cobalt" />
                  <span className="leading-relaxed">
                    Advisory observation only. Engineers must review and confirm findings before project sign-off.
                  </span>
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
