"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

interface PipelineStatus {
  id: string;
  domain: string;
  status: string;
  error: string | null;
  createdAt: string;
  updatedAt: string;
  stats: {
    companiesFound: number;
    contactsFound: number;
    emailsResolved: number;
    draftsGenerated: number;
    emailsApproved: number;
    emailsSent: number;
    emailsFailed: number;
  };
}

const STAGES = [
  { key: "FINDING_COMPANIES",  label: "Find Companies",    icon: "🏢", api: "Ocean.io" },
  { key: "FINDING_CONTACTS",   label: "Find Contacts",     icon: "👤", api: "Prospeo" },
  { key: "RESOLVING_EMAILS",   label: "Resolve Emails",    icon: "✉️",  api: "EazyReach" },
  { key: "GENERATING_EMAILS",  label: "Generate Drafts",   icon: "✍️",  api: "Templates" },
  { key: "AWAITING_REVIEW",    label: "Review & Approve",  icon: "✅", api: "You" },
  { key: "SENDING",            label: "Send Emails",       icon: "📤", api: "Brevo" },
];

const STATUS_ORDER = [
  "PENDING","FINDING_COMPANIES","FINDING_CONTACTS",
  "RESOLVING_EMAILS","GENERATING_EMAILS",
  "AWAITING_REVIEW","SENDING","DONE","FAILED",
];

function getStageStatus(stageKey: string, currentStatus: string): "done" | "active" | "pending" | "failed" {
  if (currentStatus === "FAILED") {
    const stageIdx = STAGES.findIndex(s => s.key === stageKey);
    const currentIdx = STATUS_ORDER.indexOf(currentStatus);
    return stageIdx < currentIdx - 1 ? "done" : "failed";
  }
  const stageIdx = STATUS_ORDER.indexOf(stageKey);
  const currentIdx = STATUS_ORDER.indexOf(currentStatus);
  if (currentIdx > stageIdx) return "done";
  if (currentIdx === stageIdx) return "active";
  return "pending";
}

function StageCard({ stage, status }: { stage: typeof STAGES[0]; status: "done" | "active" | "pending" | "failed" }) {
  const colors = {
    done:    "border-emerald-700 bg-emerald-950/40",
    active:  "border-blue-600 bg-blue-950/40 animate-pulse-ring",
    pending: "border-gray-800 bg-gray-900/20",
    failed:  "border-red-700 bg-red-950/40",
  };
  const iconBg = {
    done:    "bg-emerald-900 text-emerald-300",
    active:  "bg-blue-900 text-blue-300",
    pending: "bg-gray-800 text-gray-500",
    failed:  "bg-red-900 text-red-300",
  };

  return (
    <div className={`rounded-xl border p-4 transition-all duration-500 ${colors[status]}`}>
      <div className={`w-10 h-10 rounded-lg flex items-center justify-center text-lg mb-3 ${iconBg[status]}`}>
        {status === "active" ? (
          <div className="w-5 h-5 border-2 border-current border-t-transparent rounded-full animate-spin opacity-80" />
        ) : status === "done" ? "✓" : stage.icon}
      </div>
      <div className="text-sm font-semibold text-white mb-0.5">{stage.label}</div>
      <div className="text-xs text-gray-500">via {stage.api}</div>
    </div>
  );
}

export default function PipelineRunPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<PipelineStatus | null>(null);
  const [loading, setLoading] = useState(true);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch(`/api/pipeline/${id}/status`);
      if (res.ok) {
        const json = await res.json() as PipelineStatus;
        setData(json);

        // Auto-redirect to review page when ready
        if (json.status === "AWAITING_REVIEW") {
          router.push(`/dashboard/${id}/review`);
        }
      }
    } catch { /* silently retry */ }
    finally { setLoading(false); }
  }, [id, router]);

  useEffect(() => {
    fetchStatus();
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, [fetchStatus]);

  const isDone = data?.status === "DONE";
  const isFailed = data?.status === "FAILED";
  const isTerminal = isDone || isFailed;

  return (
    <div className="min-h-screen bg-gray-950">
      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/dashboard" className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
            All Campaigns
          </Link>
          {data && (
            <div className="flex items-center gap-2">
              <span className="text-sm text-gray-400">Run for</span>
              <span className="text-sm font-semibold text-white">{data.domain}</span>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-10">
        {loading && !data && (
          <div className="flex items-center justify-center py-32">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {data && (
          <div className="animate-fade-in space-y-8">
            {/* Title + status */}
            <div className="flex items-start justify-between">
              <div>
                <h1 className="text-2xl font-bold text-white mb-1">
                  Pipeline: <span className="gradient-text">{data.domain}</span>
                </h1>
                <p className="text-gray-400 text-sm">
                  Started {new Date(data.createdAt).toLocaleString()}
                </p>
              </div>
              <div className={`px-4 py-2 rounded-full text-sm font-semibold ${
                isDone ? "bg-emerald-900 text-emerald-300" :
                isFailed ? "bg-red-900 text-red-300" :
                "bg-blue-900 text-blue-300 animate-pulse"
              }`}>
                {data.status.replace(/_/g, " ")}
              </div>
            </div>

            {/* Stage grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {STAGES.map((stage) => (
                <StageCard
                  key={stage.key}
                  stage={stage}
                  status={getStageStatus(stage.key, data.status)}
                />
              ))}
            </div>

            {/* Stats bar */}
            <div className="glass-card p-6 grid grid-cols-2 sm:grid-cols-4 gap-6">
              {[
                { label: "Companies", value: data.stats.companiesFound, color: "text-blue-400" },
                { label: "Contacts", value: data.stats.contactsFound, color: "text-violet-400" },
                { label: "Emails Resolved", value: data.stats.emailsResolved, color: "text-amber-400" },
                { label: "Drafts Generated", value: data.stats.draftsGenerated, color: "text-emerald-400" },
              ].map(({ label, value, color }) => (
                <div key={label} className="text-center">
                  <div className={`text-3xl font-bold ${color}`}>{value}</div>
                  <div className="text-xs text-gray-500 mt-1">{label}</div>
                </div>
              ))}
            </div>

            {/* Error message */}
            {isFailed && data.error && (
              <div className="glass-card border-red-800 p-5 flex items-start gap-3">
                <div className="w-8 h-8 rounded-full bg-red-900 flex items-center justify-center flex-shrink-0">
                  <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <div>
                  <div className="text-sm font-semibold text-red-300 mb-1">Pipeline failed</div>
                  <div className="text-sm text-red-400">{data.error}</div>
                </div>
              </div>
            )}

            {/* In-progress message */}
            {!isTerminal && data.status !== "AWAITING_REVIEW" && (
              <div className="glass-card p-5 flex items-center gap-3">
                <div className="w-5 h-5 border-2 border-blue-500 border-t-transparent rounded-full animate-spin flex-shrink-0" />
                <div className="text-sm text-gray-300">
                  Pipeline running automatically — polling every 3 seconds. No action needed until review.
                </div>
              </div>
            )}

            {/* Done state */}
            {isDone && (
              <div className="glass-card glow-green p-6 text-center">
                <div className="text-4xl mb-3">🎉</div>
                <h2 className="text-xl font-bold text-emerald-300 mb-1">Pipeline Complete!</h2>
                <p className="text-gray-400 text-sm">
                  {data.stats.emailsSent} email{data.stats.emailsSent !== 1 ? "s" : ""} sent successfully.
                </p>
                <Link href="/dashboard" className="mt-4 inline-block px-5 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white text-sm font-medium transition-colors">
                  Back to Dashboard
                </Link>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
