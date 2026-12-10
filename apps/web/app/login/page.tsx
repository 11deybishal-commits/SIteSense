"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, CheckCircle2, ShieldCheck } from "lucide-react";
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
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-zinc-950">
      <div className="hidden lg:flex relative flex-col justify-between p-12 overflow-hidden">
        <img
          src="/images/hero-cranes.jpg"
          alt="Construction cranes at sunset"
          className="absolute inset-0 h-full w-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-zinc-950/90 via-zinc-950/50 to-zinc-950/45" />

        <div className="relative z-10 flex items-center justify-between">
          <Link href="/" className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
        </div>

        <div className="relative z-10 max-w-lg space-y-6">
          <BrandHeroTitle size="md" />
          <p className="text-sm text-zinc-200 leading-relaxed">
            Centralize site photography, daily field reports, drawings, and BOQ registers into one accountable
            project operations hub.
          </p>
          <ul className="space-y-2.5 text-xs text-zinc-200">
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />
              Zone-linked evidence tracking with full source provenance
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />
              Baseline schedule variance and explainable risk scoring
            </li>
            <li className="flex items-center gap-2.5">
              <CheckCircle2 className="h-4 w-4 text-amber-400 shrink-0" />
              Human approval required before records or reports update
            </li>
          </ul>
        </div>

        <p className="relative z-10 text-[11px] text-zinc-300/80">
          SiteSense Construction Operations Platform — Engineering review required for all sign-offs.
        </p>
      </div>

      <div className="flex items-center justify-center px-6 py-12 bg-[#F7F8FA]">
        <div className="w-full max-w-md bg-white border border-zinc-200 rounded-lg p-8">
          <div className="mb-6 lg:hidden bg-zinc-950 -mx-8 -mt-8 px-8 py-4 rounded-t-lg border-b border-zinc-800">
            <BrandLogo size="sm" />
          </div>

          <div className="mb-6">
            <h2 className="text-xl font-bold text-zinc-900">
              {mode === "login" ? "Sign in to your workspace" : "Create a project account"}
            </h2>
            <p className="text-xs text-zinc-500 mt-1">
              Access site evidence, schedule tracking, and review queues.
            </p>
          </div>

          <div className="flex gap-1.5 mb-6 bg-zinc-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setMode("login")}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                mode === "login" ? "bg-white text-zinc-900" : "text-zinc-600"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => setMode("register")}
              className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition ${
                mode === "register" ? "bg-white text-zinc-900" : "text-zinc-600"
              }`}
            >
              Register
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">{error}</div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" && (
              <>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                    placeholder="Elena Rostova"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Organisation</label>
                  <input
                    type="text"
                    required
                    value={orgName}
                    onChange={(e) => setOrgName(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">Role</label>
                  <select
                    value={role}
                    onChange={(e) => setRole(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm bg-white"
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
              <label className="block text-xs font-medium text-zinc-700 mb-1">Work Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                placeholder="pm@sitesense.demo"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-zinc-700 mb-1">Password</label>
              <input
                type="password"
                required
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                placeholder="••••••••"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 bg-zinc-900 hover:bg-zinc-800 text-white text-sm font-semibold rounded-lg transition disabled:opacity-50"
            >
              {loading ? "Signing in..." : mode === "login" ? "Sign In" : "Create Account"}
            </button>
          </form>

          <div className="mt-6 pt-5 border-t border-zinc-200">
            <button
              type="button"
              onClick={fillDemoCredentials}
              className="w-full py-2.5 px-3 bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-semibold rounded-lg flex items-center justify-center gap-2 transition"
            >
              <ShieldCheck className="h-4 w-4 text-amber-700" />
              Fill Demo PM Credentials
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
