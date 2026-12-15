"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckSquare,
  ClipboardList,
  Eye,
  FileBarChart2,
  Layers,
  MapPin,
  Menu,
  Package,
  Play,
  Settings,
  UploadCloud,
  X,
} from "lucide-react";
import { BrandLogo } from "@/components/BrandWordmark";
import { apiFetch, getToken } from "@/lib/api";
import { EvidenceInspectorModal } from "@/features/EvidenceInspectorModal";
import { EvidencePanel } from "@/features/EvidencePanel";
import { ReviewPanel } from "@/features/ReviewPanel";
import {
  AgentActivityPanel,
  KnowledgePanel,
  MaterialsPanel,
  ProgressPanel,
  ReportsPanel,
  SiteDiaryPanel,
} from "@/features/IntelligencePanels";
import {
  AgentRunItem,
  AgentStepItem,
  DashboardSummary,
  DocumentItem,
  EvidenceItem,
  FindingItem,
  MaterialSummaryItem,
  MilestoneItem,
  ObservationItem,
  ProjectDetail,
  ReportItem,
  UsageSummary,
  ZoneItem,
} from "@/features/types";

type TabKey =
  | "overview"
  | "diary"
  | "evidence"
  | "review"
  | "progress"
  | "risks"
  | "materials"
  | "knowledge"
  | "reports"
  | "agents"
  | "settings";

const SEV_STYLE: Record<string, string> = {
  critical: "bg-rose-50 text-rose-800 border-rose-200",
  high: "bg-orange-50 text-orange-800 border-orange-200",
  medium: "bg-amber-50 text-amber-800 border-amber-200",
  low: "bg-canvas-soft text-navy-muted border-canvas-line",
};

