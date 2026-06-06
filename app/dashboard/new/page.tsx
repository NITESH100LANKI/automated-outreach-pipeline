"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function NewCampaignPage() {
  const router = useRouter();
  const [domain, setDomain] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/pipeline/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ domain }),
      });

      const data = await res.json() as { pipelineRunId?: string; error?: string; details?: Record<string, string[]> };

      if (!res.ok) {
        const msg = data.details
          ? Object.values(data.details).flat().join(", ")
          : (data.error ?? "Failed to start pipeline");
        setError(msg);
        return;
      }

      router.push(`/dashboard/${data.pipelineRunId}`);
    } catch {
      setError("Network error — is the server running?");
    } finally {
      setLoading(false);
    }
  }

  const examples = ["stripe.com", "notion.so", "linear.app", "figma.com"];

  return (
    <div className="min-h-screen bg-gray-950 flex flex-col">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center gap-3">
          <Link href="/dashboard" className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            Dashboard
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <div className="w-full max-w-xl animate-fade-in">
          {/* Icon */}
          <div className="w-16 h-16 rounded-2xl bg-blue-600/20 border border-blue-600/30 flex items-center justify-center mx-auto mb-6">
            <svg className="w-8 h-8 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 10V3L4 14h7v7l9-11h-7z" />
            </svg>
          </div>

          <h1 className="text-3xl font-bold text-center gradient-text mb-2">
            Start a New Campaign
          </h1>
          <p className="text-gray-400 text-center mb-10">
            Enter a company domain. The pipeline will automatically find lookalike companies,
            decision-makers, verified emails, and draft personalized outreach.
          </p>

          <form onSubmit={handleSubmit} className="glass-card p-8 space-y-6">
            <div>
              <label htmlFor="domain" className="block text-sm font-medium text-gray-300 mb-2">
                Company Domain
              </label>
              <div className="relative">
                <div className="absolute inset-y-0 left-3 flex items-center pointer-events-none">
                  <svg className="w-4 h-4 text-gray-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0zM3.6 9h16.8M3.6 15h16.8" />
                  </svg>
                </div>
                <input
                  id="domain"
                  type="text"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="e.g. stripe.com"
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg pl-10 pr-4 py-3 text-white placeholder-gray-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-colors"
                  disabled={loading}
                  required
                />
              </div>
              <p className="mt-2 text-xs text-gray-600">
                Enter a domain without http:// or www — e.g. <span className="text-gray-400">stripe.com</span>
              </p>
            </div>

            {error && (
              <div className="flex items-start gap-2 p-3 rounded-lg bg-red-950 border border-red-800 text-red-300 text-sm">
                <svg className="w-4 h-4 mt-0.5 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading || !domain.trim()}
              className="w-full py-3 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed text-white font-semibold transition-colors flex items-center justify-center gap-2"
            >
              {loading ? (
                <>
                  <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  Starting pipeline…
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
                  </svg>
                  Launch Pipeline
                </>
              )}
            </button>
          </form>

          {/* Example domains */}
          <div className="mt-6 text-center">
            <p className="text-xs text-gray-600 mb-3">Try with an example domain:</p>
            <div className="flex flex-wrap justify-center gap-2">
              {examples.map((ex) => (
                <button
                  key={ex}
                  onClick={() => setDomain(ex)}
                  className="px-3 py-1 rounded-full text-xs border border-gray-700 text-gray-400 hover:border-blue-600 hover:text-blue-400 transition-colors"
                >
                  {ex}
                </button>
              ))}
            </div>
          </div>

          {/* Pipeline steps preview */}
          <div className="mt-10 glass-card p-6">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-4">What happens next</p>
            <div className="space-y-3">
              {[
                { icon: "🏢", step: "1", label: "Find lookalike companies", sub: "Ocean.io" },
                { icon: "👤", step: "2", label: "Find decision-makers", sub: "Prospeo" },
                { icon: "✉️", step: "3", label: "Resolve verified emails", sub: "EazyReach" },
                { icon: "✍️", step: "4", label: "Generate personalized outreach", sub: "Template + AI" },
                { icon: "✅", step: "5", label: "Review & approve before sending", sub: "Safety checkpoint" },
                { icon: "📤", step: "6", label: "Send approved emails", sub: "Brevo" },
              ].map(({ icon, step, label, sub }) => (
                <div key={step} className="flex items-center gap-3">
                  <div className="w-7 h-7 rounded-full bg-gray-800 flex items-center justify-center text-sm flex-shrink-0">
                    {icon}
                  </div>
                  <div className="flex-1">
                    <span className="text-sm text-gray-300">{label}</span>
                    <span className="ml-2 text-xs text-gray-600">via {sub}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
