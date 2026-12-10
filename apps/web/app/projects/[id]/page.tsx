"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  Activity,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  CheckSquare,
  ClipboardList,
  FileBarChart2,
  Layers,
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
    items: Array<{ key: TabKey; label: string; icon: React.ComponentType<{ className?: string }>; badge?: number }>;
  }> = [
    {
      group: "Operations",
      items: [
        { key: "overview", label: "Overview", icon: Layers },
        { key: "diary", label: "Site Diary", icon: ClipboardList },
        { key: "progress", label: "Progress & Schedule", icon: Activity },
        { key: "risks", label: "Risk Register", icon: AlertTriangle, badge: summary?.high_or_critical_risks },
        { key: "materials", label: "Materials & BOQ", icon: Package },
      ],
    },
    {
      group: "Evidence & Review",
      items: [
        { key: "evidence", label: "Evidence Center", icon: UploadCloud },
        { key: "review", label: "Review Queue", icon: CheckSquare, badge: summary?.pending_review_findings },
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

  const SidebarContent = (
    <div className="flex flex-col h-full">
      <div className="px-4 py-4 border-b border-zinc-800 space-y-3">
        <div className="flex items-center justify-between">
          <Link href="/">
            <BrandLogo size="sm" />
          </Link>
        </div>
        <div className="pt-1 border-t border-zinc-800/80">
          <Link href="/" className="inline-flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white mb-1">
            <ArrowLeft className="h-3 w-3" /> All Projects
          </Link>
          <div className="text-xs font-semibold text-white truncate">{project?.name || "Loading..."}</div>
          {project?.code && <div className="text-[11px] font-mono text-zinc-400">{project.code}</div>}
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navGroups.map((grp) => (
          <div key={grp.group}>
            <div className="px-2.5 mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-zinc-500">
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
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-medium transition ${
                      active
                        ? "bg-zinc-800 text-white"
                        : "text-zinc-400 hover:text-zinc-100 hover:bg-zinc-900"
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon className={`h-4 w-4 ${active ? "text-amber-400" : "text-zinc-500"}`} />
                      {item.label}
                    </span>
                    {item.badge !== undefined && item.badge > 0 && (
                      <span className="font-mono text-[10px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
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

      <div className="p-4 border-t border-zinc-800 text-[11px] text-zinc-500">
        Advisory intelligence only. Human review required for sign-off.
      </div>
    </div>
  );

  const completedPct =
    summary && summary.total_milestones > 0
      ? Math.round((summary.completed_confirmed_milestones / summary.total_milestones) * 100)
      : 0;

  return (
    <div className="min-h-screen flex bg-[#F7F8FA]">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 bg-zinc-950 text-zinc-100 shrink-0 sticky top-0 h-screen">
        {SidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 bg-zinc-950 text-zinc-100 h-full">{SidebarContent}</div>
          <div className="flex-1 bg-zinc-950/60" onClick={() => setMobileNavOpen(false)} />
        </div>
      )}

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-white border-b border-zinc-200 px-4 sm:px-6 flex items-center justify-between sticky top-0 z-30">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileNavOpen(true)}
              className="lg:hidden p-1.5 rounded-md border border-zinc-200 text-zinc-700"
            >
              <Menu className="h-4 w-4" />
            </button>
            <h1 className="text-sm font-semibold text-zinc-900 capitalize">
              {navGroups.flatMap((g) => g.items).find((i) => i.key === tab)?.label || tab}
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setTab("evidence")}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-zinc-300 bg-white hover:bg-zinc-50 text-xs font-medium text-zinc-800"
            >
              <UploadCloud className="h-3.5 w-3.5 text-amber-600" />
              Upload Evidence
            </button>
            <button
              onClick={() => setTab("reports")}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-xs font-medium text-white"
            >
              <FileBarChart2 className="h-3.5 w-3.5" />
              Export PDF
            </button>
          </div>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
          {error && (
            <div className="mb-4 p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700 flex justify-between items-center">
              <span>{error}</span>
              <button onClick={() => setError(null)}>
                <X className="h-4 w-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="space-y-4">
              <div className="h-28 bg-white rounded-xl border border-zinc-200 animate-pulse" />
              <div className="h-64 bg-white rounded-xl border border-zinc-200 animate-pulse" />
            </div>
          ) : (
            <>
              {tab === "overview" && summary && (
                <div className="space-y-6">
                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-white border border-zinc-200 rounded-xl p-4">
                      <div className="text-xs text-zinc-500">Confirmed Completion</div>
                      <div className="text-2xl font-bold font-mono text-zinc-900 mt-1">
                        {summary.completed_confirmed_milestones}/{summary.total_milestones}
                      </div>
                      <div className="mt-2 h-1.5 bg-zinc-100 rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-600 rounded-full" style={{ width: `${completedPct}%` }} />
                      </div>
                      <div className="text-[11px] text-red-600 mt-1.5 font-medium">
                        {summary.delayed_milestones} delayed • {summary.at_risk_milestones} at risk
                      </div>
                    </div>

                    <div className="bg-white border border-zinc-200 rounded-lg p-4">
                      <div className="text-xs text-zinc-500">Pending Review</div>
                      <div className="text-2xl font-bold font-mono text-amber-600 mt-1">
                        {summary.pending_review_findings}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-2">
                        {summary.confirmed_findings} confirmed
                      </div>
                    </div>

                    <div className="bg-white border border-zinc-200 rounded-xl p-4">
                      <div className="text-xs text-zinc-500">High / Critical Risks</div>
                      <div className="text-2xl font-bold font-mono text-red-600 mt-1">
                        {summary.high_or_critical_risks}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-2">{summary.total_zones} site zones</div>
                    </div>

                    <div className="bg-white border border-zinc-200 rounded-xl p-4">
                      <div className="text-xs text-zinc-500">BOQ Material Shortages</div>
                      <div className="text-2xl font-bold font-mono text-zinc-900 mt-1">
                        {summary.material_shortages_count}
                      </div>
                      <div className="text-[11px] text-zinc-500 mt-2">{summary.total_evidence} evidence items</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-zinc-200 rounded-xl p-5">
                      <div className="flex items-center justify-between mb-3">
                        <h2 className="text-sm font-semibold text-zinc-900">Top Risks & Review Queue</h2>
                        <button onClick={() => setTab("review")} className="text-xs text-amber-700 font-semibold hover:underline">
                          Open Queue →
                        </button>
                      </div>
                      <div className="space-y-2.5">
                        {findings.slice(0, 4).map((f) => (
                          <div key={f.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200 text-xs">
                            <div className="flex items-center justify-between gap-2 mb-1">
                              <span className="font-semibold text-zinc-900 truncate">{f.title}</span>
                              <span className="uppercase font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-zinc-200 shrink-0">
                                {f.severity}
                              </span>
                            </div>
                            <p className="text-zinc-600 line-clamp-2">{f.description}</p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="bg-white border border-zinc-200 rounded-xl p-5 flex flex-col justify-between">
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <h2 className="text-sm font-semibold text-zinc-900">Site Zones ({zones.length})</h2>
                          <button onClick={() => setTab("settings")} className="text-xs text-amber-700 font-semibold hover:underline">
                            Manage →
                          </button>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {zones.map((z) => (
                            <div key={z.id} className="p-2.5 rounded-lg border border-zinc-200 text-xs bg-zinc-50/50">
                              <div className="font-mono font-semibold text-zinc-900">{z.code}</div>
                              <div className="text-zinc-600 truncate">{z.name}</div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="mt-4 pt-3 border-t border-zinc-100 flex items-center justify-between text-xs">
                        <span className="text-zinc-500">
                          Latest Analysis:{" "}
                          <strong className="font-mono text-zinc-800">{summary.latest_agent_run_status || "none"}</strong>
                        </span>
                        <button
                          onClick={() => setTab("evidence")}
                          className="inline-flex items-center gap-1 text-amber-700 font-semibold hover:underline"
                        >
                          <Play className="h-3 w-3" /> Analyze Evidence
                        </button>
                      </div>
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
                <div className="bg-white border border-zinc-200 rounded-xl p-6 max-w-xl space-y-4">
                  <h2 className="text-base font-semibold text-zinc-900">Project Zones & Settings</h2>
                  <form onSubmit={handleAddZone} className="flex gap-2">
                    <input
                      value={newZoneCode}
                      onChange={(e) => setNewZoneCode(e.target.value)}
                      placeholder="Zone Code (e.g. TA-F3-E)"
                      className="px-3 py-2 border border-zinc-300 rounded-lg text-xs font-mono w-40"
                    />
                    <input
                      value={newZoneName}
                      onChange={(e) => setNewZoneName(e.target.value)}
                      placeholder="Zone Name (e.g. Tower A / Floor 3 / East)"
                      className="px-3 py-2 border border-zinc-300 rounded-lg text-xs flex-1"
                    />
                    <button type="submit" className="px-4 py-2 bg-zinc-900 text-white text-xs font-semibold rounded-lg">
                      Add Zone
                    </button>
                  </form>
                  <div className="divide-y divide-zinc-100 text-xs">
                    {zones.map((z) => (
                      <div key={z.id} className="py-2.5 flex justify-between">
                        <span className="font-mono font-semibold text-zinc-900">{z.code}</span>
                        <span className="text-zinc-600">{z.name}</span>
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
