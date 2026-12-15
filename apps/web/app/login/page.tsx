"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { BrandHeroTitle, BrandLogo } from "@/components/BrandWordmark";
import { apiFetch, setTokens } from "@/lib/api";

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [name, setName] = useState("");
  const [orgName, setOrgName] = useState("Riverside Builders Demo Org");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("project_manager");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === "login" ? "/auth/login" : "/auth/register";
      const body =
        mode === "login"
          ? { email, password }
          : { name, email, password, organisation_name: orgName, role };

      const res = await apiFetch<{ access_token: string; refresh_token: string }>(endpoint, {
        method: "POST",
        body: JSON.stringify(body),
      });
      setTokens(res.access_token, res.refresh_token);
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  function fillDemoCredentials() {
    setMode("login");
    setEmail("pm@sitesense.demo");
    setPassword("SiteSenseDemo!2026");
  }

  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-12 bg-obsidian">
      {/* Left Architectural Obsidian Showcase Panel */}
      <div className="hidden lg:flex lg:col-span-7 relative flex-col justify-between p-12 xl:p-16 overflow-hidden">
        <img
          src="/images/arch-blueprint-vision.jpg"
          alt="Steel and glass architectural engineering complex"
          className="absolute inset-0 h-full w-full object-cover opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-obsidian via-obsidian/55 to-navy-deep/75" />

        <div className="relative z-10 flex items-center justify-between">
          <BrandLogo size="sm" variant="dark" />
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-zinc-200 hover:text-white transition"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Overview
          </Link>
        </div>

        <div className="relative z-10 max-w-xl space-y-6">
          <BrandHeroTitle size="md" variant="dark" />
          <p className="text-sm text-zinc-200/90 leading-relaxed max-w-md">
            Centralize site photography, field voice memos, drawings, and BOQ registers inside one accountable
            architectural operations workspace.
          </p>

          <div className="grid grid-cols-1 gap-3 pt-2 max-w-md">
            {[
              {
                num: "01",
                text: "Zone-linked evidence tracking with SHA-256 source provenance",
              },
              {
                num: "02",
                text: "Baseline schedule variance and explainable 0–100 risk scoring",
              },
              {
                num: "03",
                text: "Human engineering approval required before project sign-off",
              },
            ].map((item) => (
              <div
                key={item.num}
                className="flex items-start gap-3.5 p-3 rounded-xl bg-white/[0.06] backdrop-blur-sm border border-white/10"
              >
                <span className="font-editorial text-2xl leading-none text-cobalt-border shrink-0">{item.num}</span>
                <span className="text-xs text-zinc-200 leading-relaxed">{item.text}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="relative z-10 flex items-center justify-between text-[11px] text-zinc-400 border-t border-white/10 pt-5">
          <span>SiteSense Construction Intelligence Platform</span>
          <span className="font-mono">Advisory Support Tool</span>
        </div>
      </div>

      {/* Right Crisp White Authentication Panel */}
      <div className="lg:col-span-5 flex flex-col justify-center items-center px-6 py-12 bg-canvas-soft arch-grid-bg">
        <div className="w-full max-w-md bg-white border border-canvas-line rounded-2xl shadow-floating overflow-hidden">
          <div className="px-7 py-5 bg-obsidian lg:hidden flex items-center justify-between">
            <BrandLogo size="sm" variant="dark" />
            <Link
              href="/"
              className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300 hover:text-white"
            >
              Overview
            </Link>
          </div>

          <div className="p-7 sm:p-8">
            <div className="mb-6">
              <div className="arch-kicker mb-1.5">
                {mode === "login" ? "Authorized Access" : "Onboarding"}
              </div>
              <h2 className="font-display font-bold text-3xl uppercase tracking-wide text-navy leading-tight">
                {mode === "login" ? (
                  <>
                    Sign in to{" "}
                    <span className="font-editorial font-light italic normal-case text-[1.06em]">
                      workspace
                    </span>
                  </>
                ) : (
                  <>
                    Create{" "}
                    <span className="font-editorial font-light italic normal-case text-[1.06em]">
                      account
                    </span>
                  </>
                )}
              </h2>
              <p className="text-xs text-navy-muted mt-1.5">
                Access site evidence, schedule tracking, and human review queues.
              </p>
            </div>

            <div className="flex gap-1 mb-6 bg-canvas-soft p-1 rounded-full border border-canvas-line">
              <button
                type="button"
                onClick={() => setMode("login")}
                className={`flex-1 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] rounded-full transition ${
                  mode === "login" ? "bg-obsidian text-white shadow-sm" : "text-navy-muted hover:text-navy"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => setMode("register")}
                className={`flex-1 py-2 text-[11px] font-semibold uppercase tracking-[0.12em] rounded-full transition ${
                  mode === "register" ? "bg-obsidian text-white shadow-sm" : "text-navy-muted hover:text-navy"
                }`}
              >
                Register
              </button>
            </div>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-800">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <>
                  <div>
                    <label className="arch-spec-label block mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="w-full px-3.5 py-2.5 arch-input text-sm"
                      placeholder="Elena Rostova"
                    />
                  </div>
                  <div>
                    <label className="arch-spec-label block mb-1.5">Organisation</label>
                    <input
                      type="text"
                      required
                      value={orgName}
                      onChange={(e) => setOrgName(e.target.value)}
                      className="w-full px-3.5 py-2.5 arch-input text-sm"
                    />
                  </div>
                  <div>
                    <label className="arch-spec-label block mb-1.5">Role</label>
                    <select
                      value={role}
                      onChange={(e) => setRole(e.target.value)}
                      className="w-full px-3.5 py-2.5 arch-input text-sm"
                    >
                      <option value="project_manager">Project Manager</option>
                      <option value="site_engineer">Site Engineer</option>
                      <option value="reviewer">Safety / Quality Reviewer</option>
                      <option value="admin">Organisation Admin</option>
                    </select>
                  </div>
                </>
              )}

              <div>
                <label className="arch-spec-label block mb-1.5">Work Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 arch-input text-sm"
                  placeholder="pm@sitesense.demo"
                />
              </div>

              <div>
                <label className="arch-spec-label block mb-1.5">Password</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 arch-input text-sm"
                  placeholder="••••••••"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-full arch-btn-obsidian text-xs uppercase tracking-[0.12em] mt-2"
              >
                {loading ? "Authenticating..." : mode === "login" ? "Sign In" : "Create Account"}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-canvas-line">
              <button
                type="button"
                onClick={fillDemoCredentials}
                className="w-full py-2.5 px-4 rounded-full bg-cobalt-soft hover:bg-cobalt/15 border border-cobalt-border text-cobalt text-[11px] font-semibold uppercase tracking-[0.08em] flex items-center justify-center gap-2 transition"
              >
                <ShieldCheck className="h-4 w-4" />
                Fill Demo PM Credentials
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