export default function ProjectWorkspacePage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const projectId = params.id;

  const [tab, setTab] = useState<TabKey>("overview");
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inspectEvidenceId, setInspectEvidenceId] = useState<string | null>(null);

  const [project, setProject] = useState<ProjectDetail | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [zones, setZones] = useState<ZoneItem[]>([]);
  const [milestones, setMilestones] = useState<MilestoneItem[]>([]);
  const [evidence, setEvidence] = useState<EvidenceItem[]>([]);
  const [findings, setFindings] = useState<FindingItem[]>([]);
  const [observations, setObservations] = useState<ObservationItem[]>([]);
  const [materials, setMaterials] = useState<MaterialSummaryItem[]>([]);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [runs, setRuns] = useState<AgentRunItem[]>([]);
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const [selectedRunSteps, setSelectedRunSteps] = useState<AgentStepItem[]>([]);
  const [usage, setUsage] = useState<UsageSummary | null>(null);
  const [reports, setReports] = useState<ReportItem[]>([]);

  const [newZoneCode, setNewZoneCode] = useState("");
  const [newZoneName, setNewZoneName] = useState("");

  const handleSelectRun = useCallback(async (runId: string) => {
    setSelectedRunId(runId);
    try {
      const steps = await apiFetch<AgentStepItem[]>(`/analysis-runs/${runId}/steps`);
      setSelectedRunSteps(steps);
    } catch {
      setSelectedRunSteps([]);
    }
  }, []);

  const loadAll = useCallback(async () => {
    if (!projectId) return;
    setError(null);
    try {
      const [proj, sum, zns, ms, ev, fnd, obs, mat, docs, rns, rpts, usg] = await Promise.all([
        apiFetch<ProjectDetail>(`/projects/${projectId}`),
        apiFetch<DashboardSummary>(`/projects/${projectId}/dashboard-summary`),
        apiFetch<ZoneItem[]>(`/projects/${projectId}/zones`),
        apiFetch<MilestoneItem[]>(`/projects/${projectId}/milestones`),
        apiFetch<{ items: EvidenceItem[] }>(`/projects/${projectId}/evidence?page_size=50`),
        apiFetch<FindingItem[]>(`/projects/${projectId}/findings`),
        apiFetch<ObservationItem[]>(`/projects/${projectId}/site-diary`),
        apiFetch<MaterialSummaryItem[]>(`/projects/${projectId}/material-summary`),
        apiFetch<DocumentItem[]>(`/projects/${projectId}/documents`),
        apiFetch<AgentRunItem[]>(`/projects/${projectId}/analysis-runs`),
        apiFetch<ReportItem[]>(`/projects/${projectId}/reports`),
        apiFetch<UsageSummary>(`/usage-summary`),
      ]);
      setProject(proj);
      setSummary(sum);
      setZones(zns);
      setMilestones(ms);
      setEvidence(ev.items);
      setFindings(fnd);
      setObservations(obs);
      setMaterials(mat);
      setDocuments(docs);
      setRuns(rns);
      setReports(rpts);
      setUsage(usg);

      if (rns.length > 0 && !selectedRunId) {
        handleSelectRun(rns[0].id);
      } else if (selectedRunId) {
        handleSelectRun(selectedRunId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load project workspace");
    } finally {
      setLoading(false);
    }
  }, [projectId, selectedRunId, handleSelectRun]);

  useEffect(() => {
    if (!getToken()) {
      router.push("/login");
      return;
    }
    loadAll();
  }, [loadAll, router]);

  useEffect(() => {
    const hasActive = runs.some((r) => r.status === "queued" || r.status === "running");
    if (!hasActive) return;
    const timer = setInterval(() => {
      loadAll();
    }, 2500);
    return () => clearInterval(timer);
  }, [runs, loadAll]);

  async function handleAddZone(e: React.FormEvent) {
    e.preventDefault();
    if (!newZoneCode.trim() || !newZoneName.trim()) return;
    await apiFetch(`/projects/${projectId}/zones`, {
      method: "POST",
      body: JSON.stringify({ code: newZoneCode.trim(), name: newZoneName.trim() }),
    });
    setNewZoneCode("");
    setNewZoneName("");
    await loadAll();
  }

  const navGroups: Array<{
    group: string;
    items: Array<{
      key: TabKey;
      label: string;
      icon: React.ComponentType<{ className?: string }>;
      badge?: number;
      badgeTone?: "risk" | "cobalt";
    }>;
  }> = [
    {
      group: "Operations",
      items: [
        { key: "overview", label: "Overview", icon: Layers },
        { key: "diary", label: "Site Diary", icon: ClipboardList },
        { key: "progress", label: "Progress & Schedule", icon: Activity },
        {
          key: "risks",
          label: "Risk Register",
          icon: AlertTriangle,
          badge: summary?.high_or_critical_risks,
          badgeTone: "risk",
        },
        { key: "materials", label: "Materials & BOQ", icon: Package },
      ],
    },
    {
      group: "Evidence & Review",
      items: [
        { key: "evidence", label: "Evidence Center", icon: UploadCloud },
        {
          key: "review",
          label: "Review Queue",
          icon: CheckSquare,
          badge: summary?.pending_review_findings,
          badgeTone: "cobalt",
        },
        { key: "knowledge", label: "Knowledge Base", icon: BookOpen },
      ],
    },
    {
      group: "Deliverables",
      items: [
        { key: "reports", label: "PDF Reports", icon: FileBarChart2 },
        { key: "agents", label: "Processing History", icon: Activity },
        { key: "settings", label: "Zones & Settings", icon: Settings },
      ],
    },
  ];

  const activeNavLabel = navGroups.flatMap((g) => g.items).find((i) => i.key === tab)?.label || tab;

  const SidebarContent = (
    <div className="flex flex-col h-full bg-obsidian text-white">
      <div className="px-5 py-5 border-b border-obsidian-border space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/">
            <BrandLogo size="sm" variant="dark" />
          </Link>
          <button
            onClick={() => setMobileNavOpen(false)}
            className="lg:hidden p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="pt-3 border-t border-obsidian-border/80 space-y-1.5">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400 hover:text-white transition"
          >
            <ArrowLeft className="h-3 w-3" /> All Projects
          </Link>
          <div className="font-display font-bold text-lg uppercase tracking-wide text-white leading-tight truncate">
            {project?.name || "Loading..."}
          </div>
          {project?.code && (
            <span className="inline-block text-[10px] font-mono font-medium px-2 py-0.5 rounded bg-obsidian-elevated border border-obsidian-border text-cobalt-border">
              {project.code}
            </span>
          )}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto dark-scroll px-3 py-5 space-y-6">
        {navGroups.map((grp) => (
          <div key={grp.group}>
            <div className="px-3 mb-2 text-[9px] font-semibold uppercase tracking-[0.2em] text-zinc-500">
              {grp.group}
            </div>
            <div className="space-y-0.5">
              {grp.items.map((item) => {
                const Icon = item.icon;
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    onClick={() => {
                      setTab(item.key);
                      setMobileNavOpen(false);
                    }}
                    className={`relative w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition ${
                      active
                        ? "bg-obsidian-elevated text-white"
                        : "text-zinc-400 hover:text-white hover:bg-obsidian-card"
                    }`}
                  >
                    {active && (
                      <span className="absolute left-0 top-1/2 -translate-y-1/2 h-5 w-[3px] rounded-r bg-cobalt" />
                    )}
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? "text-cobalt-border" : "text-zinc-500"}`} />
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span
                        className={`font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-full ${
                          item.badgeTone === "risk"
                            ? "bg-rose-500/20 text-rose-300"
                            : "bg-cobalt/25 text-cobalt-border"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      <div className="p-4 border-t border-obsidian-border text-[10px] text-zinc-500 leading-relaxed">
        <span className="block text-zinc-400 font-semibold uppercase tracking-[0.12em] mb-1">
          Governance Notice
        </span>
        Advisory intelligence only. Human engineering review required before sign-off.
      </div>
    </div>
  );

  const completedPct =
    summary && summary.total_milestones > 0
      ? Math.round((summary.completed_confirmed_milestones / summary.total_milestones) * 100)
      : 0;

  return (
    <div className="min-h-screen flex bg-canvas-soft text-navy">
      {/* Desktop Obsidian Sidebar Rail */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen border-r border-obsidian-border">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 h-full">{SidebarContent}</div>
          <div className="flex-1 bg-obsidian/65 backdrop-blur-[1px]" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content Surface */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-16 bg-white border-b border-canvas-line px-4 sm:px-8 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-2 rounded-lg border border-canvas-line text-navy hover:bg-canvas-soft"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-baseline gap-2.5 min-w-0">
              <h1 className="font-display font-bold text-2xl uppercase tracking-wide text-navy truncate">
                {activeNavLabel}
              </h1>
              {project?.code && (
                <span className="hidden sm:inline-block text-[10px] font-mono text-navy-muted uppercase tracking-[0.12em]">
                  / {project.code}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              onClick={() => setTab("evidence")}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full arch-btn-outline text-[11px] uppercase tracking-[0.08em]"
            >
              <UploadCloud className="h-3.5 w-3.5 text-cobalt" />
              <span className="hidden sm:inline">Upload Evidence</span>
              <span className="sm:hidden">Upload</span>
            </button>
            <button
              onClick={() => setTab("reports")}
              className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-full arch-btn-cobalt text-[11px] uppercase tracking-[0.08em]"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              Export PDF
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-7">
          {error && (
            <div className="mb-5 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex justify-between items-center gap-3">
              <span>{error}</span>
              <button onClick={() => setError(null)} className="text-rose-500 hover:text-rose-800">
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-5">
              <div className="h-28 bg-white rounded-2xl border border-canvas-line animate-pulse" />
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-32 bg-white rounded-2xl border border-canvas-line animate-pulse" />
                ))}
              </div>
              <div className="h-64 bg-white rounded-2xl border border-canvas-line animate-pulse" />
            </div>
          ) : (
            <>
              {tab === "overview" && summary && (
                <div className="space-y-6">
                  {/* Editorial Workspace Banner */}
                  <div className="bg-obsidian text-white rounded-2xl p-6 sm:p-7 arch-grid-dark relative overflow-hidden flex flex-col md:flex-row md:items-center justify-between gap-5">
                    <div className="space-y-1.5 relative z-10">
                      <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.18em] text-cobalt-border">
                        <span className="h-1.5 w-1.5 rounded-full bg-cobalt" />
                        Project Operations Control
                      </div>
                      <h2 className="text-3xl sm:text-4xl uppercase leading-[0.98]">
                        <span className="font-display font-bold">{project?.name || "Project"}</span>
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-400">
                        {project?.location_text && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3.5 w-3.5 text-cobalt-border" />
                            {project.location_text}
                          </span>
                        )}
                        <span className="font-mono text-[11px]">
                          Latest Analysis:{" "}
                          <strong className="text-zinc-200">{summary.latest_agent_run_status || "none"}</strong>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 relative z-10 shrink-0">
                      <button
                        onClick={() => setTab("evidence")}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full arch-btn-cobalt text-[11px] uppercase tracking-[0.1em]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        Analyze Evidence
                      </button>
                      <button
                        onClick={() => setTab("review")}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full border border-white/20 hover:border-white/40 bg-white/5 hover:bg-white/10 text-white text-[11px] font-semibold uppercase tracking-[0.1em] transition"
                      >
                        Review Queue
                        <ArrowRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* 4 Editorial Architectural KPI Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="relative arch-card p-5 overflow-hidden">
                      <span className="absolute top-2.5 right-3.5 font-editorial text-2xl text-canvas-mist select-none">
                        01
                      </span>
                      <div className="arch-spec-label">Confirmed Completion</div>
                      <div className="text-3xl font-bold font-mono text-navy mt-2 tabular-nums">
                        {summary.completed_confirmed_milestones}
                        <span className="text-lg text-navy-muted font-normal">/{summary.total_milestones}</span>
                      </div>
                      <div className="mt-3 h-1.5 bg-canvas-mist rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-600 rounded-full transition-all" style={{ width: `${completedPct}%` }} />
                      </div>
                      <div className="text-[11px] text-rose-700 mt-2 font-medium font-mono">
                        {summary.delayed_milestones} delayed · {summary.at_risk_milestones} at risk
                      </div>
                    </div>

                    <div className="relative arch-card p-5 overflow-hidden">
                      <span className="absolute top-2.5 right-3.5 font-editorial text-2xl text-canvas-mist select-none">
                        02
                      </span>
                      <div className="arch-spec-label">Pending Review</div>
                      <div className="text-3xl font-bold font-mono text-cobalt mt-2 tabular-nums">
                        {summary.pending_review_findings}
                      </div>
                      <div className="mt-3 h-[1px] bg-canvas-line" />
                      <div className="text-[11px] text-navy-muted mt-2 font-mono">
                        <strong className="text-navy">{summary.confirmed_findings}</strong> confirmed findings
                      </div>
                    </div>

                    <div className="relative arch-card p-5 overflow-hidden">
                      <span className="absolute top-2.5 right-3.5 font-editorial text-2xl text-canvas-mist select-none">
                        03
                      </span>
                      <div className="arch-spec-label">High / Critical Risks</div>
                      <div className="text-3xl font-bold font-mono text-rose-700 mt-2 tabular-nums">
                        {summary.high_or_critical_risks}
                      </div>
                      <div className="mt-3 h-[1px] bg-canvas-line" />
                      <div className="text-[11px] text-navy-muted mt-2 font-mono">
                        <strong className="text-navy">{summary.total_zones}</strong> active site zones
                      </div>
                    </div>

                    <div className="relative arch-card p-5 overflow-hidden">
                      <span className="absolute top-2.5 right-3.5 font-editorial text-2xl text-canvas-mist select-none">
                        04
                      </span>
                      <div className="arch-spec-label">BOQ Material Shortages</div>
                      <div className="text-3xl font-bold font-mono text-navy mt-2 tabular-nums">
                        {summary.material_shortages_count}
                      </div>
                      <div className="mt-3 h-[1px] bg-canvas-line" />
                      <div className="text-[11px] text-navy-muted mt-2 font-mono">
                        <strong className="text-navy">{summary.total_evidence}</strong> evidence items
                      </div>
                    </div>
                  </div>

                  {/* Risks & Zones Two-Column Architectural Grid */}
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="arch-card p-6">
                      <div className="flex items-center justify-between mb-4 pb-3 border-b border-canvas-line">
                        <div>
                          <div className="arch-spec-label mb-0.5">Priority Findings</div>
                          <h2 className="font-display font-bold text-xl uppercase tracking-wide text-navy">
                            Top Risks &amp; Review Queue
                          </h2>
                        </div>
                        <button
                          onClick={() => setTab("review")}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-cobalt hover:text-cobalt-hover transition"
                        >
                          Open Queue <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </div>
                      {findings.length === 0 ? (
                        <p className="text-xs text-navy-muted py-6 text-center">No findings recorded yet.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {findings.slice(0, 4).map((f, i) => (
                            <div
                              key={f.id}
                              className="p-3.5 rounded-xl bg-canvas-soft/70 border border-canvas-line hover:border-cobalt/40 transition text-xs"
                            >
                              <div className="flex items-center justify-between gap-2 mb-1.5">
                                <div className="flex items-center gap-2 min-w-0">
                                  <span className="font-editorial text-base text-navy-muted shrink-0">
                                    {String(i + 1).padStart(2, "0")}
                                  </span>
                                  <span className="font-semibold text-navy truncate">{f.title}</span>
                                </div>
                                <span
                                  className={`uppercase font-mono text-[10px] font-semibold px-2 py-0.5 rounded border shrink-0 ${
                                    SEV_STYLE[f.severity] || "bg-white border-canvas-line text-navy-muted"
                                  }`}
                                >
                                  {f.severity}
                                </span>
                              </div>
                              <p className="text-navy-muted line-clamp-2 pl-6 leading-relaxed">{f.description}</p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="arch-card p-6 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-4 pb-3 border-b border-canvas-line">
                          <div>
                            <div className="arch-spec-label mb-0.5">Spatial Schedule</div>
                            <h2 className="font-display font-bold text-xl uppercase tracking-wide text-navy">
                              Site Zones ({zones.length})
                            </h2>
                          </div>
                          <button
                            onClick={() => setTab("settings")}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-cobalt hover:text-cobalt-hover transition"
                          >
                            Manage <ArrowRight className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {zones.map((z) => (
                            <div
                              key={z.id}
                              className="p-3 rounded-xl border border-canvas-line bg-canvas-soft/60 hover:bg-white transition text-xs"
                            >
                              <div className="font-mono font-semibold text-cobalt text-[11px]">{z.code}</div>
                              <div className="text-navy font-medium truncate mt-0.5">{z.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>

                      {evidence.length > 0 && (
                        <div className="mt-5 pt-4 border-t border-canvas-line">
                          <div className="flex items-center justify-between mb-2.5">
                            <span className="arch-spec-label">Recent Evidence</span>
                            <button
                              onClick={() => setTab("evidence")}
                              className="text-[11px] font-semibold text-cobalt hover:underline"
                            >
                              View all ({evidence.length})
                            </button>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {evidence.slice(0, 3).map((ev) => (
                              <button
                                key={ev.id}
                                onClick={() => setInspectEvidenceId(ev.id)}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-canvas-line bg-canvas-soft hover:border-cobalt/50 text-[11px] text-navy font-medium transition max-w-full"
                              >
                                <Eye className="h-3 w-3 text-cobalt shrink-0" />
                                <span className="truncate max-w-[160px]">{ev.filename}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {tab === "diary" && (
                <SiteDiaryPanel projectId={projectId} observations={observations} zones={zones} onRefresh={loadAll} />
              )}

              {tab === "evidence" && (
                <EvidencePanel
                  projectId={projectId}
                  zones={zones}
                  evidence={evidence}
                  onRefresh={loadAll}
                  onInspect={(id) => setInspectEvidenceId(id)}
                  onRunStarted={async (runId) => {
                    await loadAll();
                    await handleSelectRun(runId);
                    setTab("agents");
                  }}
                />
              )}

              {tab === "review" && (
                <ReviewPanel
                  findings={findings}
                  zones={zones}
                  onRefresh={loadAll}
                  onInspectEvidence={(id) => setInspectEvidenceId(id)}
                />
              )}

              {tab === "progress" && (
                <ProgressPanel
                  projectId={projectId}
                  milestones={milestones}
                  zones={zones}
                  evidence={evidence}
                  onRefresh={loadAll}
                />
              )}

              {tab === "risks" && (
                <ReviewPanel
                  findings={findings.filter((f) => ["risk", "safety", "quality"].includes(f.finding_type))}
                  zones={zones}
                  onRefresh={loadAll}
                  onInspectEvidence={(id) => setInspectEvidenceId(id)}
                />
              )}

              {tab === "materials" && <MaterialsPanel projectId={projectId} materials={materials} onRefresh={loadAll} />}

              {tab === "knowledge" && (
                <KnowledgePanel projectId={projectId} documents={documents} zones={zones} onRefresh={loadAll} />
              )}

              {tab === "reports" && <ReportsPanel projectId={projectId} reports={reports} onRefresh={loadAll} />}

              {tab === "agents" && (
                <AgentActivityPanel
                  runs={runs}
                  selectedRunId={selectedRunId}
                  selectedRunSteps={selectedRunSteps}
                  usage={usage}
                  onSelectRun={handleSelectRun}
                />
              )}

              {tab === "settings" && (
                <div className="arch-card p-6 max-w-2xl space-y-5">
                  <div>
                    <div className="arch-spec-label mb-0.5">Spatial Hierarchy</div>
                    <h2 className="font-display font-bold text-2xl uppercase tracking-wide text-navy">
                      Project Zones &amp; Settings
                    </h2>
                  </div>
                  <form onSubmit={handleAddZone} className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      value={newZoneCode}
                      onChange={(e) => setNewZoneCode(e.target.value)}
                      placeholder="CODE (e.g. TA-F3-E)"
                      className="px-3.5 py-2.5 arch-input text-xs font-mono sm:w-44 uppercase"
                    />
                    <input
                      value={newZoneName}
                      onChange={(e) => setNewZoneName(e.target.value)}
                      placeholder="Zone Name (e.g. Tower A / Floor 3 / East)"
                      className="px-3.5 py-2.5 arch-input text-xs flex-1"
                    />
                    <button
                      type="submit"
                      className="px-5 py-2.5 rounded-full arch-btn-cobalt text-[11px] uppercase tracking-[0.1em] shrink-0"
                    >
                      Add Zone
                    </button>
                  </form>
                  <div className="border-t border-canvas-line divide-y divide-canvas-line text-xs">
                    {zones.map((z, i) => (
                      <div key={z.id} className="py-3 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <span className="font-editorial text-lg text-navy-muted w-6">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className="font-mono font-semibold text-cobalt">{z.code}</span>
                        </div>
                        <span className="text-navy font-medium text-right">{z.name}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <EvidenceInspectorModal evidenceId={inspectEvidenceId} onClose={() => setInspectEvidenceId(null)} />
    </div>
  );
}
