"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  Cpu,
  Download,
  FileSpreadsheet,
  FileText,
  Image as ImageIcon,
  Plus,
  Search,
  Upload,
} from "lucide-react";
import { apiFetch, apiFetchBlobUrl } from "@/lib/api";
import {
  AgentRunItem,
  AgentStepItem,
  DocumentItem,
  EvidenceItem,
  MaterialSummaryItem,
  MilestoneItem,
  ObservationItem,
  ReportItem,
  UsageSummary,
  ZoneItem,
} from "./types";

function PhotoCompareCard({ evidence }: { evidence: EvidenceItem | undefined }) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    setUrl(null);
    if (evidence) {
      apiFetchBlobUrl(`/evidence/${evidence.id}/file`)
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
  }, [evidence]);

  if (!evidence) {
    return (
      <div className="h-56 rounded-xl border border-dashed border-[#CBD3E0] bg-canvas-soft arch-grid-bg flex items-center justify-center text-xs text-navy-muted">
        Select a site photograph
      </div>
    );
  }
  return (
    <div className="border border-obsidian-border rounded-xl overflow-hidden bg-obsidian">
      {url ? (
        <img src={url} alt={evidence.filename} className="h-56 w-full object-contain" />
      ) : (
        <div className="h-56 flex items-center justify-center text-xs font-mono text-zinc-400">
          Loading image...
        </div>
      )}
      <div className="bg-obsidian-card px-3.5 py-2.5 border-t border-obsidian-border text-[11px] flex justify-between gap-2">
        <span className="font-medium text-white truncate">{evidence.filename}</span>
        <span className="font-mono text-zinc-400 shrink-0">
          {new Date(evidence.capture_time || evidence.created_at).toLocaleDateString()}
        </span>
      </div>
    </div>
  );
}

