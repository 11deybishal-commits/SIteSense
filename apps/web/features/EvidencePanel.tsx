"use client";

import { useEffect, useState } from "react";
import { Check, Eye, FileAudio, FileText, Film, Image as ImageIcon, Play, Trash2, UploadCloud } from "lucide-react";
import { apiFetch, apiFetchBlobUrl } from "@/lib/api";
import { EvidenceItem, ZoneItem } from "./types";

function EvidenceThumb({ evidence }: { evidence: EvidenceItem }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (evidence.evidence_type === "image") {
      apiFetchBlobUrl(`/evidence/${evidence.id}/thumbnail`)
        .then((u) => {
          if (active) {
            createdUrl = u;
            setUrl(u);
          } else {
            URL.revokeObjectURL(u);
          }
        })
        .catch(() => {});
    }
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [evidence.id, evidence.evidence_type]);

  if (evidence.evidence_type === "image" && url) {
    return (
      <img
        src={url}
        alt={evidence.filename}
        className="h-40 w-full object-cover rounded-xl border border-canvas-line bg-canvas-mist"
      />
    );
  }
  const Icon =
    evidence.evidence_type === "audio"
      ? FileAudio
      : evidence.evidence_type === "video"
      ? Film
      : evidence.evidence_type === "image"
      ? ImageIcon
      : FileText;
  return (
    <div className="h-40 w-full rounded-xl bg-canvas-soft arch-grid-bg border border-canvas-line flex flex-col items-center justify-center text-navy-muted">
      <div className="h-10 w-10 rounded-full bg-white border border-canvas-line flex items-center justify-center mb-2">
        <Icon className="h-5 w-5 text-cobalt" />
      </div>
      <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.16em] text-navy-muted">
        {evidence.evidence_type}
      </span>
    </div>
  );
}

