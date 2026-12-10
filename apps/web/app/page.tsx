"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  Building2,
  Calendar,
  Camera,
  ClipboardCheck,
  FileBarChart2,
  LogOut,
  MapPin,
  Plus,
  Search,
  X,
} from "lucide-react";
import { BrandHeroTitle, BrandLogo } from "@/components/BrandWordmark";
import { apiFetch, clearTokens, getToken, setTokens } from "@/lib/api";

interface Project {
  id: string;
  name: string;
  code: string;
  location_text: string | null;
  description: string | null;
  start_date: string | null;
  target_end_date: string | null;
  status: string;
  zones_count: number;
  milestones_count: number;
  open_risks_count: number;
}

interface UserMe {
  id: string;
  name: string;
  email: string;
  role: string;
}

export default function HomePage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [showLandingPreview, setShowLandingPreview] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);

  const [user, setUser] = useState<UserMe | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showWizard, setShowWizard] = useState(false);

  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [locationText, setLocationText] = useState("");
  const [siteName, setSiteName] = useState("Main Site");
  const [zonesText, setZonesText] = useState("TA-F1: Tower A / Floor 1\nTA-F2: Tower A / Floor 2");
  const [creating, setCreating] = useState(false);

  async function loadPortfolio() {
    setLoading(true);
    setError(null);
    try {
      const [me, projs] = await Promise.all([
        apiFetch<UserMe>("/auth/me"),
        apiFetch<Project[]>("/projects"),
      ]);
      setUser(me);
      setProjects(projs);
      setAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load projects");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const token = getToken();
    if (!token) {
      setAuthed(false);
      return;
    }
    setAuthed(true);
    loadPortfolio();
  }, []);

  async function handleInstantDemo() {
    setDemoLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ access_token: string; refresh_token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "pm@sitesense.demo", password: "SiteSenseDemo!2026" }),
      });
      setTokens(res.access_token, res.refresh_token);
      setShowLandingPreview(false);
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not open workspace");
    } finally {
      setDemoLoading(false);
    }
  }

  async function handleCreateProject(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await apiFetch<Project>("/projects", {
        method: "POST",
        body: JSON.stringify({
          name,
          code,
          location_text: locationText || null,
          site_name: siteName,
        }),
      });
      const lines = zonesText
        .split("\n")
        .map((l) => l.trim())
        .filter(Boolean);
      for (const line of lines) {
        const [zcode, ...rest] = line.split(":");
        const zname = rest.join(":").trim() || zcode.trim();
        await apiFetch(`/projects/${created.id}/zones`, {
          method: "POST",
          body: JSON.stringify({ code: zcode.trim(), name: zname }),
        });
      }
      setShowWizard(false);
      setName("");
      setCode("");
      setLocationText("");
      await loadPortfolio();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create project");
    } finally {
      setCreating(false);
    }
  }

  function handleLogout() {
    clearTokens();
    setAuthed(false);
    setUser(null);
    setProjects([]);
  }

  if (authed === false || showLandingPreview) {
    return (
      <div className="min-h-screen bg-zinc-950 text-white flex flex-col">
        <section className="relative min-h-[85vh] flex flex-col justify-between overflow-hidden">
          <img
            src="/images/hero-cranes.jpg"
            alt="Construction tower cranes at sunset"
            className="absolute inset-0 h-full w-full object-cover object-center"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-zinc-950/70 via-zinc-950/35 to-zinc-950/95" />

          <header className="relative z-10 max-w-7xl w-full mx-auto px-6 h-20 flex items-center justify-between">
            <BrandLogo size="sm" />

            <div className="flex items-center gap-3">
              {authed ? (
                <button
                  onClick={() => setShowLandingPreview(false)}
                  className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold transition"
                >
                  Return to Workspace
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="px-4 py-2 rounded-lg border border-white/25 bg-zinc-950/40 hover:bg-zinc-900/75 text-xs font-semibold text-white transition"
                  >
                    Sign In
                  </Link>
                  <button
                    onClick={handleInstantDemo}
                    disabled={demoLoading}
                    className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-xs font-semibold shadow-md transition disabled:opacity-60"
                  >
                    {demoLoading ? "Opening..." : "Open Workspace"}
                  </button>
                </>
              )}
            </div>
          </header>

          <div className="relative z-10 max-w-7xl w-full mx-auto px-6 py-20 md:py-28">
            <div className="max-w-3xl space-y-6">
              <BrandHeroTitle size="lg" />

              <p className="text-sm sm:text-base text-zinc-200 max-w-xl leading-relaxed drop-shadow-[0_2px_10px_rgba(0,0,0,0.65)]">
                Bring site photographs, field voice memos, drawings, and BOQ schedules into one disciplined{" "}
                <span className="font-serif-editorial italic text-amber-200">project workspace</span>—with verified
                progress tracking, risk scoring, and weekly executive reports.
              </p>

              {error && (
                <div className="p-3 rounded-lg bg-red-950/80 border border-red-400/40 text-xs text-red-200 max-w-md">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  onClick={handleInstantDemo}
                  disabled={demoLoading}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-amber-500 hover:bg-amber-400 text-zinc-950 text-sm font-semibold shadow-lg transition disabled:opacity-60"
                >
                  {demoLoading ? "Loading Riverside Complex..." : "Explore Riverside Complex"}
                  <ArrowRight className="h-4 w-4" />
                </button>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 px-5 py-3 rounded-lg border border-white/25 bg-zinc-950/50 hover:bg-zinc-900/75 text-sm font-semibold text-white transition"
                >
                  Sign In / Register
                </Link>
              </div>
            </div>
          </div>

          <div className="relative z-10 max-w-7xl w-full mx-auto px-6 pb-8 text-xs text-zinc-400 flex flex-wrap justify-between gap-2">
            <span>SiteSense Construction Operations Platform</span>
            <span>All observations require engineering review before project sign-off.</span>
          </div>
        </section>

        <section className="bg-zinc-950 border-t border-zinc-800/80 py-14">
          <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-3 gap-6">
            <div className="p-6 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <Camera className="h-5 w-5 text-amber-400 mb-3" />
              <h3 className="text-sm font-semibold text-white mb-1.5">
                Field Evidence <span className="font-serif-editorial italic font-normal text-amber-300">Capture</span>
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Organize daily site photos, voice updates, drawings, and specifications by building, floor, and zone.
              </p>
            </div>
            <div className="p-6 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <ClipboardCheck className="h-5 w-5 text-amber-400 mb-3" />
              <h3 className="text-sm font-semibold text-white mb-1.5">
                Schedule &amp; Risk <span className="font-serif-editorial italic font-normal text-amber-300">Control</span>
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Track baseline milestone variance, predecessor dependencies, and BOQ material shortages with full traceability.
              </p>
            </div>
            <div className="p-6 rounded-lg bg-zinc-900/50 border border-zinc-800">
              <FileBarChart2 className="h-5 w-5 text-amber-400 mb-3" />
              <h3 className="text-sm font-semibold text-white mb-1.5">
                Executive <span className="font-serif-editorial italic font-normal text-amber-300">Reporting</span>
              </h3>
              <p className="text-xs text-zinc-400 leading-relaxed">
                Compile confirmed site diary observations, schedule status, and open risks into weekly PDF reports.
              </p>
            </div>
          </div>
        </section>
      </div>
    );
  }

  const filtered = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="min-h-screen bg-[#F7F8FA]">
      <header className="bg-zinc-950 text-white border-b border-zinc-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <BrandLogo size="sm" />
            <span className="hidden sm:inline-block text-xs text-zinc-400 border-l border-zinc-800 pl-3">
              Project Portfolio
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={() => setShowLandingPreview(true)}
              className="px-2.5 py-1.5 rounded-lg border border-zinc-800 text-zinc-300 hover:text-white hover:bg-zinc-900 text-xs"
            >
              Overview Page
            </button>
            {user && (
              <div className="text-right hidden sm:block">
                <div className="font-medium text-zinc-100">{user.name}</div>
                <div className="text-[11px] text-zinc-400 capitalize">{user.role.replace(/_/g, " ")}</div>
              </div>
            )}
            <button
              onClick={handleLogout}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-200 font-medium"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-900">Active Projects</h1>
            <p className="text-xs text-zinc-500 mt-1">
              Select a project workspace to manage site evidence, schedules, materials, and reports.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter by name or code..."
                className="pl-8 pr-3 py-2 border border-zinc-300 rounded-lg text-xs bg-white w-56"
              />
            </div>
            <button
              onClick={() => setShowWizard(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-zinc-900 hover:bg-zinc-800 text-white text-xs font-semibold rounded-lg transition"
            >
              <Plus className="h-4 w-4" />
              New Project
            </button>
          </div>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
        )}

        {loading || authed === null ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-48 bg-white rounded-lg border border-zinc-200 animate-pulse p-6" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-zinc-200 rounded-lg p-12 text-center">
            <Building2 className="h-10 w-10 text-zinc-300 mx-auto mb-3" />
            <h2 className="text-base font-semibold text-zinc-900">No matching projects</h2>
            <p className="text-xs text-zinc-500 mt-1 mb-4">
              Create a new construction project with zones and a baseline schedule.
            </p>
            <button
              onClick={() => setShowWizard(true)}
              className="px-4 py-2 bg-zinc-900 text-white text-xs font-semibold rounded-lg"
            >
              Create Project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {filtered.map((p) => (
              <Link
                key={p.id}
                href={`/projects/${p.id}`}
                className="group bg-white border border-zinc-200 hover:border-zinc-400 rounded-lg p-5 transition flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded bg-zinc-100 text-zinc-800">
                      {p.code}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 capitalize">
                        {p.status}
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-zinc-300 group-hover:text-amber-600 transition" />
                    </div>
                  </div>
                  <h3 className="text-base font-bold text-zinc-900 group-hover:text-amber-700 transition">{p.name}</h3>
                  {p.location_text && (
                    <p className="text-xs text-zinc-500 flex items-center gap-1 mt-1">
                      <MapPin className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                      {p.location_text}
                    </p>
                  )}
                  {p.description && (
                    <p className="text-xs text-zinc-600 mt-3 line-clamp-2 leading-relaxed">{p.description}</p>
                  )}
                </div>

                <div className="mt-5 pt-3.5 border-t border-zinc-100 flex items-center justify-between text-xs text-zinc-600">
                  <div className="flex gap-3 font-mono text-[11px]">
                    <span>
                      <strong className="text-zinc-900">{p.zones_count}</strong> zones
                    </span>
                    <span>
                      <strong className="text-zinc-900">{p.milestones_count}</strong> milestones
                    </span>
                  </div>
                  {p.open_risks_count > 0 ? (
                    <span className="inline-flex items-center gap-1 text-red-700 font-semibold text-[11px]">
                      <AlertTriangle className="h-3.5 w-3.5" />
                      {p.open_risks_count} high risk
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-zinc-500 text-[11px] font-mono">
                      <Calendar className="h-3.5 w-3.5" />
                      {p.target_end_date || "Active"}
                    </span>
                  )}
                </div>
              </Link>
            ))}
          </div>
        )}
      </main>

      {showWizard && (
        <div className="fixed inset-0 z-50 bg-zinc-950/50 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-lg max-w-lg w-full p-6 shadow-2xl border border-zinc-200">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-base font-bold text-zinc-900">Create Project</h2>
              <button onClick={() => setShowWizard(false)} className="text-zinc-400 hover:text-zinc-700">
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Project Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Metro Station Concourse"
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Code</label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="MSC-01"
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Site Name</label>
                  <input
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Location</label>
                  <input
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    placeholder="Plot 22, North Sector"
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Initial Zones (one per line: CODE: Name)
                </label>
                <textarea
                  rows={3}
                  value={zonesText}
                  onChange={(e) => setZonesText(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowWizard(false)}
                  className="px-4 py-2 text-xs font-medium text-zinc-600 hover:bg-zinc-100 rounded-lg"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 text-xs font-semibold bg-zinc-900 text-white rounded-lg hover:bg-zinc-800 disabled:opacity-50"
                >
                  {creating ? "Creating..." : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