export function ProgressPanel({
  projectId,
  milestones,
  zones,
  evidence,
  onRefresh,
}: {
  projectId: string;
  milestones: MilestoneItem[];
  zones: ZoneItem[];
  evidence: EvidenceItem[];
  onRefresh: () => Promise<void>;
}) {
  const [csvFile, setCsvFile] = useState<File | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);

  const imageEvidence = evidence.filter((e) => e.evidence_type === "image");
  const [compareZone, setCompareZone] = useState<string>("all");
  const zoneImages = imageEvidence.filter((e) => compareZone === "all" || e.zone_id === compareZone);
  const [beforeId, setBeforeId] = useState<string>(zoneImages[1]?.id || zoneImages[0]?.id || "");
  const [afterId, setAfterId] = useState<string>(zoneImages[0]?.id || "");

  async function handleImport(e: React.FormEvent) {
    e.preventDefault();
    if (!csvFile) return;
    setImporting(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", csvFile);
      const res = await apiFetch<{ imported_count: number; updated_count: number }>(
        `/projects/${projectId}/schedule/import`,
        { method: "POST", body: fd }
      );
      setMsg(`Imported ${res.imported_count}, updated ${res.updated_count} milestone(s).`);
      setCsvFile(null);
      await onRefresh();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Schedule import failed");
    } finally {
      setImporting(false);
    }
  }

  async function handleStatusChange(milestoneId: string, newStatus: string) {
    setUpdatingId(milestoneId);
    try {
      await apiFetch(`/projects/${projectId}/milestones/${milestoneId}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: newStatus,
          ...(newStatus === "completed_confirmed" ? { actual_finish: new Date().toISOString().slice(0, 10) } : {}),
        }),
      });
      await onRefresh();
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="arch-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="arch-spec-label mb-0.5">Deterministic Schedule</div>
          <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
            Planned vs Observed Schedule
          </h2>
          <p className="text-xs text-navy-muted mt-0.5">
            Track planned finish dates, predecessor dependencies, and variance days. Only authorized reviewers may mark{" "}
            <span className="font-mono text-navy">completed_confirmed</span>.
          </p>
        </div>
        <form onSubmit={handleImport} className="flex flex-wrap items-center gap-2">
          <input
            type="file"
            accept=".csv"
            onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
            className="text-xs text-navy-muted file:mr-2.5 file:py-1.5 file:px-3 file:rounded-full file:border file:border-canvas-line file:bg-canvas-soft file:text-[11px] file:font-semibold file:text-navy hover:file:bg-canvas-mist max-w-[230px]"
          />
          <button
            type="submit"
            disabled={!csvFile || importing}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.08em]"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {importing ? "Importing..." : "Import CSV"}
          </button>
        </form>
      </div>

      {msg && (
        <div className="p-3.5 rounded-xl bg-cobalt-soft border border-cobalt-border text-xs text-navy font-medium">
          {msg}
        </div>
      )}

      <div className="arch-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-canvas-soft border-b border-canvas-line">
            <tr>
              <th className="px-4 py-3.5 arch-spec-label">Code</th>
              <th className="px-4 py-3.5 arch-spec-label">Milestone</th>
              <th className="px-4 py-3.5 arch-spec-label">Zone</th>
              <th className="px-4 py-3.5 arch-spec-label">Planned Finish</th>
              <th className="px-4 py-3.5 arch-spec-label">Predecessors</th>
              <th className="px-4 py-3.5 arch-spec-label">Human Status</th>
              <th className="px-4 py-3.5 arch-spec-label">Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-canvas-line">
            {milestones.map((m) => (
              <tr key={m.id} className="hover:bg-canvas-soft/60 transition">
                <td className="px-4 py-3.5 font-mono font-semibold text-cobalt">{m.task_code}</td>
                <td className="px-4 py-3.5 text-navy font-semibold">{m.name}</td>
                <td className="px-4 py-3.5 text-navy-muted">{m.zone_name || "-"}</td>
                <td className="px-4 py-3.5 font-mono text-navy-muted">{m.planned_finish || "-"}</td>
                <td className="px-4 py-3.5 font-mono text-navy-muted">{m.predecessor_codes.join(", ") || "-"}</td>
                <td className="px-4 py-3.5">
                  <select
                    disabled={updatingId === m.id}
                    value={m.status}
                    onChange={(e) => handleStatusChange(m.id, e.target.value)}
                    className={`px-2.5 py-1 rounded-full border text-[11px] font-mono font-medium focus:outline-none focus:ring-2 focus:ring-cobalt/20 ${
                      m.status === "completed_confirmed"
                        ? "border-emerald-300 text-emerald-800 bg-emerald-50"
                        : m.status === "delayed"
                        ? "border-rose-300 text-rose-800 bg-rose-50"
                        : m.status === "at_risk"
                        ? "border-amber-300 text-amber-800 bg-amber-50"
                        : "border-[#CBD3E0] text-navy bg-white"
                    }`}
                  >
                    <option value="not_started">not_started</option>
                    <option value="in_progress">in_progress</option>
                    <option value="at_risk">at_risk</option>
                    <option value="delayed">delayed</option>
                    <option value="completed_pending_confirmation">completed_pending_confirmation</option>
                    <option value="completed_confirmed">completed_confirmed</option>
                  </select>
                </td>
                <td className="px-4 py-3.5 font-mono">
                  {m.finish_variance_days !== null ? (
                    <span className={m.finish_variance_days > 0 ? "text-rose-700 font-bold" : "text-emerald-700 font-semibold"}>
                      {m.finish_variance_days > 0 ? `+${m.finish_variance_days}d` : `${m.finish_variance_days}d`}
                      {m.variance_is_estimate ? "*" : ""}
                    </span>
                  ) : (
                    <span className="text-navy-muted">-</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Visual Progress Comparison (Side-by-Side) */}
      <div className="arch-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="arch-spec-label mb-0.5">Zone Verification</div>
            <h3 className="font-display font-bold text-xl uppercase tracking-wide text-navy flex items-center gap-2">
              <ImageIcon className="h-4 w-4 text-cobalt" /> Visual Progress Comparison (Before / Latest)
            </h3>
            <p className="text-xs text-navy-muted mt-0.5">
              Compare matching zone photographs side by side. Uncalibrated photos are never converted into exact completion percentages.
            </p>
          </div>
          <select
            value={compareZone}
            onChange={(e) => setCompareZone(e.target.value)}
            className="px-3 py-2 arch-input text-xs font-medium"
          >
            <option value="all">All Zones ({imageEvidence.length} photos)</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} — {z.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div className="space-y-2.5">
            <select
              value={beforeId}
              onChange={(e) => setBeforeId(e.target.value)}
              className="w-full px-3 py-2 arch-input text-xs"
            >
              <option value="">Baseline / Earlier Photo...</option>
              {zoneImages.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.filename} ({img.zone_name || "General"})
                </option>
              ))}
            </select>
            <PhotoCompareCard evidence={zoneImages.find((e) => e.id === beforeId)} />
          </div>
          <div className="space-y-2.5">
            <select
              value={afterId}
              onChange={(e) => setAfterId(e.target.value)}
              className="w-full px-3 py-2 arch-input text-xs"
            >
              <option value="">Latest Photo...</option>
              {zoneImages.map((img) => (
                <option key={img.id} value={img.id}>
                  {img.filename} ({img.zone_name || "General"})
                </option>
              ))}
            </select>
            <PhotoCompareCard evidence={zoneImages.find((e) => e.id === afterId)} />
          </div>
        </div>
      </div>
    </div>
  );
}

export function MaterialsPanel({
  projectId,
  materials,
  onRefresh,
}: {
  projectId: string;
  materials: MaterialSummaryItem[];
  onRefresh: () => Promise<void>;
}) {
  const [itemId, setItemId] = useState(materials[0]?.id || "");
  const [txType, setTxType] = useState<"received" | "issued">("received");
  const [qty, setQty] = useState("50");
  const [ref, setRef] = useState("");
  const [saving, setSaving] = useState(false);

  const [newCode, setNewCode] = useState("");
  const [newName, setNewName] = useState("");
  const [newUnit, setNewUnit] = useState("bags");
  const [newPlanned, setNewPlanned] = useState("100");

  async function recordTx(e: React.FormEvent) {
    e.preventDefault();
    const targetId = itemId || materials[0]?.id;
    if (!targetId) return;
    setSaving(true);
    try {
      await apiFetch(`/projects/${projectId}/material-transactions`, {
        method: "POST",
        body: JSON.stringify({
          material_item_id: targetId,
          transaction_type: txType,
          quantity: Number(qty),
          transaction_date: new Date().toISOString().slice(0, 10),
          reference: ref || null,
        }),
      });
      setRef("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  async function addMaterial(e: React.FormEvent) {
    e.preventDefault();
    if (!newCode.trim() || !newName.trim()) return;
    await apiFetch(`/projects/${projectId}/materials`, {
      method: "POST",
      body: JSON.stringify({
        item_code: newCode.trim(),
        name: newName.trim(),
        unit: newUnit.trim(),
        planned_quantity: Number(newPlanned),
      }),
    });
    setNewCode("");
    setNewName("");
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="arch-card p-5">
          <div className="arch-spec-label mb-0.5">Ledger Entry</div>
          <h2 className="font-display font-bold text-xl uppercase tracking-wide text-navy mb-1">
            Record Stock Movement
          </h2>
          <p className="text-[11px] font-mono text-cobalt bg-cobalt-soft border border-cobalt-border px-2.5 py-1 rounded inline-block mb-4">
            available = opening + received − issued
          </p>
          <form onSubmit={recordTx} className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end">
            <div className="sm:col-span-2">
              <label className="arch-spec-label block mb-1">Material</label>
              <select
                value={itemId || materials[0]?.id || ""}
                onChange={(e) => setItemId(e.target.value)}
                className="w-full px-2.5 py-2 arch-input text-xs"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.item_code} — {m.name} ({m.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="arch-spec-label block mb-1">Type</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as "received" | "issued")}
                className="w-full px-2.5 py-2 arch-input text-xs"
              >
                <option value="received">Received</option>
                <option value="issued">Issued</option>
              </select>
            </div>
            <div className="flex gap-1.5">
              <input
                type="number"
                step="0.1"
                min="0.1"
                required
                value={qty}
                onChange={(e) => setQty(e.target.value)}
                className="w-20 px-2.5 py-2 arch-input text-xs font-mono"
              />
              <button
                type="submit"
                disabled={saving || materials.length === 0}
                className="px-3.5 py-2 rounded-lg arch-btn-obsidian text-[11px] uppercase tracking-wider"
              >
                Save
              </button>
            </div>
          </form>
        </div>

        <div className="arch-card p-5">
          <div className="arch-spec-label mb-0.5">Bill of Quantities</div>
          <h2 className="font-display font-bold text-xl uppercase tracking-wide text-navy mb-1">
            Add BOQ Material Item
          </h2>
          <p className="text-xs text-navy-muted mb-4">Register a new material line item for deterministic stock tracking.</p>
          <form onSubmit={addMaterial} className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 items-end">
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="MAT-06"
              className="px-2.5 py-2 arch-input text-xs font-mono uppercase"
            />
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Waterproofing Membrane"
              className="sm:col-span-2 px-2.5 py-2 arch-input text-xs"
            />
            <input
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="sqm"
              className="px-2.5 py-2 arch-input text-xs"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min="1"
                value={newPlanned}
                onChange={(e) => setNewPlanned(e.target.value)}
                className="w-16 px-2 py-2 arch-input text-xs font-mono"
              />
              <button
                type="submit"
                className="px-3 py-2 rounded-lg arch-btn-cobalt flex items-center justify-center"
                title="Add Material"
              >
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="arch-card overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-canvas-soft border-b border-canvas-line">
            <tr>
              <th className="px-4 py-3.5 arch-spec-label">Code</th>
              <th className="px-4 py-3.5 arch-spec-label">Material</th>
              <th className="px-4 py-3.5 arch-spec-label">Planned</th>
              <th className="px-4 py-3.5 arch-spec-label">Available</th>
              <th className="px-4 py-3.5 arch-spec-label">Coverage</th>
              <th className="px-4 py-3.5 arch-spec-label">Shortage</th>
              <th className="px-4 py-3.5 arch-spec-label">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-canvas-line">
            {materials.map((m) => {
              const pct =
                m.planned_quantity > 0 ? Math.min(100, Math.round((m.available_stock / m.planned_quantity) * 100)) : 100;
              return (
                <tr key={m.id} className="hover:bg-canvas-soft/60 transition">
                  <td className="px-4 py-3.5 font-mono font-semibold text-cobalt">{m.item_code}</td>
                  <td className="px-4 py-3.5 font-semibold text-navy">{m.name}</td>
                  <td className="px-4 py-3.5 font-mono text-navy-muted">
                    {m.planned_quantity} {m.unit}
                  </td>
                  <td className="px-4 py-3.5 font-mono font-bold text-navy">
                    {m.available_stock} {m.unit}
                  </td>
                  <td className="px-4 py-3.5 w-36">
                    <div className="h-1.5 bg-canvas-mist rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.status === "shortage"
                            ? "bg-rose-600"
                            : m.status === "low_stock"
                            ? "bg-amber-500"
                            : "bg-emerald-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3.5 font-mono font-bold text-rose-700">
                    {m.shortage_quantity > 0 ? `${m.shortage_quantity} ${m.unit}` : "-"}
                  </td>
                  <td className="px-4 py-3.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wider ${
                        m.status === "shortage"
                          ? "bg-rose-50 text-rose-800 border border-rose-200"
                          : m.status === "low_stock"
                          ? "bg-amber-50 text-amber-800 border border-amber-200"
                          : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                      }`}
                    >
                      {m.status}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export function KnowledgePanel({
  projectId,
  documents,
  zones,
  onRefresh,
}: {
  projectId: string;
  documents: DocumentItem[];
  zones: ZoneItem[];
  onRefresh: () => Promise<void>;
}) {
  const [query, setQuery] = useState("");
  const [passages, setPassages] = useState<
    Array<{
      chunk_id: string;
      document_name: string;
      revision: string;
      content: string;
      score: number;
      metadata: Record<string, unknown>;
    }>
  >([]);
  const [searched, setSearched] = useState(false);
  const [searching, setSearching] = useState(false);
  const [docFile, setDocFile] = useState<File | null>(null);
  const [revision, setRevision] = useState("Rev 2");
  const [zoneId, setZoneId] = useState("");
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!query.trim()) return;
    setSearching(true);
    setSearched(true);
    try {
      const res = await apiFetch<typeof passages>(`/projects/${projectId}/knowledge/search`, {
        method: "POST",
        body: JSON.stringify({ query, top_k: 6 }),
      });
      setPassages(res);
    } finally {
      setSearching(false);
    }
  }

  async function handleUploadDoc(e: React.FormEvent) {
    e.preventDefault();
    if (!docFile) return;
    setUploading(true);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.append("file", docFile);
      fd.append("revision", revision);
      if (zoneId) fd.append("zone_id", zoneId);
      const doc = await apiFetch<DocumentItem>(`/projects/${projectId}/documents/upload`, {
        method: "POST",
        body: fd,
      });
      await apiFetch(`/documents/${doc.id}/index`, { method: "POST" });
      setDocFile(null);
      setMsg(
        `Uploaded and embedded "${doc.filename}" (${doc.revision}). Click Approve Revision to mark it active.`
      );
      await onRefresh();
    } finally {
      setUploading(false);
    }
  }

  async function handleApprove(docId: string) {
    await apiFetch(`/documents/${docId}/confirm`, {
      method: "POST",
      body: JSON.stringify({ approval_status: "approved" }),
    });
    await onRefresh();
  }

  return (
    <div className="space-y-6">
      {/* ARCHII-Inspired Prominent Search Bar */}
      <div className="arch-card p-6">
        <div className="arch-spec-label mb-0.5">Hybrid Retrieval · gemini-embedding-001</div>
        <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy mb-1">
          Project Knowledge Base
        </h2>
        <p className="text-xs text-navy-muted mb-5">
          Search approved project specifications, drawings, and BOQ schedules with exact page and row citations.
        </p>

        <form
          onSubmit={handleSearch}
          className="bg-white border border-canvas-line rounded-xl shadow-card flex flex-col sm:flex-row overflow-hidden"
        >
          <div className="flex-1 flex items-center gap-3 px-4 py-3">
            <Search className="h-4 w-4 text-cobalt shrink-0" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search specifications (e.g. mortar mix ratio, rebar safety caps, AAC blockwork)..."
              className="w-full text-sm text-navy placeholder:text-[#7D8AA0] bg-transparent focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={searching}
            className="arch-btn-cobalt px-7 py-3 text-xs uppercase tracking-[0.12em] shrink-0"
          >
            {searching ? "Searching..." : "Search"}
          </button>
        </form>

        {searched && passages.length === 0 && !searching && (
          <div className="mt-4 p-4 rounded-xl bg-canvas-soft border border-canvas-line text-xs text-navy-muted">
            Not found in the uploaded project documents. Upload and index a PDF/CSV/XLSX specification below first.
          </div>
        )}

        {passages.length > 0 && (
          <div className="mt-5 space-y-3">
            {passages.map((p) => (
              <div key={p.chunk_id} className="p-4 rounded-xl bg-canvas-soft/80 border border-canvas-line text-xs">
                <div className="flex flex-wrap justify-between gap-2 font-semibold text-navy mb-1.5">
                  <span>
                    {p.document_name} <span className="font-mono text-navy-muted">({p.revision})</span>
                    {p.metadata?.page_number ? ` · Page ${String(p.metadata.page_number)}` : ""}
                    {p.metadata?.sheet_name ? ` · ${String(p.metadata.sheet_name)}` : ""}
                    {p.metadata?.row_number ? ` · Row ${String(p.metadata.row_number)}` : ""}
                  </span>
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-cobalt-soft border border-cobalt-border text-cobalt">
                    score {p.score}
                  </span>
                </div>
                <p className="text-navy-muted leading-relaxed">{p.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="arch-card p-6 space-y-5">
        <div>
          <div className="arch-spec-label mb-0.5">Document Control</div>
          <h3 className="font-display font-bold text-xl uppercase tracking-wide text-navy">
            Reference Documents &amp; Revision Governance
          </h3>
        </div>
        {msg && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>
        )}
        <form onSubmit={handleUploadDoc} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
          <input
            type="file"
            accept=".pdf,.csv,.xlsx,.docx"
            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
            className="text-xs text-navy-muted file:mr-2.5 file:py-1.5 file:px-3 file:rounded-full file:border file:border-canvas-line file:bg-canvas-soft file:text-[11px] file:font-semibold file:text-navy sm:col-span-2"
          />
          <select
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="px-3 py-2 arch-input text-xs"
          >
            <option value="">All Zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code}
              </option>
            ))}
          </select>
          <input
            value={revision}
            onChange={(e) => setRevision(e.target.value)}
            placeholder="Rev 2"
            className="px-3 py-2 arch-input text-xs font-mono"
          />
          <button
            type="submit"
            disabled={!docFile || uploading}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.08em]"
          >
            <Upload className="h-3.5 w-3.5" /> {uploading ? "Indexing..." : "Upload & Index"}
          </button>
        </form>

        <div className="divide-y divide-canvas-line text-xs border-t border-canvas-line">
          {documents.map((d) => (
            <div key={d.id} className="py-3.5 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-semibold text-navy">
                  {d.filename} <span className="font-mono text-navy-muted">({d.revision})</span>
                </div>
                <div className="text-navy-muted font-mono text-[11px] mt-0.5">
                  {d.document_type} · {d.chunks_count} embedded chunks ·{" "}
                  <span
                    className={
                      d.approval_status === "superseded" ? "text-amber-700 font-semibold" : "text-emerald-700 font-semibold"
                    }
                  >
                    {d.approval_status}
                  </span>
                </div>
              </div>
              {d.approval_status === "pending_confirmation" && (
                <button
                  onClick={() => handleApprove(d.id)}
                  className="px-4 py-1.5 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold uppercase tracking-[0.08em] transition"
                >
                  Approve Revision
                </button>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function ReportsPanel({
  projectId,
  reports,
  onRefresh,
}: {
  projectId: string;
  reports: ReportItem[];
  onRefresh: () => Promise<void>;
}) {
  const [title, setTitle] = useState("Weekly Site Progress & Risk Report");
  const [start, setStart] = useState(new Date(Date.now() - 7 * 86400000).toISOString().slice(0, 10));
  const [end, setEnd] = useState(new Date().toISOString().slice(0, 10));
  const [generating, setGenerating] = useState(false);

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    setGenerating(true);
    try {
      await apiFetch(`/projects/${projectId}/reports`, {
        method: "POST",
        body: JSON.stringify({ title, period_start: start, period_end: end }),
      });
      await onRefresh();
    } finally {
      setGenerating(false);
    }
  }

  async function handleDownload(reportId: string, filename: string) {
    const url = await apiFetchBlobUrl(`/reports/${reportId}/download`);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filename.replace(/\s+/g, "_")}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <div className="arch-card p-6">
        <div className="arch-spec-label mb-0.5">Executive Deliverables · ReportLab</div>
        <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy mb-1">
          Evidence-Linked PDF Reports
        </h2>
        <p className="text-xs text-navy-muted mb-5">
          Compile confirmed site findings, schedule variance, BOQ stock, and site diary entries into a formal PDF deliverable.
        </p>
        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-5">
            <label className="arch-spec-label block mb-1.5">Report Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3.5 py-2.5 arch-input text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="arch-spec-label block mb-1.5">Period Start</label>
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full px-3 py-2.5 arch-input text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="arch-spec-label block mb-1.5">Period End</label>
            <input
              type="date"
              value={end}
              onChange={(e) => setEnd(e.target.value)}
              className="w-full px-3 py-2.5 arch-input text-xs font-mono"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={generating}
              className="w-full px-5 py-2.5 rounded-full arch-btn-cobalt text-[11px] uppercase tracking-[0.1em]"
            >
              {generating ? "Generating..." : "Generate PDF"}
            </button>
          </div>
        </form>
      </div>

      <div className="arch-card divide-y divide-canvas-line overflow-hidden">
        {reports.length === 0 ? (
          <div className="p-10 text-center text-xs text-navy-muted arch-grid-bg">No reports generated yet.</div>
        ) : (
          reports.map((r, i) => (
            <div key={r.id} className="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-canvas-soft/60 transition">
              <div className="flex items-center gap-4">
                <span className="font-editorial text-2xl text-navy-muted w-7">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <div className="h-10 w-10 rounded-xl bg-cobalt-soft border border-cobalt-border flex items-center justify-center shrink-0">
                  <FileText className="h-5 w-5 text-cobalt" />
                </div>
                <div>
                  <div className="text-sm font-bold text-navy">{r.title}</div>
                  <div className="text-[11px] text-navy-muted font-mono mt-0.5">
                    {r.period_start} → {r.period_end} · {new Date(r.created_at).toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleDownload(r.id, r.title)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.08em]"
              >
                <Download className="h-3.5 w-3.5" /> Download PDF
              </button>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AgentActivityPanel({
  runs,
  selectedRunId,
  selectedRunSteps,
  usage,
  onSelectRun,
}: {
  runs: AgentRunItem[];
  selectedRunId: string | null;
  selectedRunSteps: AgentStepItem[];
  usage: UsageSummary | null;
  onSelectRun: (runId: string) => void;
}) {
  const dailyBudget = usage?.daily_budget || 150;
  const quotaPct = usage ? Math.min(100, Math.round((usage.total_requests / dailyBudget) * 100)) : 0;

  return (
    <div className="space-y-5">
      {usage && (
        <div className="bg-obsidian text-white rounded-2xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border border-obsidian-border">
          <div className="flex items-center gap-3.5">
            <div className="h-10 w-10 rounded-xl bg-cobalt/20 border border-cobalt/40 flex items-center justify-center text-cobalt-border shrink-0">
              <Cpu className="h-5 w-5" />
            </div>
            <div>
              <div className="text-[10px] font-mono uppercase tracking-[0.16em] text-zinc-400">
                Daily Processing Quota ({usage.date})
              </div>
              <div className="text-sm mt-0.5 font-mono">
                <strong className="text-white">{usage.total_requests}</strong>{" "}
                <span className="text-zinc-400">/ {dailyBudget} requests ·</span>{" "}
                <span className="text-cobalt-border">{usage.total_tokens} tokens</span>
              </div>
            </div>
          </div>
          <div className="flex flex-col sm:items-end gap-2 min-w-[160px]">
            <div className="w-full h-1.5 bg-obsidian-elevated rounded-full overflow-hidden">
              <div className="h-full bg-cobalt rounded-full transition-all" style={{ width: `${quotaPct}%` }} />
            </div>
            <div className="flex flex-wrap gap-1.5">
              {usage.by_model.map((m, idx) => (
                <span
                  key={idx}
                  className="text-[10px] font-mono px-2 py-0.5 rounded bg-obsidian-elevated border border-obsidian-border text-zinc-300"
                >
                  {m.requests} req
                </span>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="arch-card p-5 space-y-2.5">
          <div className="arch-spec-label mb-0.5">LangGraph Supervisor</div>
          <h2 className="font-display font-bold text-xl uppercase tracking-wide text-navy mb-2 flex items-center gap-2">
            <Activity className="h-4 w-4 text-cobalt" /> Analysis Runs ({runs.length})
          </h2>
          {runs.length === 0 ? (
            <p className="text-xs text-navy-muted py-4">
              No analysis runs yet. Select evidence in the Evidence Center and click{" "}
              <strong className="text-navy">Run Analysis</strong>.
            </p>
          ) : (
            runs.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectRun(r.id)}
                className={`w-full text-left p-3.5 rounded-xl border transition ${
                  selectedRunId === r.id
                    ? "border-cobalt bg-cobalt-soft/50 ring-1 ring-cobalt/25"
                    : "border-canvas-line hover:border-navy/30 bg-white"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-navy">{r.workflow_type}</span>
                  <span
                    className={`text-[10px] font-mono font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${
                      r.status === "waiting_for_review" || r.status === "completed"
                        ? "bg-emerald-50 text-emerald-800"
                        : r.status === "rate_limited"
                        ? "bg-amber-50 text-amber-800"
                        : r.status === "failed"
                        ? "bg-rose-50 text-rose-800"
                        : "bg-cobalt-soft text-cobalt"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-navy-muted mt-1">
                  {new Date(r.created_at).toLocaleString()}
                </div>
                {r.error_summary && (
                  <div className="text-[11px] text-rose-700 mt-1 line-clamp-2">{r.error_summary}</div>
                )}
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-2 arch-card p-6">
          <div className="arch-spec-label mb-0.5">Telemetry &amp; Audit Trace</div>
          <h3 className="font-display font-bold text-xl uppercase tracking-wide text-navy mb-4">
            Execution Trace &amp; Node Latencies
          </h3>
          {selectedRunSteps.length === 0 ? (
            <p className="text-xs text-navy-muted py-6">
              Select an analysis run on the left to inspect its node steps, models, and latency timing.
            </p>
          ) : (
            <div className="space-y-3">
              {selectedRunSteps.map((s, i) => (
                <div key={s.id} className="p-4 rounded-xl border border-canvas-line bg-canvas-soft/70 text-xs">
                  <div className="flex flex-wrap items-center justify-between mb-1.5 gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="font-editorial text-lg leading-none text-navy-muted">
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="font-mono font-bold text-navy">{s.node_name}</span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {s.model_id && (
                        <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-white border border-canvas-line text-navy">
                          {s.model_id}
                        </span>
                      )}
                      {s.duration_ms !== null && (
                        <span className="font-mono text-[11px] text-navy-muted">{s.duration_ms}ms</span>
                      )}
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-semibold uppercase tracking-wider ${
                          s.status === "completed"
                            ? "bg-emerald-50 text-emerald-800"
                            : s.status === "rate_limited"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-rose-50 text-rose-800"
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                  </div>
                  {s.output_summary && <p className="text-navy-muted pl-7 leading-relaxed">{s.output_summary}</p>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export function SiteDiaryPanel({
  projectId,
  observations,
  zones,
  onRefresh,
}: {
  projectId: string;
  observations: ObservationItem[];
  zones: ZoneItem[];
  onRefresh: () => Promise<void>;
}) {
  const [zoneFilter, setZoneFilter] = useState("all");
  const [entryZone, setEntryZone] = useState("");
  const [entryType, setEntryType] = useState("work_activity");
  const [desc, setDesc] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleAddEntry(e: React.FormEvent) {
    e.preventDefault();
    if (desc.trim().length < 5) return;
    setSaving(true);
    try {
      await apiFetch(`/projects/${projectId}/site-diary`, {
        method: "POST",
        body: JSON.stringify({
          zone_id: entryZone || null,
          observation_type: entryType,
          description: desc.trim(),
        }),
      });
      setDesc("");
      await onRefresh();
    } finally {
      setSaving(false);
    }
  }

  const filtered = observations.filter((o) => zoneFilter === "all" || o.zone_id === zoneFilter);

  return (
    <div className="space-y-5">
      <div className="arch-card p-6">
        <div className="arch-spec-label mb-0.5">Field Log</div>
        <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy mb-4">
          Log Site Diary Observation
        </h2>
        <form onSubmit={handleAddEntry} className="grid grid-cols-1 sm:grid-cols-5 gap-2.5 items-end">
          <select
            value={entryZone}
            onChange={(e) => setEntryZone(e.target.value)}
            className="px-3 py-2.5 arch-input text-xs"
          >
            <option value="">General Site</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} — {z.name}
              </option>
            ))}
          </select>
          <select
            value={entryType}
            onChange={(e) => setEntryType(e.target.value)}
            className="px-3 py-2.5 arch-input text-xs"
          >
            <option value="work_activity">Work Activity</option>
            <option value="visible_material">Material Delivery</option>
            <option value="site_condition">Site Condition</option>
            <option value="potential_safety_concern">Safety Note</option>
            <option value="potential_quality_concern">Quality Note</option>
          </select>
          <input
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            placeholder="Record confirmed site engineer observation..."
            className="sm:col-span-2 px-3.5 py-2.5 arch-input text-xs"
          />
          <button
            type="submit"
            disabled={saving || desc.trim().length < 5}
            className="px-5 py-2.5 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.1em]"
          >
            {saving ? "Saving..." : "Log Entry"}
          </button>
        </form>
      </div>

      <div className="arch-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 mb-5 pb-4 border-b border-canvas-line">
          <div>
            <div className="arch-spec-label mb-0.5">Chronological Record</div>
            <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
              Site Diary Timeline ({filtered.length})
            </h2>
            <p className="text-xs text-navy-muted mt-0.5">
              Zone-linked observations with AI/human review governance status.
            </p>
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="px-3 py-2 arch-input text-xs font-medium"
          >
            <option value="all">All Zones</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code}
              </option>
            ))}
          </select>
        </div>

        {filtered.length === 0 ? (
          <p className="text-xs text-navy-muted py-10 text-center arch-grid-bg rounded-xl border border-dashed border-canvas-line">
            No site diary entries yet.
          </p>
        ) : (
          <div className="space-y-3">
            {filtered.map((o, i) => (
              <div
                key={o.id}
                className="p-4 rounded-xl border border-canvas-line bg-canvas-soft/60 hover:bg-white transition flex flex-col sm:flex-row justify-between gap-4 text-xs"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-editorial text-lg leading-none text-navy-muted pr-0.5">
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="font-bold text-navy">{o.zone_name || "General Site"}</span>
                    <span className="px-2 py-0.5 rounded bg-white border border-canvas-line text-cobalt font-mono text-[10px] font-semibold">
                      {o.observation_type}
                    </span>
                    {o.created_by_agent && (
                      <span className="px-2 py-0.5 rounded bg-cobalt-soft border border-cobalt-border text-cobalt font-mono text-[10px]">
                        {o.created_by_agent}
                      </span>
                    )}
                    {o.is_synthetic_demo && (
                      <span className="px-2 py-0.5 rounded bg-obsidian text-white font-mono text-[10px] uppercase tracking-wider">
                        Demo
                      </span>
                    )}
                  </div>
                  <p className="text-navy-muted leading-relaxed pl-6">{o.description}</p>
                </div>
                <div className="sm:text-right shrink-0 pl-6 sm:pl-0">
                  <div
                    className={`text-[10px] font-mono font-semibold uppercase tracking-wider ${
                      o.review_status === "confirmed" ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {o.review_status.replace(/_/g, " ")}
                  </div>
                  <div className="font-mono text-[11px] text-navy-muted mt-0.5">
                    {new Date(o.observed_at).toLocaleDateString()}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