export function EvidencePanel({
  projectId,
  zones,
  evidence,
  onRefresh,
  onRunStarted,
  onInspect,
}: {
  projectId: string;
  zones: ZoneItem[];
  evidence: EvidenceItem[];
  onRefresh: () => Promise<void>;
  onRunStarted: (runId: string) => void;
  onInspect: (evidenceId: string) => void;
}) {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [zoneId, setZoneId] = useState<string>("");
  const [captureDate, setCaptureDate] = useState<string>(new Date().toISOString().slice(0, 16));
  const [uploading, setUploading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  function pickFile(f: File | null) {
    setSelectedFile(f);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (f && f.type.startsWith("image/")) {
      setPreviewUrl(URL.createObjectURL(f));
    } else {
      setPreviewUrl(null);
    }
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedFile) return;
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", selectedFile);
      if (zoneId) fd.append("zone_id", zoneId);
      if (captureDate) fd.append("capture_time", new Date(captureDate).toISOString());
      await apiFetch(`/projects/${projectId}/evidence/upload`, {
        method: "POST",
        body: fd,
      });
      setMsg({ type: "ok", text: `Uploaded "${selectedFile.name}" securely. Select it below to run AI analysis.` });
      pickFile(null);
      await onRefresh();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Upload failed" });
    } finally {
      setUploading(false);
    }
  }

  async function handleRunAnalysis() {
    setRunning(true);
    setMsg(null);
    try {
      const res = await apiFetch<{ id: string }>(`/projects/${projectId}/analysis-runs`, {
        method: "POST",
        body: JSON.stringify({
          evidence_ids: selectedIds,
          task_type: "evidence_analysis",
          zone_id: zoneId || null,
        }),
      });
      onRunStarted(res.id);
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Failed to start analysis" });
    } finally {
      setRunning(false);
    }
  }

  async function handleDelete(evId: string) {
    try {
      await apiFetch(`/evidence/${evId}`, { method: "DELETE" });
      setSelectedIds((prev) => prev.filter((x) => x !== evId));
      await onRefresh();
    } catch (err) {
      setMsg({ type: "err", text: err instanceof Error ? err.message : "Delete failed" });
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  }

  const visibleEvidence = evidence.filter((e) => typeFilter === "all" || e.evidence_type === typeFilter);

  return (
    <div className="space-y-6">
      {/* Upload Card */}
      <div className="arch-card p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div>
            <div className="arch-spec-label mb-0.5">Field Ingestion</div>
            <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
              Evidence Upload Center
            </h2>
            <p className="text-xs text-navy-muted mt-0.5">
              Drag &amp; drop photos (JPG/PNG/WEBP), voice notes (WAV/MP3/M4A), videos (MP4), or documents (PDF/CSV/XLSX/DOCX).
            </p>
          </div>
          <span className="text-[10px] font-mono font-semibold uppercase tracking-[0.1em] px-3 py-1.5 rounded-full bg-canvas-soft border border-canvas-line text-navy-muted shrink-0">
            Max 30 MB · SHA-256 Deduplicated
          </span>
        </div>

        {msg && (
          <div
            className={`mb-4 p-3.5 rounded-xl text-xs border ${
              msg.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            }`}
          >
            {msg.text}
          </div>
        )}

        <form onSubmit={handleUpload} className="space-y-4">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files?.[0] || null;
              pickFile(f);
            }}
            className={`border-2 border-dashed rounded-2xl p-8 text-center transition ${
              dragOver
                ? "border-cobalt bg-cobalt-soft/60"
                : "border-[#CBD3E0] bg-canvas-soft/60 arch-grid-bg hover:border-cobalt/50"
            }`}
          >
            {selectedFile ? (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                {previewUrl && (
                  <img
                    src={previewUrl}
                    alt="preview"
                    className="h-20 w-28 object-cover rounded-xl border border-canvas-line"
                  />
                )}
                <div className="text-left">
                  <div className="text-sm font-semibold text-navy">{selectedFile.name}</div>
                  <div className="text-xs text-navy-muted font-mono">
                    {(selectedFile.size / 1024).toFixed(1)} KB · {selectedFile.type || "unknown type"}
                  </div>
                  <button
                    type="button"
                    onClick={() => pickFile(null)}
                    className="mt-1.5 text-xs text-rose-700 hover:underline font-semibold"
                  >
                    Remove file
                  </button>
                </div>
              </div>
            ) : (
              <label className="cursor-pointer flex flex-col items-center gap-2.5">
                <div className="h-12 w-12 rounded-full bg-white border border-canvas-line flex items-center justify-center text-cobalt shadow-card">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div className="text-xs text-navy-muted">
                  <span className="font-semibold text-cobalt hover:underline">Click to browse</span> or drag and drop a
                  site file here
                </div>
                <input
                  type="file"
                  className="hidden"
                  accept=".jpg,.jpeg,.png,.webp,.pdf,.csv,.xlsx,.docx,.mp3,.wav,.m4a,.mp4"
                  onChange={(e) => pickFile(e.target.files?.[0] || null)}
                />
              </label>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="arch-spec-label block mb-1.5">Site Zone</label>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="w-full px-3 py-2.5 arch-input text-xs"
              >
                <option value="">Unassigned / General Site</option>
                {zones.map((z) => (
                  <option key={z.id} value={z.id}>
                    {z.code} — {z.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="arch-spec-label block mb-1.5">Capture Timestamp</label>
              <input
                type="datetime-local"
                value={captureDate}
                onChange={(e) => setCaptureDate(e.target.value)}
                className="w-full px-3 py-2.5 arch-input text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={!selectedFile || uploading}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.1em]"
            >
              <UploadCloud className="h-4 w-4" />
              {uploading ? "Uploading..." : "Upload to Project"}
            </button>
          </div>
          <p className="text-[11px] text-navy-muted">
            Files are stored in the project archive and analyzed only when you initiate a site analysis run.
          </p>
        </form>
      </div>

      {/* Gallery Card */}
      <div className="arch-card p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6 pb-4 border-b border-canvas-line">
          <div>
            <div className="arch-spec-label mb-0.5">Archive Index</div>
            <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
              Evidence Gallery ({visibleEvidence.length})
            </h2>
            <p className="text-xs text-navy-muted mt-0.5">
              Select items to analyze, or inspect extracted observations and transcripts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-3 py-2 arch-input text-xs font-medium"
            >
              <option value="all">All Modalities</option>
              <option value="image">Photos</option>
              <option value="audio">Voice Notes</option>
              <option value="video">Video</option>
              <option value="document">Documents</option>
            </select>
            <button
              onClick={handleRunAnalysis}
              disabled={running}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full arch-btn-cobalt text-[11px] uppercase tracking-[0.1em]"
            >
              <Play className="h-3.5 w-3.5" />
              {running
                ? "Queueing Run..."
                : `Run Analysis (${selectedIds.length ? `${selectedIds.length} selected` : "Latest"})`}
            </button>
          </div>
        </div>

        {visibleEvidence.length === 0 ? (
          <div className="py-14 text-center border border-dashed border-canvas-line arch-grid-bg rounded-2xl text-xs text-navy-muted">
            No evidence matches this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {visibleEvidence.map((ev) => {
              const checked = selectedIds.includes(ev.id);
              const isDemo = Boolean((ev.metadata_json as Record<string, unknown>)?.synthetic_demo);
              return (
                <div
                  key={ev.id}
                  className={`group border rounded-2xl p-3 transition flex flex-col justify-between ${
                    checked
                      ? "border-cobalt bg-cobalt-soft/35 ring-1 ring-cobalt/30"
                      : "border-canvas-line bg-white hover:border-navy/30"
                  }`}
                >
                  <div>
                    <div className="relative">
                      <EvidenceThumb evidence={ev} />
                      <button
                        type="button"
                        onClick={() => toggleSelect(ev.id)}
                        title="Select for AI Analysis"
                        className={`absolute top-2.5 left-2.5 h-6 w-6 rounded-md border flex items-center justify-center transition ${
                          checked
                            ? "bg-cobalt border-cobalt text-white"
                            : "bg-white/95 border-[#CBD3E0] text-transparent hover:border-cobalt"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      {isDemo && (
                        <span className="absolute top-2.5 right-2.5 text-[9px] font-mono font-semibold uppercase tracking-[0.12em] px-2 py-0.5 rounded-full bg-obsidian/90 text-white">
                          Demo
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-start justify-between gap-2 px-1">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-navy truncate" title={ev.filename}>
                          {ev.filename}
                        </div>
                        <div className="text-[11px] font-mono text-navy-muted mt-0.5">
                          {ev.zone_name || "Unassigned"} · {new Date(ev.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-0.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspect(ev.id)}
                          title="Inspect evidence & extractions"
                          className="p-1.5 rounded-lg text-navy-muted hover:text-cobalt hover:bg-cobalt-soft transition"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ev.id)}
                          title="Delete evidence"
                          className="p-1.5 rounded-lg text-navy-muted/70 hover:text-rose-700 hover:bg-rose-50 transition"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {ev.extractions.length > 0 && (
                    <button
                      type="button"
                      onClick={() => onInspect(ev.id)}
                      className="mt-3 pt-2.5 px-1 border-t border-canvas-line text-left text-[11px] text-navy-muted hover:text-navy w-full transition"
                    >
                      <span className="font-mono font-semibold uppercase text-[10px] text-emerald-700 tracking-wider">
                        Extracted:
                      </span>{" "}
                      {String(
                        (ev.extractions[0].parsed_output as Record<string, unknown>)?.summary ||
                          (ev.extractions[0].parsed_output as Record<string, unknown>)?.overall_summary ||
                          ev.extractions[0].extraction_type
                      ).slice(0, 85)}
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
