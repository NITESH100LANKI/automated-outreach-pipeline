"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PipelineRunSummary } from "@/types";

function formatDate(d: string) {
  return new Date(d).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-gray-700 text-gray-300",
  FINDING_COMPANIES: "bg-blue-900 text-blue-300 animate-pulse",
  FINDING_CONTACTS: "bg-blue-900 text-blue-300 animate-pulse",
  RESOLVING_EMAILS: "bg-violet-900 text-violet-300 animate-pulse",
  GENERATING_EMAILS: "bg-amber-900 text-amber-300 animate-pulse",
  AWAITING_REVIEW: "bg-yellow-800 text-yellow-200",
  SENDING: "bg-orange-900 text-orange-300 animate-pulse",
  DONE: "bg-emerald-900 text-emerald-300",
  FAILED: "bg-red-900 text-red-300",
};

export default function DashboardPage() {
  const router = useRouter();
  const [runs, setRuns] = useState<PipelineRunSummary[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchRuns();
    const interval = setInterval(fetchRuns, 5000);
    return () => clearInterval(interval);
  }, []);

  async function fetchRuns() {
    try {
      const res = await fetch("/api/pipeline/list");
      if (res.ok) {
        const data = await res.json() as PipelineRunSummary[];
        setRuns(data);
      }
    } catch {
      // silently retry
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Header */}
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-blue-600 flex items-center justify-center">
              <svg className="w-4 h-4 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
            </div>
            <span className="font-semibold text-white">Outreach Pipeline</span>
          </div>
          <Link
            href="/dashboard/new"
            className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-sm font-medium transition-colors"
          >
            + New Campaign
          </Link>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-10">
        {/* Hero */}
        <div className="mb-10 animate-fade-in">
          <h1 className="text-3xl font-bold gradient-text mb-2">Pipeline Runs</h1>
          <p className="text-gray-400">
            One domain in. Verified contacts, personalized emails, approved and sent — automatically.
          </p>
        </div>

        {/* Empty state */}
        {!loading && runs.length === 0 && (
          <div className="glass-card p-16 text-center animate-fade-in">
            <div className="w-16 h-16 rounded-full bg-blue-600/20 flex items-center justify-center mx-auto mb-4">
              <svg className="w-8 h-8 text-blue-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 4v16m8-8H4" />
              </svg>
            </div>
            <h2 className="text-xl font-semibold text-white mb-2">No campaigns yet</h2>
            <p className="text-gray-400 mb-6">Enter a company domain to kick off your first automated outreach pipeline.</p>
            <Link href="/dashboard/new" className="px-6 py-3 rounded-lg bg-blue-600 hover:bg-blue-500 text-white font-medium transition-colors">
              Start First Campaign
            </Link>
          </div>
        )}

        {/* Runs list */}
        {runs.length > 0 && (
          <div className="space-y-3 animate-fade-in">
            {runs.map((run) => (
              <div
                key={run.id}
                onClick={() => router.push(
                  run.status === "AWAITING_REVIEW"
                    ? `/dashboard/${run.id}/review`
                    : `/dashboard/${run.id}`
                )}
                className="glass-card p-5 cursor-pointer hover:border-blue-700 transition-colors group"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-4">
                    <div className="flex-shrink-0 w-10 h-10 rounded-lg bg-gray-800 flex items-center justify-center group-hover:bg-blue-900/30 transition-colors">
                      <svg className="w-5 h-5 text-gray-400 group-hover:text-blue-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 005 0" />
                      </svg>
                    </div>
                    <div>
                      <div className="font-semibold text-white">{run.domain}</div>
                      <div className="text-xs text-gray-500 mt-0.5">{formatDate(run.createdAt)}</div>
                    </div>
                  </div>
                  <div className="flex items-center gap-6">
                    {/* Stats */}
                    <div className="hidden sm:flex items-center gap-5 text-sm">
                      <div className="text-center">
                        <div className="font-semibold text-white">{run.companiesFound ?? 0}</div>
                        <div className="text-xs text-gray-500">Companies</div>
                      </div>
                      <div className="text-center">
                        <div className="font-semibold text-white">{run.contactsFound ?? 0}</div>
                        <div className="text-xs text-gray-500">Contacts</div>
                      </div>
                      <div className="text-center">
                        <div className="font-semibold text-white">{run.emailsSent ?? 0}</div>
                        <div className="text-xs text-gray-500">Sent</div>
                      </div>
                    </div>
                    {/* Status badge */}
                    <span className={`px-3 py-1 rounded-full text-xs font-medium ${STATUS_COLORS[run.status] ?? "bg-gray-700 text-gray-300"}`}>
                      {run.status.replace(/_/g, " ")}
                    </span>
                    <svg className="w-4 h-4 text-gray-600 group-hover:text-blue-400 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div className="flex justify-center py-20">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}
      </main>
    </div>
  );
}
