import { useEffect, useState } from 'react';
import { BarChart3, FolderKanban, Globe, Search, Sparkles } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface KnowledgeAnalytics {
  uploadsOverTime: Array<{ month: string; document_count: number; chunk_count: number }>;
  mostReferencedDocs: Array<{
    id: string;
    title: string;
    category: string;
    chunk_count: number;
    discovery_refs: number;
    graph_refs: number;
  }>;
  popularTopics: Array<{ topic: string; search_count: number }>;
  connectedProjects: Array<{
    id: string;
    name: string;
    code: string;
    document_count: number;
    decision_count: number;
    connection_count: number;
  }>;
  recurringProblems: Array<{ discovery_type: string; count: number; avg_score: string }>;
  discoveryStats: Array<{ status: string; count: number }>;
  informationGaps: Array<{ id: string; name: string; code: string }>;
  languageBreakdown: Array<{ language: string; count: number }>;
}

export function AnalyticsPage() {
  const { activeOrganizationId } = useAuth();
  const { formatNumber } = useLanguage();
  const [data, setData] = useState<KnowledgeAnalytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!activeOrganizationId) return;
    setLoading(true);
    apiFetch<KnowledgeAnalytics>('/analytics/knowledge')
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load analytics.'))
      .finally(() => setLoading(false));
  }, [activeOrganizationId]);

  if (loading) return <div className="text-xs text-slate-400">Loading real-time analytics...</div>;
  if (error) return <div className="text-xs text-rose-300">{error}</div>;
  if (!data) return null;

  const maxMonthly = Math.max(1, ...data.uploadsOverTime.map((m) => m.chunk_count || m.document_count));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <BarChart3 className="h-6 w-6 text-emerald-400" />
          <span>Knowledge Analytics</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Calculated directly from PostgreSQL documents, searches, discoveries, and knowledge graph
          links
        </p>
      </div>

      {/* Upload & Knowledge Growth */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="echo-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Document & Knowledge Growth</h2>
          {data.uploadsOverTime.length === 0 ? (
            <p className="text-xs text-slate-500">No uploads recorded yet.</p>
          ) : (
            <div className="flex items-end gap-3 h-48 pt-4">
              {data.uploadsOverTime.map((m) => (
                <div key={m.month} className="flex-1 flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] font-mono text-emerald-300">
                    {m.document_count}d / {m.chunk_count}u
                  </span>
                  <div
                    className="w-full rounded-t-md bg-gradient-to-t from-emerald-600 to-emerald-400"
                    style={{
                      height: `${Math.max(14, Math.round(((m.chunk_count || m.document_count) / maxMonthly) * 100))}%`,
                    }}
                  />
                  <span className="text-[10px] text-slate-400">{m.month}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Language Breakdown + Discovery Activity */}
        <div className="echo-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Globe className="h-4 w-4 text-emerald-400" />
            Multilingual Corpus & Discovery Status
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase text-slate-400">Languages</div>
              {data.languageBreakdown.map((l) => (
                <div
                  key={l.language}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#040905] border border-emerald-950/70"
                >
                  <span className="text-slate-200">{l.language}</span>
                  <span className="font-mono text-emerald-300">{formatNumber(l.count)}</span>
                </div>
              ))}
            </div>

            <div className="space-y-2">
              <div className="text-[11px] font-semibold uppercase text-slate-400">
                Discovery Activity
              </div>
              {data.discoveryStats.length === 0 ? (
                <p className="text-slate-500">No discovery records yet.</p>
              ) : (
                data.discoveryStats.map((s) => (
                  <div
                    key={s.status}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#040905] border border-emerald-950/70 capitalize"
                  >
                    <span className="text-slate-200">{s.status}</span>
                    <span className="font-mono text-emerald-300">{formatNumber(s.count)}</span>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Connected Projects + Most Referenced Documents */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <FolderKanban className="h-4 w-4 text-emerald-400" />
            Most Connected Projects
          </h2>
          <div className="space-y-2 text-xs">
            {data.connectedProjects.map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#040905] border border-emerald-950/70"
              >
                <div>
                  <div className="font-medium text-white">
                    {p.name} <span className="text-emerald-400 font-mono">({p.code})</span>
                  </div>
                  <div className="text-[11px] text-slate-400">
                    {p.document_count} docs · {p.decision_count} decisions
                  </div>
                </div>
                <span className="font-mono text-emerald-300">{p.connection_count} links</span>
              </div>
            ))}
          </div>
        </div>

        <div className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            Most Referenced Documents
          </h2>
          <div className="space-y-2 text-xs">
            {data.mostReferencedDocs.map((d) => (
              <div
                key={d.id}
                className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-[#040905] border border-emerald-950/70 gap-2"
              >
                <div className="min-w-0">
                  <div className="font-medium text-white truncate">{d.title}</div>
                  <div className="text-[11px] text-slate-400">{d.category}</div>
                </div>
                <span className="text-[11px] font-mono text-emerald-300 shrink-0">
                  {d.discovery_refs + d.graph_refs} refs
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Popular Searches & Information Gaps */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Search className="h-4 w-4 text-emerald-400" />
            Frequently Searched Topics
          </h2>
          {data.popularTopics.length === 0 ? (
            <p className="text-xs text-slate-500">No search activity logged yet.</p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.popularTopics.map((t, i) => (
                <div
                  key={i}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#040905] border border-emerald-950/70"
                >
                  <span className="text-slate-200 truncate">{t.topic}</span>
                  <span className="font-mono text-emerald-300">{t.search_count}x</span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">
            Information Gaps (Projects Without Recorded Decisions)
          </h2>
          {data.informationGaps.length === 0 ? (
            <p className="text-xs text-emerald-300">
              All active projects have documented decision records.
            </p>
          ) : (
            <div className="space-y-2 text-xs">
              {data.informationGaps.map((g) => (
                <div
                  key={g.id}
                  className="px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-200"
                >
                  {g.name} ({g.code}) — No recorded decisions yet
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

