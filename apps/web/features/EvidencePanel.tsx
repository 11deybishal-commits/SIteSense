"use client";

import { useEffect, useState } from "react";
import { Check, Eye, FileAudio, FileText, Film, Image as ImageIcon, Play, Trash2, UploadCloud } from "lucide-react";
import { apiFetch, apiFetchBlobUrl } from "@/lib/api";
import { EvidenceItem, ZoneItem } from "./types";

function EvidenceThumb({ evidence }: { evidence: EvidenceItem }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (evidence.evidence_type === "image") {
      apiFetchBlobUrl(`/evidence/${evidence.id}/thumbnail`)
        .then((u) => {
          if (active) setUrl(u);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [evidence.id, evidence.evidence_type]);

  if (evidence.evidence_type === "image" && url) {
    return (
      <img
        src={url}
        alt={evidence.filename}
        className="h-40 w-full object-cover rounded-lg border border-zinc-200 bg-zinc-100"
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
    <div className="h-40 w-full rounded-lg bg-zinc-100 border border-zinc-200 flex flex-col items-center justify-center text-zinc-500">
      <Icon className="h-8 w-8 mb-1.5 text-zinc-400" />
      <span className="text-[11px] font-mono uppercase tracking-wider text-zinc-500">{evidence.evidence_type}</span>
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
      <div className="bg-white border border-zinc-200 rounded-xl p-6 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Evidence Upload Center</h2>
            <p className="text-xs text-zinc-500">
              Drag & drop photos (JPG/PNG/WEBP), voice notes (WAV/MP3/M4A), videos (MP4), or documents (PDF/CSV/XLSX/DOCX).
            </p>
          </div>
          <span className="text-[11px] font-mono px-2 py-1 rounded bg-zinc-100 text-zinc-600">
            Max 30 MB • SHA-256 deduplicated
          </span>
        </div>

        {msg && (
          <div
            className={`mb-4 p-3 rounded-lg text-xs border ${
              msg.type === "ok"
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-red-50 border-red-200 text-red-700"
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
            className={`border-2 border-dashed rounded-xl p-6 text-center transition ${
              dragOver ? "border-amber-500 bg-amber-50/40" : "border-zinc-300 bg-zinc-50/60 hover:border-zinc-400"
            }`}
          >
            {selectedFile ? (
              <div className="flex flex-col sm:flex-row items-center justify-center gap-4">
                {previewUrl && (
                  <img src={previewUrl} alt="preview" className="h-20 w-28 object-cover rounded-lg border border-zinc-200" />
                )}
                <div className="text-left">
                  <div className="text-sm font-semibold text-zinc-900">{selectedFile.name}</div>
                  <div className="text-xs text-zinc-500 font-mono">
                    {(selectedFile.size / 1024).toFixed(1)} KB • {selectedFile.type || "unknown type"}
                  </div>
                  <button
                    type="button"
                    onClick={() => pickFile(null)}
                    className="mt-1.5 text-xs text-red-600 hover:underline font-medium"
                  >
                    Remove file
                  </button>
                </div>
              </div>
            ) : (
              <label className="cursor-pointer flex flex-col items-center gap-2">
                <div className="h-10 w-10 rounded-lg bg-white border border-zinc-200 flex items-center justify-center text-zinc-600 shadow-xs">
                  <UploadCloud className="h-5 w-5" />
                </div>
                <div className="text-xs text-zinc-700">
                  <span className="font-semibold text-amber-700">Click to browse</span> or drag and drop a site file here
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
              <label className="block text-xs font-medium text-zinc-700 mb-1">Site Zone</label>
              <select
                value={zoneId}
                onChange={(e) => setZoneId(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
              <label className="block text-xs font-medium text-zinc-700 mb-1">Capture Timestamp</label>
              <input
                type="datetime-local"
                value={captureDate}
                onChange={(e) => setCaptureDate(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs bg-white font-mono"
              />
            </div>
          <button
            type="submit"
            disabled={!selectedFile || uploading}
            className="inline-flex items-center justify-center gap-2 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg disabled:opacity-40 transition"
          >
            <UploadCloud className="h-4 w-4" />
            {uploading ? "Uploading..." : "Upload to Project"}
          </button>
        </div>
        <p className="text-[11px] text-zinc-500">
          Files are stored in the project archive and analyzed only when you initiate a site analysis run.
        </p>
      </form>
    </div>

      <div className="bg-white border border-zinc-200 rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 mb-5">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Evidence Gallery ({visibleEvidence.length})</h2>
            <p className="text-xs text-zinc-500">
              Select items to analyze, or click any card to inspect extracted observations and transcripts.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
              className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold rounded-lg disabled:opacity-50 transition"
            >
              <Play className="h-3.5 w-3.5" />
              {running ? "Queueing Run..." : `Run Analysis (${selectedIds.length ? `${selectedIds.length} selected` : "Latest"})`}
            </button>
          </div>
        </div>

        {visibleEvidence.length === 0 ? (
          <div className="py-12 text-center border border-dashed border-zinc-200 rounded-xl text-sm text-zinc-500">
            No evidence matches this filter yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {visibleEvidence.map((ev) => {
              const checked = selectedIds.includes(ev.id);
              const isDemo = Boolean((ev.metadata_json as Record<string, unknown>)?.synthetic_demo);
              return (
                <div
                  key={ev.id}
                  className={`group border rounded-xl p-3 transition flex flex-col justify-between ${
                    checked ? "border-amber-500 bg-amber-50/30 ring-1 ring-amber-500/30" : "border-zinc-200 bg-white hover:border-zinc-300"
                  }`}
                >
                  <div>
                    <div className="relative">
                      <EvidenceThumb evidence={ev} />
                      <button
                        type="button"
                        onClick={() => toggleSelect(ev.id)}
                        title="Select for AI Analysis"
                        className={`absolute top-2 left-2 h-6 w-6 rounded-md border flex items-center justify-center transition ${
                          checked
                            ? "bg-amber-600 border-amber-600 text-white"
                            : "bg-white/90 border-zinc-300 text-transparent hover:border-zinc-500"
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </button>
                      {isDemo && (
                        <span className="absolute top-2 right-2 text-[10px] font-medium px-1.5 py-0.5 rounded bg-zinc-900/75 text-white">
                          Demo
                        </span>
                      )}
                    </div>

                    <div className="mt-3 flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-semibold text-zinc-900 truncate" title={ev.filename}>
                          {ev.filename}
                        </div>
                        <div className="text-[11px] text-zinc-500 mt-0.5">
                          {ev.zone_name || "Unassigned"} • {new Date(ev.created_at).toLocaleDateString()}
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onInspect(ev.id)}
                          title="Inspect evidence & extractions"
                          className="p-1.5 rounded-md text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(ev.id)}
                          title="Delete evidence"
                          className="p-1.5 rounded-md text-zinc-400 hover:text-red-600 hover:bg-red-50"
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
                      className="mt-2.5 pt-2.5 border-t border-zinc-100 text-left text-[11px] text-zinc-600 hover:text-zinc-900 w-full"
                    >
                      <span className="font-semibold text-emerald-700">AI Extracted:</span>{" "}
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
