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
    setUrl(null);
    if (evidence) {
      apiFetchBlobUrl(`/evidence/${evidence.id}/file`)
        .then((u) => {
          if (active) setUrl(u);
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [evidence]);

  if (!evidence) {
    return (
      <div className="h-52 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 flex items-center justify-center text-xs text-zinc-400">
        Select a site photograph
      </div>
    );
  }
  return (
    <div className="border border-zinc-200 rounded-lg overflow-hidden bg-zinc-950">
      {url ? (
        <img src={url} alt={evidence.filename} className="h-52 w-full object-contain" />
      ) : (
        <div className="h-52 flex items-center justify-center text-xs text-zinc-400">Loading image...</div>
      )}
      <div className="bg-white px-3 py-2 border-t border-zinc-200 text-[11px] flex justify-between">
        <span className="font-medium text-zinc-800 truncate">{evidence.filename}</span>
        <span className="font-mono text-zinc-500">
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

  // Side-by-side zone photo comparison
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
      <div className="bg-white border border-zinc-200 rounded-lg p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Planned vs Observed Schedule</h2>
          <p className="text-xs text-zinc-500">
            Track planned finish dates, predecessor dependencies, and variance days. Only authorized reviewers may mark{" "}
            <span className="font-mono">completed_confirmed</span>.
          </p>
        </div>
        <form onSubmit={handleImport} className="flex items-center gap-2">
          <input
            type="file"
            accept=".csv"
            onChange={(e) => setCsvFile(e.target.files?.[0] || null)}
            className="text-xs max-w-[210px]"
          />
          <button
            type="submit"
            disabled={!csvFile || importing}
            className="inline-flex items-center gap-1.5 px-3 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {importing ? "Importing..." : "Import CSV"}
          </button>
        </form>
      </div>

      {msg && <div className="p-3 rounded-lg bg-zinc-100 border border-zinc-200 text-xs text-zinc-800">{msg}</div>}

      <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Code</th>
              <th className="px-4 py-3 font-semibold">Milestone</th>
              <th className="px-4 py-3 font-semibold">Zone</th>
              <th className="px-4 py-3 font-semibold">Planned Finish</th>
              <th className="px-4 py-3 font-semibold">Predecessors</th>
              <th className="px-4 py-3 font-semibold">Human Status</th>
              <th className="px-4 py-3 font-semibold">Variance</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {milestones.map((m) => (
              <tr key={m.id} className="hover:bg-zinc-50/70">
                <td className="px-4 py-3 font-mono font-semibold text-zinc-900">{m.task_code}</td>
                <td className="px-4 py-3 text-zinc-900 font-medium">{m.name}</td>
                <td className="px-4 py-3 text-zinc-600">{m.zone_name || "-"}</td>
                <td className="px-4 py-3 font-mono text-zinc-600">{m.planned_finish || "-"}</td>
                <td className="px-4 py-3 font-mono text-zinc-500">{m.predecessor_codes.join(", ") || "-"}</td>
                <td className="px-4 py-3">
                  <select
                    disabled={updatingId === m.id}
                    value={m.status}
                    onChange={(e) => handleStatusChange(m.id, e.target.value)}
                    className={`px-2 py-1 rounded-md border text-[11px] font-medium bg-white ${
                      m.status === "completed_confirmed"
                        ? "border-emerald-300 text-emerald-800 bg-emerald-50/50"
                        : m.status === "delayed"
                        ? "border-red-300 text-red-700 bg-red-50/50"
                        : m.status === "at_risk"
                        ? "border-amber-300 text-amber-800 bg-amber-50/50"
                        : "border-zinc-300 text-zinc-700"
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
                <td className="px-4 py-3 font-mono">
                  {m.finish_variance_days !== null ? (
                    <span className={m.finish_variance_days > 0 ? "text-red-600 font-semibold" : "text-emerald-700"}>
                      {m.finish_variance_days > 0 ? `+${m.finish_variance_days}d` : `${m.finish_variance_days}d`}
                      {m.variance_is_estimate ? "*" : ""}
                    </span>
                  ) : (
                    "-"
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Visual Progress Comparison (Side-by-Side) */}
      <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-zinc-900 flex items-center gap-1.5">
              <ImageIcon className="h-4 w-4 text-amber-600" /> Visual Progress Comparison (Before / Latest)
            </h3>
            <p className="text-xs text-zinc-500">
              Compare matching zone photographs side by side. Uncalibrated photos are never converted into exact completion percentages.
            </p>
          </div>
          <select
            value={compareZone}
            onChange={(e) => setCompareZone(e.target.value)}
            className="px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
          >
            <option value="all">All Zones ({imageEvidence.length} photos)</option>
            {zones.map((z) => (
              <option key={z.id} value={z.id}>
                {z.code} — {z.name}
              </option>
            ))}
          </select>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="space-y-2">
            <select
              value={beforeId}
              onChange={(e) => setBeforeId(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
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
          <div className="space-y-2">
            <select
              value={afterId}
              onChange={(e) => setAfterId(e.target.value)}
              className="w-full px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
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

  // Add BOQ material item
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
    <div className="space-y-5">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-zinc-900 mb-1">Record Stock Movement</h2>
          <p className="text-xs text-zinc-500 mb-3">
            <span className="font-mono">available = opening + received - issued</span>
          </p>
          <form onSubmit={recordTx} className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <div className="sm:col-span-2">
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Material</label>
              <select
                value={itemId || materials[0]?.id || ""}
                onChange={(e) => setItemId(e.target.value)}
                className="w-full px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
              >
                {materials.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.item_code} — {m.name} ({m.unit})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Type</label>
              <select
                value={txType}
                onChange={(e) => setTxType(e.target.value as "received" | "issued")}
                className="w-full px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
                className="w-20 px-2 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
              />
              <button
                type="submit"
                disabled={saving || materials.length === 0}
                className="px-3 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg disabled:opacity-50"
              >
                Save
              </button>
            </div>
          </form>
        </div>

        <div className="bg-white border border-zinc-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-zinc-900 mb-1">Add BOQ Material Item</h2>
          <p className="text-xs text-zinc-500 mb-3">Register a new material line item for tracking.</p>
          <form onSubmit={addMaterial} className="grid grid-cols-2 sm:grid-cols-5 gap-2 items-end">
            <input
              value={newCode}
              onChange={(e) => setNewCode(e.target.value)}
              placeholder="MAT-06"
              className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
            />
            <input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Waterproofing Membrane"
              className="sm:col-span-2 px-2.5 py-2 border border-zinc-300 rounded-lg text-xs"
            />
            <input
              value={newUnit}
              onChange={(e) => setNewUnit(e.target.value)}
              placeholder="sqm"
              className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs"
            />
            <div className="flex gap-1.5">
              <input
                type="number"
                min="1"
                value={newPlanned}
                onChange={(e) => setNewPlanned(e.target.value)}
                className="w-16 px-2 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
              />
              <button type="submit" className="px-2.5 py-2 bg-zinc-900 text-white text-xs rounded-lg">
                <Plus className="h-4 w-4" />
              </button>
            </div>
          </form>
        </div>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-zinc-50 border-b border-zinc-200 text-zinc-600">
            <tr>
              <th className="px-4 py-3 font-semibold">Code</th>
              <th className="px-4 py-3 font-semibold">Material</th>
              <th className="px-4 py-3 font-semibold">Planned</th>
              <th className="px-4 py-3 font-semibold">Available</th>
              <th className="px-4 py-3 font-semibold">Coverage</th>
              <th className="px-4 py-3 font-semibold">Shortage</th>
              <th className="px-4 py-3 font-semibold">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100">
            {materials.map((m) => {
              const pct = m.planned_quantity > 0 ? Math.min(100, Math.round((m.available_stock / m.planned_quantity) * 100)) : 100;
              return (
                <tr key={m.id}>
                  <td className="px-4 py-3 font-mono font-semibold">{m.item_code}</td>
                  <td className="px-4 py-3 font-medium text-zinc-900">{m.name}</td>
                  <td className="px-4 py-3 font-mono">
                    {m.planned_quantity} {m.unit}
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold">
                    {m.available_stock} {m.unit}
                  </td>
                  <td className="px-4 py-3 w-36">
                    <div className="h-2 bg-zinc-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${
                          m.status === "shortage" ? "bg-red-500" : m.status === "low_stock" ? "bg-amber-500" : "bg-emerald-500"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </td>
                  <td className="px-4 py-3 font-mono font-semibold text-red-600">
                    {m.shortage_quantity > 0 ? `${m.shortage_quantity} ${m.unit}` : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        m.status === "shortage"
                          ? "bg-red-50 text-red-700"
                          : m.status === "low_stock"
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-700"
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
    Array<{ chunk_id: string; document_name: string; revision: string; content: string; score: number; metadata: Record<string, unknown> }>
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
      setMsg(`Uploaded and locally embedded "${doc.filename}" (${doc.revision}). Click Approve Revision to mark it active.`);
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
      <div className="bg-white border border-zinc-200 rounded-lg p-5">
        <h2 className="text-base font-semibold text-zinc-900 mb-1">Project Knowledge Base</h2>
        <p className="text-xs text-zinc-500 mb-4">
          Search approved project specifications, drawings, and BOQ schedules with page and row citations.
        </p>
        <form onSubmit={handleSearch} className="flex gap-2">
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search specifications (e.g. mortar mix ratio, rebar safety caps, AAC blockwork)..."
            className="flex-1 px-3 py-2 border border-zinc-300 rounded-lg text-sm"
          />
          <button
            type="submit"
            disabled={searching}
            className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg"
          >
            <Search className="h-3.5 w-3.5" />
            {searching ? "Searching..." : "Search"}
          </button>
        </form>

        {searched && passages.length === 0 && !searching && (
          <div className="mt-4 p-4 rounded-lg bg-zinc-50 border border-zinc-200 text-xs text-zinc-600">
            Not found in the uploaded project documents. Upload and index a PDF/CSV/XLSX specification below first.
          </div>
        )}

        {passages.length > 0 && (
          <div className="mt-4 space-y-2.5">
            {passages.map((p) => (
              <div key={p.chunk_id} className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-200 text-xs">
                <div className="flex justify-between font-semibold text-zinc-900 mb-1">
                  <span>
                    {p.document_name} ({p.revision})
                    {p.metadata?.page_number ? ` • Page ${String(p.metadata.page_number)}` : ""}
                    {p.metadata?.sheet_name ? ` • ${String(p.metadata.sheet_name)}` : ""}
                    {p.metadata?.row_number ? ` • Row ${String(p.metadata.row_number)}` : ""}
                  </span>
                  <span className="font-mono text-amber-700">score {p.score}</span>
                </div>
                <p className="text-zinc-700 leading-relaxed">{p.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-zinc-900">Reference Documents & Revision Governance</h3>
        {msg && <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">{msg}</div>}
        <form onSubmit={handleUploadDoc} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
          <input
            type="file"
            accept=".pdf,.csv,.xlsx,.docx"
            onChange={(e) => setDocFile(e.target.files?.[0] || null)}
            className="text-xs sm:col-span-2"
          />
          <select
            value={zoneId}
            onChange={(e) => setZoneId(e.target.value)}
            className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
            className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
          />
          <button
            type="submit"
            disabled={!docFile || uploading}
            className="inline-flex items-center justify-center gap-1 px-3 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" /> {uploading ? "Indexing..." : "Upload & Index"}
          </button>
        </form>

        <div className="divide-y divide-zinc-100 text-xs">
          {documents.map((d) => (
            <div key={d.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-zinc-900">
                  {d.filename} <span className="font-mono text-zinc-500">({d.revision})</span>
                </div>
                <div className="text-zinc-500">
                  {d.document_type} • {d.chunks_count} embedded chunks •{" "}
                  <span className={d.approval_status === "superseded" ? "text-amber-700 font-medium" : "text-emerald-700 font-medium"}>
                    {d.approval_status}
                  </span>
                </div>
              </div>
              {d.approval_status === "pending_confirmation" && (
                <button
                  onClick={() => handleApprove(d.id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium"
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
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-lg p-5">
        <h2 className="text-base font-semibold text-zinc-900 mb-1">Evidence-Linked PDF Reports</h2>
        <p className="text-xs text-zinc-500 mb-4">
          Compile confirmed site findings, schedule variance, BOQ stock, and site diary entries into a formal PDF deliverable.
        </p>
        <form onSubmit={handleGenerate} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-medium text-zinc-600 mb-1">Report Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-600 mb-1">Period Start</label>
            <input
              type="date"
              value={start}
              onChange={(e) => setStart(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
            />
          </div>
          <div className="flex gap-2">
            <div className="flex-1">
              <label className="block text-[11px] font-medium text-zinc-600 mb-1">Period End</label>
              <input
                type="date"
                value={end}
                onChange={(e) => setEnd(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
              />
            </div>
            <button
              type="submit"
              disabled={generating}
              className="self-end px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg disabled:opacity-50"
            >
              {generating ? "Generating..." : "Generate PDF"}
            </button>
          </div>
        </form>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl divide-y divide-zinc-100">
        {reports.length === 0 ? (
          <div className="p-8 text-center text-sm text-zinc-500">No reports generated yet.</div>
        ) : (
          reports.map((r) => (
            <div key={r.id} className="p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <FileText className="h-5 w-5 text-amber-600" />
                <div>
                  <div className="text-sm font-semibold text-zinc-900">{r.title}</div>
                  <div className="text-xs text-zinc-500 font-mono">
                    {r.period_start} → {r.period_end} • {new Date(r.created_at).toLocaleString()}
                  </div>
                </div>
              </div>
              <button
                onClick={() => handleDownload(r.id, r.title)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-medium rounded-lg"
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
  return (
    <div className="space-y-4">
      {usage && (
        <div className="bg-white border border-zinc-200 rounded-lg p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-zinc-100 flex items-center justify-center text-zinc-700">
              <Cpu className="h-4 w-4" />
            </div>
            <div>
              <div className="text-xs font-semibold text-zinc-900">
                Daily Processing Quota ({usage.date})
              </div>
              <div className="text-xs text-zinc-500">
                <span className="font-mono font-semibold text-zinc-800">{usage.total_requests}</span> / 150 requests today •{" "}
                <span className="font-mono">{usage.total_tokens}</span> tokens
              </div>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {usage.by_model.map((m, idx) => (
              <span key={idx} className="text-[11px] font-mono px-2 py-1 rounded bg-zinc-100 text-zinc-700">
                {m.requests} req
              </span>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white border border-zinc-200 rounded-lg p-4 space-y-2">
          <h2 className="text-sm font-semibold text-zinc-900 mb-2 flex items-center gap-1.5">
            <Activity className="h-4 w-4 text-amber-600" /> Analysis Runs ({runs.length})
          </h2>
          {runs.length === 0 ? (
            <p className="text-xs text-zinc-500 py-4">
              No analysis runs yet. Select evidence in the Evidence Center and click <strong>Run Analysis</strong>.
            </p>
          ) : (
            runs.map((r) => (
              <button
                key={r.id}
                onClick={() => onSelectRun(r.id)}
                className={`w-full text-left p-3 rounded-lg border transition ${
                  selectedRunId === r.id
                    ? "border-amber-500 bg-amber-50/40"
                    : "border-zinc-200 hover:border-zinc-400 bg-white"
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-zinc-900">{r.workflow_type}</span>
                  <span
                    className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                      r.status === "waiting_for_review" || r.status === "completed"
                        ? "bg-emerald-50 text-emerald-700"
                        : r.status === "rate_limited"
                        ? "bg-amber-50 text-amber-800"
                        : r.status === "failed"
                        ? "bg-red-50 text-red-700"
                        : "bg-sky-50 text-sky-700"
                    }`}
                  >
                    {r.status}
                  </span>
                </div>
                <div className="text-[11px] font-mono text-zinc-500 mt-1">{new Date(r.created_at).toLocaleString()}</div>
                {r.error_summary && <div className="text-[11px] text-red-600 mt-1 line-clamp-2">{r.error_summary}</div>}
              </button>
            ))
          )}
        </div>

        <div className="lg:col-span-2 bg-white border border-zinc-200 rounded-xl p-5">
          <h3 className="text-sm font-semibold text-zinc-900 mb-3">Execution Trace & Node Latencies</h3>
          {selectedRunSteps.length === 0 ? (
            <p className="text-xs text-zinc-500">Select an agent run on the left to inspect its node steps, models, and timing.</p>
          ) : (
            <div className="space-y-2.5">
              {selectedRunSteps.map((s) => (
                <div key={s.id} className="p-3 rounded-lg border border-zinc-200 bg-zinc-50 text-xs">
                  <div className="flex items-center justify-between mb-1 gap-2">
                    <span className="font-mono font-semibold text-zinc-900">{s.node_name}</span>
                    <div className="flex items-center gap-2">
                      {s.model_id && (
                        <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white border border-zinc-200 text-zinc-700">
                          {s.model_id}
                        </span>
                      )}
                      {s.duration_ms !== null && <span className="font-mono text-[11px] text-zinc-500">{s.duration_ms}ms</span>}
                      <span
                        className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                          s.status === "completed"
                            ? "bg-emerald-50 text-emerald-700"
                            : s.status === "rate_limited"
                            ? "bg-amber-50 text-amber-800"
                            : "bg-red-50 text-red-700"
                        }`}
                      >
                        {s.status}
                      </span>
                    </div>
                  </div>
                  {s.output_summary && <p className="text-zinc-700">{s.output_summary}</p>}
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
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-zinc-900 mb-3">Log Site Diary Observation</h2>
        <form onSubmit={handleAddEntry} className="grid grid-cols-1 sm:grid-cols-5 gap-2 items-end">
          <select
            value={entryZone}
            onChange={(e) => setEntryZone(e.target.value)}
            className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
            className="px-2.5 py-2 border border-zinc-300 rounded-lg text-xs bg-white"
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
            className="sm:col-span-2 px-3 py-2 border border-zinc-300 rounded-lg text-xs"
          />
          <button
            type="submit"
            disabled={saving || desc.trim().length < 5}
            className="px-4 py-2 bg-zinc-900 text-white text-xs font-medium rounded-lg disabled:opacity-50"
          >
            {saving ? "Saving..." : "Log Entry"}
          </button>
        </form>
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-zinc-900">Site Diary Timeline ({filtered.length})</h2>
            <p className="text-xs text-zinc-500">Chronological zone-linked observations and AI/human review status.</p>
          </div>
          <select
            value={zoneFilter}
            onChange={(e) => setZoneFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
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
          <p className="text-sm text-zinc-500 py-6 text-center">No site diary entries yet.</p>
        ) : (
          <div className="space-y-3">
            {filtered.map((o) => (
              <div key={o.id} className="p-3.5 rounded-lg border border-zinc-200 flex justify-between gap-4 text-xs">
                <div>
                  <div className="flex flex-wrap items-center gap-2 mb-1">
                    <span className="font-semibold text-zinc-900">{o.zone_name || "General Site"}</span>
                    <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 font-mono text-[11px]">
                      {o.observation_type}
                    </span>
                    {o.created_by_agent && (
                      <span className="px-2 py-0.5 rounded bg-zinc-50 border border-zinc-200 text-zinc-500 font-mono text-[10px]">
                        {o.created_by_agent}
                      </span>
                    )}
                    {o.is_synthetic_demo && (
                      <span className="px-2 py-0.5 rounded bg-zinc-100 text-zinc-600">Synthetic Demo</span>
                    )}
                  </div>
                  <p className="text-zinc-700 leading-relaxed">{o.description}</p>
                </div>
                <div className="text-right shrink-0">
                  <div
                    className={`font-medium capitalize ${
                      o.review_status === "confirmed" ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {o.review_status.replace(/_/g, " ")}
                  </div>
                  <div className="font-mono text-zinc-400 mt-0.5">{new Date(o.observed_at).toLocaleDateString()}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
