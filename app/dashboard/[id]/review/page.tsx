"use client";

import { useState, useEffect, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import Link from "next/link";

interface DraftEmail { id: string; subject: string; body: string; status: string; sentAt?: string | null; error?: string | null; }
interface Contact { id: string; firstName: string; lastName: string; title: string; email: string | null; emailStatus: string | null; draftEmail: DraftEmail | null; }
interface Company { id: string; name: string; domain: string; similarityScore: number | null; isSourceCompany: boolean; contacts: Contact[]; }
interface Results { id: string; domain: string; status: string; companies: Company[]; }

export default function ReviewPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [data, setData] = useState<Results | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [previewDraft, setPreviewDraft] = useState<DraftEmail | null>(null);
  const [toast, setToast] = useState<{ msg: string; type: "success" | "error" } | null>(null);

  const showToast = (msg: string, type: "success" | "error" = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchResults = useCallback(async () => {
    try {
      const res = await fetch(`/api/pipeline/${id}/results`);
      if (res.ok) {
        const json = await res.json() as Results;
        setData(json);
        // Auto-select all PENDING drafts on first load
        if (!data) {
          const pendingIds = json.companies
            .flatMap(c => c.contacts)
            .flatMap(c => c.draftEmail?.status === "PENDING" ? [c.draftEmail.id] : []);
          setSelected(new Set(pendingIds));
        }
      }
    } catch { /* retry */ }
    finally { setLoading(false); }
  }, [id, data]);

  useEffect(() => {
    fetchResults();
  }, [id]); // eslint-disable-line

  const allDrafts = data?.companies.flatMap(c => c.contacts.flatMap(ct => ct.draftEmail ? [{
    draft: ct.draftEmail, contact: ct,
    company: data.companies.find(co => co.contacts.some(x => x.id === ct.id))!
  }] : [])) ?? [];

  const pendingDrafts = allDrafts.filter(d => d.draft.status === "PENDING" || d.draft.status === "APPROVED");

  function toggleSelect(id: string) {
    setSelected(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function selectAll() { setSelected(new Set(allDrafts.map(d => d.draft.id))); }
  function selectNone() { setSelected(new Set()); }

  async function handleApproveSelected() {
    if (selected.size === 0) { showToast("No emails selected", "error"); return; }
    const res = await fetch(`/api/pipeline/${id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailIds: Array.from(selected), action: "approve" }),
    });
    if (res.ok) {
      showToast(`${selected.size} email(s) approved`);
      fetchResults();
    } else {
      showToast("Failed to approve", "error");
    }
  }

  async function handleRejectSelected() {
    if (selected.size === 0) return;
    const res = await fetch(`/api/pipeline/${id}/approve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ emailIds: Array.from(selected), action: "reject" }),
    });
    if (res.ok) {
      showToast(`${selected.size} email(s) rejected`);
      setSelected(new Set());
      fetchResults();
    } else {
      showToast("Failed to reject", "error");
    }
  }

  async function handleSend() {
    setSending(true);
    try {
      const res = await fetch(`/api/pipeline/${id}/send`, { method: "POST" });
      const json = await res.json() as { message?: string; error?: string };
      if (res.ok) {
        showToast(json.message ?? "Sending started!");
        setTimeout(() => router.push(`/dashboard/${id}`), 1500);
      } else {
        showToast(json.error ?? "Failed to send", "error");
      }
    } finally {
      setSending(false);
    }
  }

  const approvedCount = allDrafts.filter(d => d.draft.status === "APPROVED").length;

  return (
    <div className="min-h-screen bg-gray-950">
      {/* Toast */}
      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-5 py-3 rounded-lg text-sm font-medium shadow-xl animate-fade-in ${
          toast.type === "success" ? "bg-emerald-800 text-emerald-100" : "bg-red-800 text-red-100"
        }`}>
          {toast.msg}
        </div>
      )}

      {/* Email preview modal */}
      {previewDraft && (
        <div className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setPreviewDraft(null)}>
          <div className="bg-gray-900 border border-gray-700 rounded-xl max-w-2xl w-full max-h-[80vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-800">
              <h3 className="font-semibold text-white">Email Preview</h3>
              <button onClick={() => setPreviewDraft(null)} className="text-gray-500 hover:text-white transition-colors">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
              </button>
            </div>
            <div className="p-5 space-y-4">
              <div>
                <div className="text-xs text-gray-500 mb-1">Subject</div>
                <div className="text-white font-medium">{previewDraft.subject}</div>
              </div>
              <div>
                <div className="text-xs text-gray-500 mb-2">Body</div>
                <div className="bg-white rounded-lg p-4 text-sm" dangerouslySetInnerHTML={{ __html: previewDraft.body }} />
              </div>
            </div>
          </div>
        </div>
      )}

      <header className="border-b border-gray-800 bg-gray-950/80 backdrop-blur sticky top-0 z-10">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href={`/dashboard/${id}`} className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors text-sm">
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" /></svg>
            Pipeline Status
          </Link>
          <div className="flex items-center gap-3">
            <span className="text-sm text-gray-400">
              <span className="font-semibold text-emerald-400">{approvedCount}</span> approved
            </span>
            <button
              onClick={handleSend}
              disabled={sending || approvedCount === 0}
              className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 disabled:cursor-not-allowed text-white font-semibold text-sm transition-colors flex items-center gap-2"
            >
              {sending ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : "📤"}
              Send {approvedCount > 0 ? `${approvedCount} Email${approvedCount !== 1 ? "s" : ""}` : "Emails"}
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-6 py-8">
        {loading && (
          <div className="flex items-center justify-center py-32">
            <div className="w-8 h-8 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
          </div>
        )}

        {data && (
          <div className="animate-fade-in space-y-6">
            {/* Header */}
            <div>
              <h1 className="text-2xl font-bold text-white mb-1">
                Review &amp; Approve — <span className="gradient-text">{data.domain}</span>
              </h1>
              <p className="text-gray-400 text-sm">
                Check each email below. Approve the ones you want to send, then click "Send Emails". This is the safety checkpoint — nothing fires until you confirm.
              </p>
            </div>

            {/* Bulk actions */}
            <div className="flex flex-wrap items-center gap-3">
              <button onClick={selectAll} className="px-3 py-1.5 rounded-lg border border-gray-700 text-sm text-gray-300 hover:border-blue-600 hover:text-blue-400 transition-colors">
                Select All
              </button>
              <button onClick={selectNone} className="px-3 py-1.5 rounded-lg border border-gray-700 text-sm text-gray-300 hover:border-gray-500 transition-colors">
                Deselect All
              </button>
              <button onClick={handleApproveSelected} disabled={selected.size === 0} className="px-3 py-1.5 rounded-lg bg-emerald-900 border border-emerald-700 text-sm text-emerald-300 hover:bg-emerald-800 disabled:opacity-40 transition-colors">
                ✓ Approve Selected ({selected.size})
              </button>
              <button onClick={handleRejectSelected} disabled={selected.size === 0} className="px-3 py-1.5 rounded-lg bg-red-950 border border-red-800 text-sm text-red-300 hover:bg-red-900 disabled:opacity-40 transition-colors">
                ✕ Reject Selected
              </button>
            </div>

            {/* Email table */}
            {allDrafts.length === 0 ? (
              <div className="glass-card p-12 text-center">
                <div className="text-4xl mb-3">🕐</div>
                <h2 className="text-lg font-semibold text-white mb-1">No drafts yet</h2>
                <p className="text-gray-400 text-sm">The pipeline hasn't generated emails yet. Check back shortly.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {data.companies.map(company => {
                  const companyDrafts = allDrafts.filter(d => d.company.id === company.id);
                  if (companyDrafts.length === 0) return null;
                  return (
                    <div key={company.id} className="glass-card overflow-hidden">
                      {/* Company header */}
                      <div className="flex items-center gap-3 px-5 py-3 border-b border-gray-800 bg-gray-900/50">
                        <div className="w-7 h-7 rounded bg-blue-900/50 flex items-center justify-center text-sm">🏢</div>
                        <div>
                          <span className="font-semibold text-white">{company.name}</span>
                          <span className="ml-2 text-xs text-gray-500">{company.domain}</span>
                          {company.isSourceCompany && <span className="ml-2 text-xs px-2 py-0.5 rounded-full bg-blue-900 text-blue-300">Source</span>}
                          {company.similarityScore && <span className="ml-2 text-xs text-gray-500">{Math.round(company.similarityScore * 100)}% similar</span>}
                        </div>
                      </div>

                      {/* Contact rows */}
                      {companyDrafts.map(({ draft, contact }) => {
                        const isSelected = selected.has(draft.id);
                        const statusColors: Record<string, string> = {
                          PENDING: "bg-gray-800 text-gray-400",
                          APPROVED: "bg-emerald-900 text-emerald-300",
                          REJECTED: "bg-red-950 text-red-400",
                          SENT: "bg-blue-900 text-blue-300",
                          FAILED: "bg-red-900 text-red-300",
                        };
                        return (
                          <div
                            key={draft.id}
                            className={`flex items-center gap-4 px-5 py-4 border-b border-gray-800/50 last:border-0 transition-colors ${isSelected ? "bg-blue-950/20" : "hover:bg-gray-900/40"}`}
                          >
                            {/* Checkbox */}
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => toggleSelect(draft.id)}
                              className="w-4 h-4 rounded accent-blue-500 cursor-pointer flex-shrink-0"
                            />
                            {/* Contact info */}
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-medium text-white">{contact.firstName} {contact.lastName}</span>
                                <span className="text-xs text-gray-500">{contact.title}</span>
                              </div>
                              <div className="text-xs text-gray-500 mt-0.5 truncate">{contact.email}</div>
                            </div>
                            {/* Subject preview */}
                            <div className="flex-1 min-w-0 hidden sm:block">
                              <div className="text-sm text-gray-300 truncate">{draft.subject}</div>
                            </div>
                            {/* Status badge */}
                            <span className={`text-xs px-2 py-1 rounded-full flex-shrink-0 ${statusColors[draft.status] ?? "bg-gray-800 text-gray-400"}`}>
                              {draft.status}
                            </span>
                            {/* Preview button */}
                            <button
                              onClick={() => setPreviewDraft(draft)}
                              className="text-xs px-3 py-1.5 rounded-lg border border-gray-700 text-gray-400 hover:border-blue-600 hover:text-blue-400 transition-colors flex-shrink-0"
                            >
                              Preview
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Bottom CTA */}
            {approvedCount > 0 && (
              <div className="glass-card glow-green p-6 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-emerald-300 mb-0.5">Ready to send {approvedCount} email{approvedCount !== 1 ? "s" : ""}</div>
                  <div className="text-sm text-gray-400">Click "Send Emails" to dispatch via Brevo. {process.env.NEXT_PUBLIC_DRY_RUN === "true" && "(DRY RUN — no real emails sent)"}</div>
                </div>
                <button
                  onClick={handleSend}
                  disabled={sending}
                  className="px-6 py-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white font-bold transition-colors flex items-center gap-2"
                >
                  {sending ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" /> : "📤"}
                  Send Now
                </button>
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
