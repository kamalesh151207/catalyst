import React, { useCallback, useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Compass, FileText, Sparkles } from 'lucide-react';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface DiscoveryRow {
  id: string;
  query_context: string;
  discovery_type: string;
  title: string;
  explanation: string;
  relevance_score: number;
  source_document_id: string | null;
  source_document_title: string | null;
  original_filename: string | null;
  source_project_name: string | null;
  project_name: string | null;
  historical_date: string | null;
  evidence_excerpt: string;
  status: 'new' | 'reviewed' | 'applied' | 'dismissed';
  is_sample: boolean;
}

export function DiscoveryPage() {
  const { activeOrganizationId } = useAuth();
  const { formatDate } = useLanguage();

  const [discoveries, setDiscoveries] = useState<DiscoveryRow[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [problemDescription, setProblemDescription] = useState('');
  const [selectedProjectId, setSelectedProjectId] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [analyzing, setAnalyzing] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const loadDiscoveries = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      const rows = await apiFetch<DiscoveryRow[]>(`/discoveries?${qs.toString()}`);
      setDiscoveries(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load discoveries.');
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, statusFilter]);

  useEffect(() => {
    if (!activeOrganizationId) return;
    apiFetch<Array<{ id: string; name: string }>>(`/organizations/${activeOrganizationId}/projects`)
      .then(setProjects)
      .catch(() => {});
  }, [activeOrganizationId]);

  useEffect(() => {
    loadDiscoveries();
  }, [loadDiscoveries]);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!problemDescription.trim()) return;
    setAnalyzing(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiFetch<{
        discoveries: DiscoveryRow[];
        searchMode: string;
        geminiConfigured: boolean;
        message?: string;
      }>('/discoveries/analyze', {
        method: 'POST',
        body: JSON.stringify({
          problemDescription: problemDescription.trim(),
          projectId: selectedProjectId || null,
        }),
      });
      setNotice(
        res.message ||
          `Discovery scan complete (${res.discoveries.length} historical match(es), mode: ${res.searchMode}).`
      );
      loadDiscoveries();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Discovery analysis failed.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleStatusChange = async (id: string, status: DiscoveryRow['status']) => {
    try {
      await apiFetch(`/discoveries/${id}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      setDiscoveries((prev) => prev.map((d) => (d.id === id ? { ...d, status } : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update status.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Compass className="h-6 w-6 text-emerald-400" />
          <span>Forgotten Knowledge Discovery</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Core Innovation of PROJECT ECHO · Detect past solutions, historical decisions, and
          cross-project lessons before your team re-solves solved problems
        </p>
      </div>

      {/* Discovery Analyzer Form */}
      <form onSubmit={handleAnalyze} className="echo-glass rounded-2xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            Analyze a Current Problem Against Historical Organizational Memory
          </h2>
          <button
            type="button"
            onClick={() =>
              setProblemDescription(
                'Checkout service pods throwing 504 Gateway Timeouts and PostgreSQL remaining connection slots reserved errors during autoscaling at 30% CPU'
              )
            }
            className="text-xs px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-200 hover:bg-emerald-500/25"
          >
            Load Sample Problem
          </button>
        </div>

        <textarea
          rows={3}
          value={problemDescription}
          onChange={(e) => setProblemDescription(e.target.value)}
          placeholder="Describe the technical issue, architectural question, or blocker your team is facing today..."
          className="w-full px-4 py-3 text-sm rounded-xl bg-[#040905] border border-emerald-900/60 text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
          required
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <select
            value={selectedProjectId}
            onChange={(e) => setSelectedProjectId(e.target.value)}
            className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
          >
            <option value="">All Projects Context</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                Current Project: {p.name}
              </option>
            ))}
          </select>

          <button
            type="submit"
            disabled={analyzing}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 via-green-500 to-emerald-600 text-white font-semibold text-xs flex items-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4" />
            {analyzing ? 'Scanning Historical Memory...' : 'Discover Forgotten Knowledge'}
          </button>
        </div>
      </form>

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

      {/* Filter Bar */}
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">
          Discovered Historical Records ({discoveries.length})
        </h2>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-1.5 text-xs rounded-lg bg-zinc-950 border border-emerald-900/60 text-white"
        >
          <option value="">All Statuses</option>
          <option value="new">New</option>
          <option value="reviewed">Reviewed</option>
          <option value="applied">Applied</option>
          <option value="dismissed">Dismissed</option>
        </select>
      </div>

      {/* Discovery Cards */}
      {loading ? (
        <div className="text-xs text-slate-400">Loading discoveries...</div>
      ) : discoveries.length === 0 ? (
        <div className="echo-surface rounded-2xl p-8 text-center text-xs text-slate-400">
          No discoveries yet. Describe a current problem above to search across historical records.
        </div>
      ) : (
        <div className="space-y-4">
          {discoveries.map((d) => (
            <div
              key={d.id}
              className="echo-surface rounded-2xl p-5 space-y-3 border-l-4 border-l-emerald-500"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2.5 py-0.5 text-[10px] font-semibold uppercase rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {d.discovery_type.replace('_', ' ')}
                  </span>
                  <span className="px-2.5 py-0.5 text-[10px] font-mono rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    {Math.round(d.relevance_score * 100)}% Relevance
                  </span>
                  {d.is_sample && (
                    <span className="px-2 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                      SAMPLE DATA
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs text-slate-400">
                  {d.historical_date && (
                    <span className="flex items-center gap-1">
                      <Calendar className="h-3.5 w-3.5 text-emerald-400" />
                      Recorded {formatDate(d.historical_date)}
                    </span>
                  )}
                </div>
              </div>

              <h3 className="text-base font-semibold text-white">{d.title}</h3>
              <p className="text-xs text-slate-300 leading-relaxed">{d.explanation}</p>

              <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3 text-xs text-slate-300 space-y-1">
                <div className="text-[10px] uppercase tracking-wider text-emerald-400 font-semibold">
                  Original Source Evidence
                </div>
                <p className="italic text-slate-300">&quot;{d.evidence_excerpt}&quot;</p>
                <div className="text-[11px] text-slate-500 pt-1">
                  Source: {d.source_document_title || d.original_filename}
                  {d.source_project_name ? ` · Project: ${d.source_project_name}` : ''}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                <div className="flex items-center gap-2">
                  {d.source_document_id && (
                    <button
                      type="button"
                      onClick={() => setPreviewDocId(d.source_document_id)}
                      className="px-3 py-1.5 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 flex items-center gap-1.5"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Open Original Document
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  {(['reviewed', 'applied', 'dismissed'] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      onClick={() => handleStatusChange(d.id, st)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] border capitalize flex items-center gap-1 ${
                        d.status === st
                          ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                          : 'bg-zinc-950 border-emerald-900/60 text-slate-400 hover:text-white'
                      }`}
                    >
                      {d.status === st && <CheckCircle2 className="h-3 w-3" />}
                      {st}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

