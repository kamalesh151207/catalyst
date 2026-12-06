import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Sparkles } from 'lucide-react';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface ConflictRow {
  id: string;
  conflict_type: string;
  title: string;
  statement_a: string;
  source_a_document_id: string | null;
  source_a_title: string | null;
  source_a_date: string | null;
  statement_b: string;
  source_b_document_id: string | null;
  source_b_title: string | null;
  source_b_date: string | null;
  explanation: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  status: 'open' | 'acknowledged' | 'resolved' | 'dismissed';
  resolution_notes: string | null;
  resolved_by_name: string | null;
  project_name: string | null;
  is_sample: boolean;
}

export function ConflictsPage() {
  const { activeOrganizationId, activeRole } = useAuth();
  const { formatDate } = useLanguage();

  const [conflicts, setConflicts] = useState<ConflictRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [resolveTarget, setResolveTarget] = useState<string | null>(null);
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const canResolve = activeRole === 'ADMIN' || activeRole === 'MANAGER';

  const loadConflicts = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    try {
      const rows = await apiFetch<ConflictRow[]>('/conflicts');
      setConflicts(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conflicts.');
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    loadConflicts();
  }, [loadConflicts]);

  const handleScan = async () => {
    setScanning(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{ detected: ConflictRow[]; message?: string }>('/conflicts/scan', {
        method: 'POST',
      });
      setNotice(
        res.message || `Contradiction scan complete: ${res.detected.length} new conflict(s) flagged.`
      );
      loadConflicts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conflict scan failed.');
    } finally {
      setScanning(false);
    }
  };

  const handleResolve = async (id: string, status: 'acknowledged' | 'resolved' | 'dismissed') => {
    if (!resolutionNotes.trim()) {
      setError('Provide resolution notes documenting why one version supersedes or reconciles the other.');
      return;
    }
    setError(null);
    try {
      await apiFetch(`/conflicts/${id}/resolve`, {
        method: 'PATCH',
        body: JSON.stringify({ status, resolutionNotes: resolutionNotes.trim() }),
      });
      setResolveTarget(null);
      setResolutionNotes('');
      loadConflicts();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resolve conflict.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <AlertTriangle className="h-6 w-6 text-amber-400" />
            <span>AI Conflict & Contradiction Detection</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Identifies conflicting dates, technical specs, and decisions without ever deleting or
            silently overwriting history
          </p>
        </div>

        <button
          type="button"
          onClick={handleScan}
          disabled={scanning}
          className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs flex items-center gap-1.5 disabled:opacity-50"
        >
          <Sparkles className="h-4 w-4" />
          {scanning ? 'Scanning Documents...' : 'Run Gemini Conflict Scan'}
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {loading ? (
        <div className="text-xs text-slate-400">Loading conflicts...</div>
      ) : conflicts.length === 0 ? (
        <div className="echo-surface rounded-2xl p-8 text-center text-xs text-slate-400">
          No contradictions detected across your organization&apos;s documents.
        </div>
      ) : (
        <div className="space-y-4">
          {conflicts.map((c) => (
            <div key={c.id} className="echo-surface rounded-2xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded border ${
                      c.severity === 'high' || c.severity === 'critical'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {c.severity} · {c.conflict_type.replace('_', ' ')}
                  </span>
                  <span
                    className={`px-2 py-0.5 text-[10px] font-semibold uppercase rounded ${
                      c.status === 'open'
                        ? 'bg-amber-500/20 text-amber-200'
                        : 'bg-emerald-500/20 text-emerald-200'
                    }`}
                  >
                    {c.status}
                  </span>
                  {c.is_sample && (
                    <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-300">
                      SAMPLE
                    </span>
                  )}
                </div>
                {c.project_name && <span className="text-xs text-emerald-300">{c.project_name}</span>}
              </div>

              <h3 className="text-base font-semibold text-white">{c.title}</h3>
              <p className="text-xs text-slate-300">{c.explanation}</p>

              {/* Side-by-side conflicting sources */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-emerald-400 font-semibold">
                    <span>Statement A</span>
                    {c.source_a_date && <span>{formatDate(c.source_a_date)}</span>}
                  </div>
                  <p className="text-slate-200">&quot;{c.statement_a}&quot;</p>
                  {c.source_a_document_id && (
                    <button
                      type="button"
                      onClick={() => setPreviewDocId(c.source_a_document_id)}
                      className="text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {c.source_a_title || 'Open Source A'}
                    </button>
                  )}
                </div>

                <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-emerald-400 font-semibold">
                    <span>Statement B</span>
                    {c.source_b_date && <span>{formatDate(c.source_b_date)}</span>}
                  </div>
                  <p className="text-slate-200">&quot;{c.statement_b}&quot;</p>
                  {c.source_b_document_id && (
                    <button
                      type="button"
                      onClick={() => setPreviewDocId(c.source_b_document_id)}
                      className="text-emerald-400 hover:underline flex items-center gap-1"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      {c.source_b_title || 'Open Source B'}
                    </button>
                  )}
                </div>
              </div>

              {c.resolution_notes && (
                <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-start gap-2">
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Resolution Notes (History Preserved): </span>
                    {c.resolution_notes}
                    {c.resolved_by_name && ` — ${c.resolved_by_name}`}
                  </div>
                </div>
              )}

              {canResolve && c.status === 'open' && (
                <div className="pt-1">
                  {resolveTarget === c.id ? (
                    <div className="space-y-2 rounded-xl bg-[#040905] border border-emerald-950/70 p-3">
                      <textarea
                        rows={2}
                        value={resolutionNotes}
                        onChange={(e) => setResolutionNotes(e.target.value)}
                        placeholder="Explain which version is authoritative and why (both original documents stay preserved)..."
                        className="w-full px-3 py-2 text-xs rounded-lg bg-zinc-950 border border-emerald-900/60 text-white"
                      />
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleResolve(c.id, 'resolved')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500 text-black font-semibold text-xs"
                        >
                          Mark Resolved
                        </button>
                        <button
                          type="button"
                          onClick={() => handleResolve(c.id, 'acknowledged')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-200 text-xs"
                        >
                          Acknowledge
                        </button>
                        <button
                          type="button"
                          onClick={() => setResolveTarget(null)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-950/70 text-slate-300 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setResolveTarget(c.id)}
                      className="px-3 py-1.5 rounded-lg bg-zinc-950 border border-emerald-900/60 text-xs text-emerald-300 hover:border-emerald-500/50"
                    >
                      Review & Resolve Conflict
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

