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
  Layers,
  LogOut,
  MapPin,
  Plus,
  Search,
  ShieldCheck,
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

const PORTFOLIO_IMAGES = [
  "/images/arch-site-progress.jpg",
  "/images/arch-hero-white.jpg",
  "/images/arch-feature-interior.jpg",
];

function formatIndex(idx: number) {
  return String(idx + 1).padStart(2, "0");
}

export default function HomePage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [showLandingPreview, setShowLandingPreview] = useState(false);
  const [demoLoading, setDemoLoading] = useState(false);
  const [heroTab, setHeroTab] = useState<"operations" | "verification">("operations");

  const [user, setUser] = useState<UserMe | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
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

  /* =========================================================================
   * UNAUTHENTICATED EDITORIAL LANDING PAGE (ARCHII + ARCO SYNTHESIS)
   * ========================================================================= */
  if (authed === false || showLandingPreview) {
    return (
      <div className="min-h-screen bg-canvas text-navy flex flex-col">
        {/* Minimalist Architectural White Header */}
        <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-md border-b border-canvas-line">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 h-16 sm:h-[72px] flex items-center justify-between gap-4">
            <Link href="/" className="shrink-0">
              <BrandLogo size="sm" variant="light" />
            </Link>

            <nav className="hidden md:flex items-center gap-7 text-[11px] font-semibold uppercase tracking-[0.14em] text-navy-muted">
              <a href="#platform" className="hover:text-navy transition">
                Platform
              </a>
              <a href="#capabilities" className="hover:text-navy transition">
                Capabilities
              </a>
              <a href="#pipeline" className="hover:text-navy transition">
                Pipeline
              </a>
              <a href="#governance" className="hover:text-navy transition">
                Governance
              </a>
            </nav>

            <div className="flex items-center gap-3 shrink-0">
              {authed ? (
                <button
                  onClick={() => setShowLandingPreview(false)}
                  className="inline-flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.1em]"
                >
                  <span>Workspace</span>
                  <span className="h-7 w-7 rounded-full bg-cobalt flex items-center justify-center">
                    <ArrowRight className="h-3.5 w-3.5 text-white" />
                  </span>
                </button>
              ) : (
                <>
                  <Link
                    href="/login"
                    className="hidden sm:inline-flex items-center text-[11px] font-semibold uppercase tracking-[0.14em] text-navy hover:text-cobalt transition px-2 py-1"
                  >
                    Sign In
                  </Link>
                  <button
                    onClick={handleInstantDemo}
                    disabled={demoLoading}
                    className="inline-flex items-center gap-2 pl-4 pr-1.5 py-1.5 rounded-full arch-btn-obsidian text-[11px] uppercase tracking-[0.08em]"
                  >
                    <span>{demoLoading ? "Opening..." : "Explore Demo"}</span>
                    <span className="h-7 w-7 rounded-full bg-cobalt flex items-center justify-center">
                      <ArrowUpRight className="h-3.5 w-3.5 text-white" />
                    </span>
                  </button>
                </>
              )}
            </div>
          </div>
        </header>

        {/* ARCHII-Style Crisp White Hero with Architectural Geometry */}
        <section className="relative bg-white overflow-x-clip">
          <div className="relative max-w-7xl mx-auto px-5 sm:px-8 pt-10 sm:pt-14 pb-20 lg:pb-24">
            {/* Right-aligned geometric white architecture fading smoothly to pure white */}
            <div className="pointer-events-none absolute inset-y-0 right-0 w-full lg:w-[68%] overflow-hidden">
              <img
                src="/images/arch-hero-white.jpg"
                alt="Angular white concrete and glass architectural structure"
                className="h-full w-full object-cover object-right opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-white via-white/80 to-transparent lg:via-white/35" />
              <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-white to-transparent" />
            </div>

            <div className="relative z-10 max-w-2xl space-y-6 pt-4 sm:pt-8">
              <BrandHeroTitle size="lg" variant="light" />

              <p className="text-sm sm:text-[15px] text-navy-muted max-w-lg leading-relaxed">
                Convert site photographs, field voice memos, engineering drawings, BOQs, and baseline schedules into
                evidence-backed progress insights, explainable risk scores, and audit-ready PDF deliverables—governed by{" "}
                <span className="font-editorial italic text-[1.15em] text-navy font-medium">
                  human engineering review.
                </span>
              </p>

              {error && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800 max-w-md">
                  {error}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  onClick={handleInstantDemo}
                  disabled={demoLoading}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full arch-btn-obsidian text-xs uppercase tracking-[0.1em]"
                >
                  {demoLoading ? "Loading Workspace..." : "Explore Riverside Complex"}
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
                <Link
                  href="/login"
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-full arch-btn-outline text-xs uppercase tracking-[0.1em]"
                >
                  Sign In / Register
                </Link>
              </div>
            </div>

            {/* ARCHII Signature Floating Quick-Launch Bar */}
            <div className="relative z-20 mt-12 lg:mt-16 max-w-5xl">
              <div className="inline-flex bg-white border border-b-0 border-canvas-line rounded-t-lg overflow-hidden">
                <button
                  type="button"
                  onClick={() => setHeroTab("operations")}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                    heroTab === "operations"
                      ? "bg-white text-cobalt border-b-2 border-cobalt"
                      : "bg-canvas-soft text-navy-muted hover:text-navy"
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Operations
                </button>
                <button
                  type="button"
                  onClick={() => setHeroTab("verification")}
                  className={`inline-flex items-center gap-2 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                    heroTab === "verification"
                      ? "bg-white text-cobalt border-b-2 border-cobalt"
                      : "bg-canvas-soft text-navy-muted hover:text-navy"
                  }`}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Verification
                </button>
              </div>

              <div className="bg-white border border-canvas-line rounded-b-xl rounded-tr-xl shadow-floating grid grid-cols-1 md:grid-cols-12 items-stretch overflow-hidden">
                <div className="md:col-span-9 grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-canvas-line">
                  <div className="px-5 py-4">
                    <div className="arch-spec-label mb-1">
                      {heroTab === "operations" ? "Active Demo Project" : "Provenance Layer"}
                    </div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                      <MapPin className="h-3.5 w-3.5 text-cobalt shrink-0" />
                      <span className="truncate">
                        {heroTab === "operations" ? "Riverside Complex" : "SHA-256 Evidence IDs"}
                      </span>
                    </div>
                  </div>
                  <div className="px-5 py-4">
                    <div className="arch-spec-label mb-1">
                      {heroTab === "operations" ? "Input Modalities" : "Quantitative Core"}
                    </div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                      <Layers className="h-3.5 w-3.5 text-cobalt shrink-0" />
                      <span className="truncate">
                        {heroTab === "operations" ? "Photos · Audio · BOQ" : "Schedule & BOQ Math"}
                      </span>
                    </div>
                  </div>
                  <div className="px-5 py-4">
                    <div className="arch-spec-label mb-1">
                      {heroTab === "operations" ? "Risk Scoring" : "Approval Policy"}
                    </div>
                    <div className="flex items-center gap-2 text-sm font-semibold text-navy">
                      <ClipboardCheck className="h-3.5 w-3.5 text-cobalt shrink-0" />
                      <span className="truncate font-mono">
                        {heroTab === "operations" ? "0–100 Explainable" : "Human Sign-Off Gate"}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={handleInstantDemo}
                  disabled={demoLoading}
                  className="md:col-span-3 arch-btn-cobalt px-6 py-4 text-xs uppercase tracking-[0.14em] flex items-center justify-center gap-2"
                >
                  {demoLoading ? "Opening..." : "Open Workspace"}
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Arco-Style Chamfered Architectural Showcase Frame */}
        <section id="platform" className="bg-white pb-20 sm:pb-24">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="relative">
              {/* Editorial marker aligned near the top-right chamfer notch */}
              <div className="hidden md:flex items-center justify-end gap-3 mb-2 pr-2">
                <span className="arch-spec-label">Platform Overview</span>
                <span className="font-mono text-[11px] font-semibold text-cobalt">REV / 2026</span>
              </div>

              <div className="relative rounded-2xl overflow-hidden arch-chamfer-frame bg-obsidian shadow-floating">
                <img
                  src="/images/arch-feature-interior.jpg"
                  alt="Warm concrete and timber architectural pavilion interior"
                  className="w-full h-[320px] sm:h-[440px] lg:h-[520px] object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-obsidian/55 via-obsidian/10 to-transparent" />

                {/* Arco signature matte obsidian floating callout */}
                <div className="absolute bottom-5 left-5 sm:top-10 sm:bottom-auto sm:left-8 max-w-xs sm:max-w-[290px] bg-obsidian/90 backdrop-blur-sm text-white p-5 rounded-xl border border-white/10">
                  <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-cobalt-border mb-2">
                    Evidence-First Architecture
                  </div>
                  <p className="text-xs sm:text-[13px] leading-relaxed text-zinc-200">
                    Reconcile what was planned against what happened on site—with exact file hashes, page coordinates,
                    and deterministic risk scoring before every sign-off.
                  </p>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-3.5 mt-9">
              <button
                onClick={handleInstantDemo}
                disabled={demoLoading}
                className="px-7 py-3 rounded-full arch-btn-obsidian text-xs uppercase tracking-[0.1em]"
              >
                Get Started
              </button>
              <Link
                href="/login"
                className="px-7 py-3 rounded-full arch-btn-outline text-xs uppercase tracking-[0.1em]"
              >
                Sign In to Team
              </Link>
            </div>
          </div>
        </section>

        {/* Selected Capabilities — Arco Numbered Notches (01, 02, 03) */}
        <section id="capabilities" className="bg-white border-t border-canvas-line py-20 sm:py-24">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 mb-12">
              <div>
                <div className="arch-kicker mb-2">Selected Modules</div>
                <h2 className="text-4xl sm:text-5xl lg:text-6xl uppercase leading-[0.94] text-navy">
                  <span className="font-display font-bold block">CORE</span>
                  <span className="font-editorial font-light italic tracking-[0.04em] block">
                    CAPABILITIES
                  </span>
                </h2>
              </div>
              <div className="max-w-sm space-y-4">
                <p className="text-xs sm:text-[13px] text-navy-muted leading-relaxed">
                  Disciplined construction workflows designed to convert fragmented daily updates into structured,
                  auditable engineering records.
                </p>
                {/* Segmented architectural indicator bar */}
                <div className="flex items-center gap-1.5">
                  <span className="h-[2px] flex-1 bg-navy" />
                  <span className="h-[2px] w-8 bg-cobalt" />
                  <span className="h-[2px] w-4 bg-canvas-line" />
                  <span className="h-[2px] w-4 bg-canvas-line" />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6 lg:gap-7">
              {[
                {
                  idx: "01",
                  image: "/images/arch-site-progress.jpg",
                  tag: "INGESTION",
                  title: "Field Evidence Capture",
                  subtitle: "Photos · Voice Notes · Drawings",
                  desc: "Organize daily site photographs, WAV/MP3 memos, videos, and specification PDFs by building, floor, and zone with SHA-256 deduplication.",
                  icon: Camera,
                },
                {
                  idx: "02",
                  image: "/images/arch-hero-white.jpg",
                  tag: "MATH ENGINE",
                  title: "Schedule & Risk Control",
                  subtitle: "Variance · BOQ Stock · 0–100 Score",
                  desc: "Deterministic Python calculations track baseline variance, dependency cycles, and material shortages with transparent factor breakdowns.",
                  icon: ClipboardCheck,
                },
                {
                  idx: "03",
                  image: "/images/arch-feature-interior.jpg",
                  tag: "DELIVERABLES",
                  title: "Executive PDF Reporting",
                  subtitle: "Site Diary · Open Risks · Audit Trail",
                  desc: "Compile human-confirmed observations, progress status, and open findings into structured weekly ReportLab PDF deliverables.",
                  icon: FileBarChart2,
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <article key={card.idx} className="group flex flex-col">
                    <div className="relative rounded-2xl overflow-hidden bg-canvas-soft border border-canvas-line">
                      <img
                        src={card.image}
                        alt={card.title}
                        className="h-60 w-full object-cover group-hover:scale-[1.03] transition-transform duration-500"
                      />
                      {/* Arco Signature Numbered Corner Notch */}
                      <div className="absolute top-0 right-0 bg-white rounded-bl-2xl pl-4 pb-2 pt-1 pr-2">
                        <span className="font-editorial text-3xl sm:text-4xl leading-none font-normal text-navy">
                          {card.idx}
                        </span>
                      </div>
                      <div className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-obsidian/90 text-white text-[10px] font-mono uppercase tracking-[0.14em]">
                        <Icon className="h-3 w-3 text-cobalt-border" />
                        {card.tag}
                      </div>
                    </div>

                    <div className="pt-4 space-y-1.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <h3 className="font-display text-xl font-bold text-navy uppercase tracking-wide">
                          {card.title}
                        </h3>
                        <span className="arch-spec-label text-cobalt shrink-0">Active</span>
                      </div>
                      <p className="text-[11px] font-mono text-navy-muted">{card.subtitle}</p>
                      <p className="text-xs text-navy-muted leading-relaxed pt-1">{card.desc}</p>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Arco-Style Obsidian Matte Black Pipeline Showcase */}
        <section id="pipeline" className="bg-obsidian text-white arch-grid-dark py-20 sm:py-28">
          <div className="max-w-7xl mx-auto px-5 sm:px-8">
            <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6 mb-14">
              <h2 className="text-4xl sm:text-6xl lg:text-[64px] uppercase leading-[0.94]">
                <span className="font-display font-bold tracking-[0.01em]">MULTIMODAL </span>
                <span className="font-editorial font-light italic text-zinc-200 tracking-[0.04em]">
                  LANGGRAPH
                </span>
                <br />
                <span className="font-editorial font-light tracking-[0.05em] text-zinc-300">
                  INTELLIGENCE{" "}
                </span>
                <span className="font-display font-bold text-cobalt">PIPELINE</span>
              </h2>
              <p className="text-xs sm:text-sm text-zinc-400 max-w-md leading-relaxed">
                A modality-aware supervisor routes each upload only through the required nodes—writing full{" "}
                <span className="font-mono text-zinc-200">AgentStep</span> traces with latency, model IDs, and bounded
                validation repair.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              {[
                {
                  name: "Vision & Audio Intake",
                  image: "/images/arch-site-progress.jpg",
                  spec: [
                    { label: "Engine", value: "Gemini 2.5 Flash" },
                    { label: "Input", value: "JPG · WAV · MP4" },
                    { label: "Output", value: "Structured JSON" },
                  ],
                },
                {
                  name: "Hybrid Knowledge RAG",
                  image: "/images/arch-blueprint-vision.jpg",
                  spec: [
                    { label: "Embedding", value: "gemini-embed-001" },
                    { label: "Search", value: "Cosine + Lexical" },
                    { label: "Control", value: "Revision Gate" },
                  ],
                },
                {
                  name: "Deterministic Math Core",
                  image: "/images/arch-feature-interior.jpg",
                  spec: [
                    { label: "Variance", value: "Actual vs Plan" },
                    { label: "Inventory", value: "BOQ Formula" },
                    { label: "Risk Rubric", value: "0–100 Score" },
                  ],
                },
              ].map((mod) => (
                <div key={mod.name} className="group flex flex-col">
                  <div className="relative h-72 sm:h-80 rounded-2xl overflow-hidden border border-obsidian-border bg-obsidian-card">
                    <img
                      src={mod.image}
                      alt={mod.name}
                      className="h-full w-full object-cover opacity-70 group-hover:opacity-90 group-hover:scale-[1.03] transition-all duration-500"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/25 to-transparent" />
                    <div className="absolute bottom-4 inset-x-4 flex justify-center">
                      <span className="px-5 py-2 rounded-full bg-obsidian/95 border border-white/15 text-xs font-semibold tracking-wide text-white shadow-lg">
                        {mod.name}
                      </span>
                    </div>
                  </div>
                  {/* Arco Signature Micro-Spec Metadata Strip */}
                  <div className="grid grid-cols-3 gap-2 pt-4 px-1 border-t border-obsidian-border/80 mt-4">
                    {mod.spec.map((s) => (
                      <div key={s.label}>
                        <div className="text-[9px] font-semibold uppercase tracking-[0.14em] text-zinc-500">
                          {s.label}
                        </div>
                        <div className="text-[11px] font-mono font-medium text-zinc-200 mt-1 leading-tight">
                          {s.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* ARCHII Full-Width Architectural Governance Banner */}
        <section id="governance" className="relative overflow-hidden bg-navy-deep text-white">
          <img
            src="/images/arch-blueprint-vision.jpg"
            alt="Steel and glass architectural engineering complex"
            className="absolute inset-0 h-full w-full object-cover opacity-45"
          />
          <div className="absolute inset-0 bg-gradient-to-r from-obsidian/95 via-navy-deep/80 to-obsidian/70" />

          <div className="relative z-10 max-w-7xl mx-auto px-5 sm:px-8 py-20 sm:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-4">
              <div className="inline-flex items-center gap-2 text-[10px] font-mono uppercase tracking-[0.2em] text-cobalt-border">
                <span className="h-[1px] w-6 bg-cobalt" />
                Engineering Governance
              </div>
              <h2 className="text-4xl sm:text-5xl lg:text-6xl uppercase leading-[0.94]">
                <span className="font-display font-bold">BUILT FOR </span>
                <span className="font-editorial font-light italic text-zinc-200">
                  ACCOUNTABLE
                </span>
                <span className="font-display font-bold block">ENGINEERING</span>
              </h2>
            </div>

            <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
              {[
                {
                  n: "01",
                  title: "Evidence Provenance",
                  text: "Every AI finding links back to stored file IDs, hashes, and page coordinates.",
                },
                {
                  n: "02",
                  title: "Deterministic Math",
                  text: "Tested Python functions compute schedule variance, BOQ stock, and risk scores.",
                },
                {
                  n: "03",
                  title: "Human Sign-Off",
                  text: "AI stays pending review until authorized reviewers confirm or reject updates.",
                },
              ].map((b) => (
                <div
                  key={b.n}
                  className="p-4 rounded-xl bg-white/[0.06] backdrop-blur-sm border border-white/15 space-y-2"
                >
                  <span className="font-editorial text-2xl text-cobalt-border">{b.n}</span>
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">{b.title}</h3>
                  <p className="text-[11px] text-zinc-300 leading-relaxed">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Minimalist Off-White Footer (ARCHII Office Section Tone) */}
        <footer className="bg-canvas-soft border-t border-canvas-line py-12">
          <div className="max-w-7xl mx-auto px-5 sm:px-8 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 space-y-3">
              <BrandLogo size="sm" variant="light" />
              <p className="text-xs text-navy-muted max-w-sm leading-relaxed">
                Advisory construction operations platform. SiteSense is not a certified structural inspection or
                autonomous approval system.
              </p>
            </div>
            <div className="md:col-span-3 space-y-2">
              <div className="arch-spec-label mb-2">Workspace</div>
              <div className="flex flex-col gap-1.5 text-xs text-navy-muted">
                <a href="#platform" className="hover:text-cobalt transition">
                  Platform Overview
                </a>
                <a href="#capabilities" className="hover:text-cobalt transition">
                  Core Capabilities
                </a>
                <a href="#pipeline" className="hover:text-cobalt transition">
                  LangGraph Pipeline
                </a>
                <Link href="/login" className="hover:text-cobalt transition">
                  Sign In / Register
                </Link>
              </div>
            </div>
            <div className="md:col-span-4 space-y-2.5 bg-white border border-canvas-line rounded-xl p-4">
              <div className="arch-spec-label">Instant Demo Access</div>
              <div className="text-sm font-display font-bold text-navy uppercase tracking-wide">
                PM@SITESENSE.DEMO
              </div>
              <p className="text-[11px] text-navy-muted">
                Password: <code className="font-mono text-navy">SiteSenseDemo!2026</code>
              </p>
              <button
                onClick={handleInstantDemo}
                disabled={demoLoading}
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.1em] text-cobalt hover:text-cobalt-hover transition"
              >
                Open Riverside Complex <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="max-w-7xl mx-auto px-5 sm:px-8 mt-8 pt-6 border-t border-canvas-line flex flex-wrap justify-between gap-2 text-[11px] text-navy-muted">
            <span>SiteSense Multimodal Construction Intelligence</span>
            <span className="font-mono">Human engineering review required for all sign-offs</span>
          </div>
        </footer>
      </div>
    );
  }

  /* =========================================================================
   * AUTHENTICATED PROJECT PORTFOLIO DASHBOARD
   * ========================================================================= */
  const filtered = projects.filter((p) => {
    const matchesText =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      p.code.toLowerCase().includes(search.toLowerCase());
    const matchesStatus = statusFilter === "all" || p.status.toLowerCase() === statusFilter;
    return matchesText && matchesStatus;
  });

  const totalZones = projects.reduce((acc, p) => acc + p.zones_count, 0);
  const totalMilestones = projects.reduce((acc, p) => acc + p.milestones_count, 0);
  const totalHighRisks = projects.reduce((acc, p) => acc + p.open_risks_count, 0);

  return (
    <div className="min-h-screen bg-canvas-soft text-navy flex flex-col">
      {/* Crisp Architectural White Topbar */}
      <header className="sticky top-0 z-30 bg-white border-b border-canvas-line">
        <div className="max-w-7xl mx-auto px-4 sm:px-8 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <BrandLogo size="sm" variant="light" />
            <span className="hidden sm:inline-flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-navy-muted border-l border-canvas-line pl-4">
              Project Portfolio
            </span>
          </div>
          <div className="flex items-center gap-3 text-xs">
            <button
              onClick={() => setShowLandingPreview(true)}
              className="hidden sm:inline-flex px-3.5 py-1.5 rounded-full arch-btn-outline text-[11px] uppercase tracking-[0.08em]"
            >
              Overview
            </button>
            {user && (
              <div className="text-right hidden md:block pl-2 border-l border-canvas-line">
                <div className="font-semibold text-navy text-xs leading-tight">{user.name}</div>
                <div className="text-[10px] font-mono uppercase tracking-[0.08em] text-navy-muted">
                  {user.role.replace(/_/g, " ")}
                </div>
              </div>
            )}
            <button
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-obsidian hover:bg-obsidian-elevated text-white text-[11px] font-semibold uppercase tracking-[0.08em] transition"
            >
              <LogOut className="h-3.5 w-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-8 py-10 space-y-8">
        {/* Editorial Portfolio Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
          <div>
            <div className="arch-kicker mb-2">Workspace Directory</div>
            <h1 className="text-4xl sm:text-5xl uppercase leading-[0.95] text-navy">
              <span className="font-display font-bold">ACTIVE </span>
              <span className="font-editorial font-light italic tracking-[0.04em]">PROJECTS</span>
            </h1>
            <p className="text-xs sm:text-sm text-navy-muted mt-2 max-w-xl">
              Select a construction workspace to inspect site evidence, baseline schedules, BOQ material stock, and
              human-reviewed risk registers.
            </p>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 shrink-0">
            {[
              { label: "Projects", value: projects.length, accent: false },
              { label: "Zones", value: totalZones, accent: false },
              { label: "Milestones", value: totalMilestones, accent: false },
              { label: "High Risks", value: totalHighRisks, accent: totalHighRisks > 0 },
            ].map((stat) => (
              <div key={stat.label} className="bg-white border border-canvas-line rounded-xl px-4 py-3 min-w-[100px]">
                <div className="arch-spec-label">{stat.label}</div>
                <div
                  className={`text-2xl font-mono font-bold mt-0.5 tabular-nums ${
                    stat.accent ? "text-rose-700" : "text-navy"
                  }`}
                >
                  {stat.value}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ARCHII-Style Floating Filter & Action Bar */}
        <div className="bg-white border border-canvas-line rounded-xl shadow-floating grid grid-cols-1 md:grid-cols-12 items-stretch overflow-hidden">
          <div className="md:col-span-6 flex items-center gap-3 px-4 py-3 border-b md:border-b-0 md:border-r border-canvas-line">
            <Search className="h-4 w-4 text-cobalt shrink-0" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter projects by name or code..."
              className="w-full text-sm text-navy placeholder:text-[#7D8AA0] bg-transparent focus:outline-none"
            />
          </div>
          <div className="md:col-span-3 flex items-center px-4 py-3 border-b md:border-b-0 md:border-r border-canvas-line">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="w-full text-xs font-semibold uppercase tracking-[0.08em] text-navy bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="active">Active</option>
              <option value="planning">Planning</option>
              <option value="completed">Completed</option>
              <option value="on_hold">On Hold</option>
            </select>
          </div>
          <button
            onClick={() => setShowWizard(true)}
            className="md:col-span-3 arch-btn-cobalt px-6 py-3.5 text-xs uppercase tracking-[0.12em] inline-flex items-center justify-center gap-2"
          >
            <Plus className="h-4 w-4" />
            New Project
          </button>
        </div>

        {error && (
          <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800">{error}</div>
        )}

        {loading || authed === null ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-80 bg-white rounded-2xl border border-canvas-line animate-pulse" />
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="bg-white border border-canvas-line arch-grid-bg rounded-2xl p-14 text-center">
            <Building2 className="h-10 w-10 text-navy/30 mx-auto mb-3" />
            <h2 className="font-display font-bold text-2xl uppercase text-navy">No Matching Projects</h2>
            <p className="text-xs text-navy-muted mt-1 mb-5 max-w-sm mx-auto">
              Create a new construction workspace with initial site zones and a baseline schedule.
            </p>
            <button
              onClick={() => setShowWizard(true)}
              className="px-6 py-2.5 rounded-full arch-btn-obsidian text-xs uppercase tracking-[0.1em]"
            >
              Create Project
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {filtered.map((p, idx) => {
              const coverImg = PORTFOLIO_IMAGES[idx % PORTFOLIO_IMAGES.length];
              return (
                <Link
                  key={p.id}
                  href={`/projects/${p.id}`}
                  className="group bg-white border border-canvas-line hover:border-cobalt/60 rounded-2xl overflow-hidden shadow-card hover:shadow-floating transition-all duration-300 flex flex-col justify-between"
                >
                  <div>
                    <div className="relative h-44 overflow-hidden bg-canvas-mist">
                      <img
                        src={coverImg}
                        alt={p.name}
                        className="h-full w-full object-cover group-hover:scale-[1.04] transition-transform duration-500"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-obsidian/45 via-transparent to-transparent" />
                      {/* Arco Corner Index Notch */}
                      <div className="absolute top-0 right-0 bg-white rounded-bl-2xl pl-3.5 pb-1.5 pt-1 pr-2.5">
                        <span className="font-editorial text-2xl leading-none text-navy">{formatIndex(idx)}</span>
                      </div>
                      <span className="absolute top-3 left-3 text-[10px] font-mono font-semibold px-2.5 py-1 rounded-full bg-obsidian/90 text-white tracking-wider">
                        {p.code}
                      </span>
                      <span className="absolute bottom-3 left-3 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] px-2.5 py-1 rounded-full bg-white/95 text-emerald-800">
                        <span className="h-1.5 w-1.5 rounded-full bg-emerald-600" />
                        {p.status.replace(/_/g, " ")}
                      </span>
                      <div className="absolute bottom-3 right-3 h-8 w-8 rounded-full bg-white/95 group-hover:bg-cobalt text-navy group-hover:text-white flex items-center justify-center transition-colors">
                        <ArrowUpRight className="h-4 w-4" />
                      </div>
                    </div>

                    <div className="p-5">
                      <h3 className="font-display font-bold text-2xl uppercase tracking-wide text-navy group-hover:text-cobalt transition leading-tight">
                        {p.name}
                      </h3>
                      {p.location_text && (
                        <p className="text-xs text-navy-muted flex items-center gap-1.5 mt-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-cobalt" />
                          {p.location_text}
                        </p>
                      )}
                      {p.description && (
                        <p className="text-xs text-navy-muted mt-3 line-clamp-2 leading-relaxed">{p.description}</p>
                      )}
                    </div>
                  </div>

                  {/* Arco Micro-Spec Footer Strip */}
                  <div className="px-5 py-3.5 bg-canvas-soft/70 border-t border-canvas-line grid grid-cols-3 gap-2">
                    <div>
                      <div className="arch-spec-label">Zones</div>
                      <div className="arch-spec-value mt-0.5">{p.zones_count}</div>
                    </div>
                    <div>
                      <div className="arch-spec-label">Milestones</div>
                      <div className="arch-spec-value mt-0.5">{p.milestones_count}</div>
                    </div>
                    <div>
                      <div className="arch-spec-label">{p.open_risks_count > 0 ? "High Risk" : "Target"}</div>
                      {p.open_risks_count > 0 ? (
                        <div className="inline-flex items-center gap-1 text-xs font-mono font-bold text-rose-700 mt-0.5">
                          <AlertTriangle className="h-3 w-3" />
                          {p.open_risks_count}
                        </div>
                      ) : (
                        <div className="inline-flex items-center gap-1 text-[11px] font-mono font-medium text-navy mt-0.5">
                          <Calendar className="h-3 w-3 text-navy-muted" />
                          {p.target_end_date || "Active"}
                        </div>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </main>

      {/* Create Project Wizard Modal */}
      {showWizard && (
        <div className="fixed inset-0 z-50 bg-obsidian/65 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-floating border border-canvas-line overflow-hidden">
            <div className="px-6 py-4 bg-obsidian text-white flex items-center justify-between">
              <div>
                <div className="text-[10px] font-mono uppercase tracking-[0.18em] text-cobalt-border">
                  New Workspace
                </div>
                <h2 className="font-display font-bold text-xl uppercase tracking-wide">Create Project</h2>
              </div>
              <button
                onClick={() => setShowWizard(false)}
                className="p-1.5 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleCreateProject} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="arch-spec-label block mb-1.5">Project Name</label>
                  <input
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Metro Station Concourse"
                    className="w-full px-3 py-2 arch-input text-sm"
                  />
                </div>
                <div>
                  <label className="arch-spec-label block mb-1.5">Code</label>
                  <input
                    required
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="MSC-01"
                    className="w-full px-3 py-2 arch-input text-sm font-mono uppercase"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="arch-spec-label block mb-1.5">Site Name</label>
                  <input
                    required
                    value={siteName}
                    onChange={(e) => setSiteName(e.target.value)}
                    className="w-full px-3 py-2 arch-input text-sm"
                  />
                </div>
                <div>
                  <label className="arch-spec-label block mb-1.5">Location</label>
                  <input
                    value={locationText}
                    onChange={(e) => setLocationText(e.target.value)}
                    placeholder="Plot 22, North Sector"
                    className="w-full px-3 py-2 arch-input text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="arch-spec-label block mb-1.5">
                  Initial Zones (one per line: CODE: Name)
                </label>
                <textarea
                  rows={3}
                  value={zonesText}
                  onChange={(e) => setZonesText(e.target.value)}
                  className="w-full px-3 py-2 arch-input text-xs font-mono"
                />
              </div>
              <div className="flex justify-end gap-2.5 pt-2 border-t border-canvas-line">
                <button
                  type="button"
                  onClick={() => setShowWizard(false)}
                  className="px-5 py-2.5 rounded-full arch-btn-outline text-xs uppercase tracking-[0.08em]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-6 py-2.5 rounded-full arch-btn-cobalt text-xs uppercase tracking-[0.08em]"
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
