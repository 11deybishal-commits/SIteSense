"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Edit3, Eye, FileCheck2, HelpCircle, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { FindingItem, ZoneItem } from "./types";

const STATUS_BADGE: Record<string, string> = {
  pending_review: "bg-amber-50 text-amber-800 border-amber-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-zinc-100 text-zinc-600 border-zinc-200",
  needs_follow_up: "bg-sky-50 text-sky-800 border-sky-200",
};

const SEV_BADGE: Record<string, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  high: "bg-orange-100 text-orange-800 border-orange-200",
  medium: "bg-amber-100 text-amber-800 border-amber-200",
  low: "bg-zinc-100 text-zinc-700 border-zinc-200",
};

export function ReviewPanel({
  findings,
  zones,
  onRefresh,
  onInspectEvidence,
}: {
  findings: FindingItem[];
  zones: ZoneItem[];
  onRefresh: () => Promise<void>;
  onInspectEvidence: (evidenceId: string) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [zoneFilter, setZoneFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editDesc, setEditDesc] = useState("");
  const [editSev, setEditSev] = useState<"low" | "medium" | "high" | "critical">("medium");
  const [comment, setComment] = useState("");
  const [err, setErr] = useState<string | null>(null);

  const filtered = findings.filter((f) => {
    if (statusFilter !== "all" && f.status !== statusFilter) return false;
    if (zoneFilter !== "all" && f.zone_id !== zoneFilter) return false;
    if (typeFilter !== "all" && f.finding_type !== typeFilter) return false;
    return true;
  });

  function startEdit(f: FindingItem) {
    setEditingId(f.id);
    setEditTitle(f.title);
    setEditDesc(f.description);
    setEditSev((f.severity as "low" | "medium" | "high" | "critical") || "medium");
    setComment("");
  }

  async function handleDecision(
    id: string,
    decision: "confirmed" | "rejected" | "needs_follow_up",
    includeEdits = false
  ) {
    setBusyId(id);
    setErr(null);
    try {
      await apiFetch(`/findings/${id}/review`, {
        method: "POST",
        body: JSON.stringify({
          decision,
          comment: comment || null,
          ...(includeEdits
            ? {
                edited_title: editTitle,
                edited_description: editDesc,
                edited_severity: editSev,
              }
            : {}),
        }),
      });
      setEditingId(null);
      setComment("");
      await onRefresh();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Failed to submit review");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-zinc-200 rounded-lg p-4 flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h2 className="text-base font-semibold text-zinc-900">Engineering Review Queue</h2>
          <p className="text-xs text-zinc-500">
            Observations remain <strong>Pending Review</strong> until confirmed, edited, or rejected by a permitted reviewer.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
          >
            <option value="all">All Statuses</option>
            <option value="pending_review">Pending Review</option>
            <option value="confirmed">Confirmed</option>
            <option value="needs_follow_up">Needs Follow-up</option>
            <option value="rejected">Rejected</option>
          </select>
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
          >
            <option value="all">All Types</option>
            <option value="risk">Risk</option>
            <option value="safety">Safety</option>
            <option value="quality">Quality</option>
            <option value="material">Material</option>
            <option value="progress">Progress</option>
          </select>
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
      </div>

      {err && <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{err}</div>}

      {filtered.length === 0 ? (
        <div className="bg-white border border-zinc-200 rounded-xl p-10 text-center text-sm text-zinc-500">
          No findings match the selected filters.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((f) => {
            const isEditing = editingId === f.id;
            return (
              <div key={f.id} className="bg-white border border-zinc-200 rounded-xl p-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded border uppercase ${
                          SEV_BADGE[f.severity] || "bg-zinc-100"
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span className="text-[11px] font-mono font-medium px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 uppercase">
                        {f.finding_type}
                      </span>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded border ${
                          STATUS_BADGE[f.status] || "bg-zinc-50"
                        }`}
                      >
                        {f.status === "pending_review" ? "Pending Review" : f.status.replace(/_/g, " ")}
                      </span>
                      {f.is_synthetic_demo && (
                        <span className="text-[11px] px-2 py-0.5 rounded bg-zinc-100 text-zinc-600 border border-zinc-200">
                          Demo Record
                        </span>
                      )}
                      {f.score !== null && (
                        <span className="text-[11px] font-mono font-semibold text-zinc-700">
                          Risk Score: {f.score}/100
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2 pt-2">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3 py-1.5 border border-zinc-300 rounded-lg text-sm font-semibold"
                        />
                        <textarea
                          rows={2}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="w-full px-3 py-1.5 border border-zinc-300 rounded-lg text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={editSev}
                            onChange={(e) => setEditSev(e.target.value as typeof editSev)}
                            className="px-2.5 py-1.5 border border-zinc-300 rounded-lg text-xs bg-white"
                          >
                            <option value="low">Low</option>
                            <option value="medium">Medium</option>
                            <option value="high">High</option>
                            <option value="critical">Critical</option>
                          </select>
                          <input
                            value={comment}
                            onChange={(e) => setComment(e.target.value)}
                            placeholder="Reviewer comment (audit logged)..."
                            className="flex-1 min-w-[200px] px-3 py-1.5 border border-zinc-300 rounded-lg text-xs"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            disabled={busyId === f.id}
                            onClick={() => handleDecision(f.id, "confirmed", true)}
                            className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-medium"
                          >
                            Save & Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-3 py-1.5 rounded-lg bg-zinc-100 text-zinc-700 text-xs"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="text-sm font-semibold text-zinc-900">{f.title}</h3>
                        <p className="text-xs text-zinc-700 leading-relaxed">{f.description}</p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex sm:flex-col gap-1.5 shrink-0">
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "confirmed")}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(f)}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-xs font-medium"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "needs_follow_up")}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-xs font-medium disabled:opacity-50"
                      >
                        <HelpCircle className="h-3.5 w-3.5" /> Follow-up
                      </button>
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "rejected")}
                        className="inline-flex items-center justify-center gap-1 px-3 py-1.5 rounded-lg bg-white hover:bg-zinc-100 border border-zinc-200 text-zinc-600 text-xs font-medium disabled:opacity-50"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-4 pt-3 border-t border-zinc-100 grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="font-semibold text-zinc-700 flex items-center gap-1 mb-1.5">
                      <FileCheck2 className="h-3.5 w-3.5 text-zinc-500" /> Evidence Provenance
                    </span>
                    {f.source_refs_json.length === 0 ? (
                      <span className="text-zinc-500">Schedule / BOQ database record</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {f.source_refs_json.map((r, idx) =>
                          r.evidence_id ? (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => onInspectEvidence(r.evidence_id!)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-zinc-100 hover:bg-zinc-200 text-zinc-800 text-[11px] font-medium transition"
                            >
                              <Eye className="h-3 w-3 text-amber-700" />
                              {r.source_filename || r.evidence_id.slice(0, 8)}
                            </button>
                          ) : (
                            <span key={idx} className="text-zinc-600">
                              {r.source_filename || "Source record"}
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="font-semibold text-zinc-700 flex items-center gap-1 mb-1">
                      <Clock className="h-3.5 w-3.5 text-zinc-500" /> Contributing Factors & Recommended Action
                    </span>
                    {f.factors_json.length > 0 && (
                      <ul className="text-zinc-600 space-y-0.5 mb-1">
                        {f.factors_json.map((fac, idx) => (
                          <li key={idx}>• {fac}</li>
                        ))}
                      </ul>
                    )}
                    {f.proposed_action && <p className="text-zinc-900 font-medium">{f.proposed_action}</p>}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
