"use client";

import { useState } from "react";
import { CheckCircle2, Clock, Edit3, Eye, FileCheck2, HelpCircle, XCircle } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { FindingItem, ZoneItem } from "./types";

const STATUS_BADGE: Record<string, string> = {
  pending_review: "bg-amber-50 text-amber-800 border-amber-200",
  confirmed: "bg-emerald-50 text-emerald-800 border-emerald-200",
  rejected: "bg-canvas-soft text-navy-muted border-canvas-line",
  needs_follow_up: "bg-cobalt-soft text-cobalt border-cobalt-border",
};

const SEV_BADGE: Record<string, string> = {
  critical: "bg-rose-50 text-rose-800 border-rose-200",
  high: "bg-orange-50 text-orange-800 border-orange-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-canvas-soft text-navy-muted border-canvas-line",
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
    <div className="space-y-5">
      <div className="arch-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="arch-spec-label mb-0.5">Human-in-the-Loop Gate</div>
          <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
            Engineering Review Queue
          </h2>
          <p className="text-xs text-navy-muted mt-0.5">
            Observations remain <strong className="text-navy">Pending Review</strong> until confirmed, edited, or
            rejected by an authorized reviewer.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 arch-input text-xs font-medium"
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
            className="px-3 py-2 arch-input text-xs font-medium"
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
      </div>

      {err && <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{err}</div>}

      {filtered.length === 0 ? (
        <div className="arch-card arch-grid-bg p-12 text-center text-xs text-navy-muted">
          No findings match the selected filters.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((f, idx) => {
            const isEditing = editingId === f.id;
            return (
              <div key={f.id} className="arch-card p-5 sm:p-6 hover:border-navy/25 transition">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-5">
                  <div className="space-y-2 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-editorial text-xl leading-none text-navy-muted pr-1">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span
                        className={`text-[10px] font-mono font-semibold px-2 py-0.5 rounded border uppercase tracking-wider ${
                          SEV_BADGE[f.severity] || "bg-canvas-soft border-canvas-line text-navy-muted"
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span className="text-[10px] font-mono font-semibold px-2 py-0.5 rounded bg-canvas-soft border border-canvas-line text-navy uppercase tracking-wider">
                        {f.finding_type}
                      </span>
                      <span
                        className={`text-[10px] font-semibold uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                          STATUS_BADGE[f.status] || "bg-canvas-soft border-canvas-line text-navy-muted"
                        }`}
                      >
                        {f.status === "pending_review" ? "Pending Review" : f.status.replace(/_/g, " ")}
                      </span>
                      {f.is_synthetic_demo && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-obsidian text-white uppercase tracking-wider">
                          Demo
                        </span>
                      )}
                      {f.score !== null && (
                        <span className="text-[11px] font-mono font-bold text-navy bg-cobalt-soft border border-cobalt-border px-2 py-0.5 rounded">
                          SCORE {f.score}/100
                        </span>
                      )}
                    </div>

                    {isEditing ? (
                      <div className="space-y-2.5 pt-2">
                        <input
                          value={editTitle}
                          onChange={(e) => setEditTitle(e.target.value)}
                          className="w-full px-3.5 py-2 arch-input text-sm font-semibold"
                        />
                        <textarea
                          rows={2}
                          value={editDesc}
                          onChange={(e) => setEditDesc(e.target.value)}
                          className="w-full px-3.5 py-2 arch-input text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <select
                            value={editSev}
                            onChange={(e) => setEditSev(e.target.value as typeof editSev)}
                            className="px-3 py-2 arch-input text-xs"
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
                            className="flex-1 min-w-[200px] px-3.5 py-2 arch-input text-xs"
                          />
                        </div>
                        <div className="flex gap-2">
                          <button
                            disabled={busyId === f.id}
                            onClick={() => handleDecision(f.id, "confirmed", true)}
                            className="px-4 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold uppercase tracking-[0.08em] transition"
                          >
                            Save &amp; Confirm
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            className="px-4 py-2 rounded-full arch-btn-outline text-[11px] uppercase tracking-[0.08em]"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <h3 className="text-sm font-bold text-navy">{f.title}</h3>
                        <p className="text-xs text-navy-muted leading-relaxed">{f.description}</p>
                      </>
                    )}
                  </div>

                  {!isEditing && (
                    <div className="flex flex-wrap sm:flex-col gap-1.5 shrink-0 sm:min-w-[118px]">
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "confirmed")}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold uppercase tracking-[0.06em] disabled:opacity-50 transition"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(f)}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full arch-btn-outline text-[11px] uppercase tracking-[0.06em]"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Edit
                      </button>
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "needs_follow_up")}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-cobalt-soft hover:bg-cobalt/15 text-cobalt border border-cobalt-border text-[11px] font-semibold uppercase tracking-[0.06em] disabled:opacity-50 transition"
                      >
                        <HelpCircle className="h-3.5 w-3.5" /> Follow-up
                      </button>
                      <button
                        disabled={busyId === f.id}
                        onClick={() => handleDecision(f.id, "rejected")}
                        className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-full bg-canvas-soft hover:bg-canvas-mist border border-canvas-line text-navy-muted text-[11px] font-semibold uppercase tracking-[0.06em] disabled:opacity-50 transition"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Reject
                      </button>
                    </div>
                  )}
                </div>

                <div className="mt-5 pt-4 border-t border-canvas-line grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                  <div>
                    <span className="arch-spec-label flex items-center gap-1.5 mb-2">
                      <FileCheck2 className="h-3.5 w-3.5 text-cobalt" /> Evidence Provenance
                    </span>
                    {f.source_refs_json.length === 0 ? (
                      <span className="text-navy-muted text-[11px] font-mono">Schedule / BOQ database record</span>
                    ) : (
                      <div className="flex flex-wrap gap-1.5">
                        {f.source_refs_json.map((r, idx2) =>
                          r.evidence_id ? (
                            <button
                              key={idx2}
                              type="button"
                              onClick={() => onInspectEvidence(r.evidence_id!)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-canvas-soft hover:bg-cobalt-soft border border-canvas-line hover:border-cobalt-border text-navy text-[11px] font-medium transition"
                            >
                              <Eye className="h-3 w-3 text-cobalt" />
                              {r.source_filename || r.evidence_id.slice(0, 8)}
                            </button>
                          ) : (
                            <span key={idx2} className="text-navy-muted text-[11px]">
                              {r.source_filename || "Source record"}
                            </span>
                          )
                        )}
                      </div>
                    )}
                  </div>
                  <div>
                    <span className="arch-spec-label flex items-center gap-1.5 mb-2">
                      <Clock className="h-3.5 w-3.5 text-cobalt" /> Contributing Factors &amp; Action
                    </span>
                    {f.factors_json.length > 0 && (
                      <ul className="text-navy-muted space-y-1 mb-1.5 text-[11px]">
                        {f.factors_json.map((fac, idx2) => (
                          <li key={idx2} className="flex items-start gap-1.5">
                            <span className="h-1 w-1 rounded-full bg-cobalt mt-1.5 shrink-0" />
                            <span>{fac}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                    {f.proposed_action && <p className="text-navy font-semibold text-xs">{f.proposed_action}</p>}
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
