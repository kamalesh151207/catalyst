import React, { useCallback, useEffect, useState } from 'react';
import { Clock, FileText, Plus, Scale, Search } from 'lucide-react';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface DecisionRow {
  id: string;
  title: string;
  summary: string;
  reasoning: string;
  alternatives: string[];
  outcome: string;
  status: 'proposed' | 'approved' | 'superseded' | 'deprecated';
  decision_date: string;
  project_name: string | null;
  document_id: string | null;
  document_title: string | null;
  owner_name: string | null;
  is_sample: boolean;
}

interface TimelineItem {
  id: string;
  item_type: 'event' | 'decision' | 'document';
  title: string;
  subtype: string;
  summary: string;
  occurred_at: string;
  project_name: string | null;
  document_id: string | null;
  is_sample: boolean;
}

export function DecisionsPage() {
  const { activeOrganizationId, activeRole } = useAuth();
  const { formatDate } = useLanguage();

  const [tab, setTab] = useState<'decisions' | 'timeline'>('decisions');
  const [decisions, setDecisions] = useState<DecisionRow[]>([]);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [search, setSearch] = useState('');
  const [showCreate, setShowCreate] = useState(false);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [alternativesText, setAlternativesText] = useState('');
  const [outcome, setOutcome] = useState('');
  const [projectId, setProjectId] = useState('');
  const [saving, setSaving] = useState(false);

  const canCreate = activeRole === 'ADMIN' || activeRole === 'MANAGER';

  const loadData = useCallback(async () => {
    if (!activeOrganizationId) return;
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      const [decRows, timeRows] = await Promise.all([
        apiFetch<DecisionRow[]>(`/decisions?${qs.toString()}`),
        apiFetch<TimelineItem[]>('/decisions/timeline'),
      ]);
      setDecisions(decRows);
      setTimeline(timeRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load decisions.');
    }
  }, [activeOrganizationId, search]);

  useEffect(() => {
    if (!activeOrganizationId) return;
    apiFetch<Array<{ id: string; name: string }>>(`/organizations/${activeOrganizationId}/projects`)
      .then(setProjects)
      .catch(() => {});
  }, [activeOrganizationId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await apiFetch('/decisions', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          summary: summary.trim(),
          reasoning: reasoning.trim(),
          alternatives: alternativesText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean),
          outcome: outcome.trim(),
          projectId: projectId || null,
        }),
      });
      setShowCreate(false);
      setTitle('');
      setSummary('');
      setReasoning('');
      setAlternativesText('');
      setOutcome('');
      loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Scale className="h-6 w-6 text-emerald-400" />
            <span>Decision Intelligence & Organizational Memory</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Understand why historical architectural and operational decisions were made without
            overwriting past records
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs flex items-center gap-1.5"
          >
            <Plus className="h-4 w-4" />
            Record Decision
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('decisions')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border ${
              tab === 'decisions'
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
            }`}
          >
            Decision Registry ({decisions.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('timeline')}
            className={`px-4 py-2 rounded-lg text-xs font-medium border flex items-center gap-1.5 ${
              tab === 'timeline'
                ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            Memory Timeline ({timeline.length})
          </button>
        </div>

        {tab === 'decisions' && (
          <div className="relative w-full sm:w-72">
            <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search decisions or reasoning..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      {showCreate && canCreate && (
        <form onSubmit={handleCreate} className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">New Organizational Decision</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Decision Title"
              className="px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="">General Organization</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={2}
            value={summary}
            onChange={(e) => setSummary(e.target.value)}
            placeholder="Decision summary..."
            className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            required
          />
          <textarea
            rows={2}
            value={reasoning}
            onChange={(e) => setReasoning(e.target.value)}
            placeholder="Reasoning (Why was this chosen?)..."
            className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <textarea
              rows={2}
              value={alternativesText}
              onChange={(e) => setAlternativesText(e.target.value)}
              placeholder="Alternatives considered (one per line)"
              className="px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
            <textarea
              rows={2}
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
              placeholder="Observed outcome..."
              className="px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="px-4 py-2 rounded-lg bg-emerald-500 text-black font-semibold text-xs"
          >
            {saving ? 'Saving...' : 'Save Decision'}
          </button>
        </form>
      )}

      {tab === 'decisions' ? (
        <div className="space-y-4">
          {decisions.length === 0 ? (
            <div className="echo-surface rounded-2xl p-8 text-center text-xs text-slate-400">
              No decisions recorded yet.
            </div>
          ) : (
            decisions.map((dec) => (
              <div key={dec.id} className="echo-surface rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                      {dec.status}
                    </span>
                    {dec.project_name && (
                      <span className="text-xs text-emerald-300">{dec.project_name}</span>
                    )}
                    {dec.is_sample && (
                      <span className="px-1.5 py-0.5 text-[10px] rounded bg-amber-500/15 text-amber-300">
                        SAMPLE
                      </span>
                    )}
                  </div>
                  <span className="text-xs text-slate-400">
                    {formatDate(dec.decision_date)} · Owner: {dec.owner_name || 'Organization'}
                  </span>
                </div>

                <h3 className="text-base font-semibold text-white">{dec.title}</h3>
                <p className="text-xs text-slate-200">{dec.summary}</p>

                {dec.reasoning && (
                  <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3 text-xs space-y-1">
                    <div className="text-[10px] font-semibold uppercase text-emerald-400">
                      Reasoning
                    </div>
                    <p className="text-slate-300">{dec.reasoning}</p>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {Array.isArray(dec.alternatives) && dec.alternatives.length > 0 && (
                    <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3">
                      <div className="text-[10px] font-semibold uppercase text-emerald-400 mb-1">
                        Alternatives Rejected
                      </div>
                      <ul className="list-disc list-inside text-slate-300 space-y-0.5">
                        {dec.alternatives.map((alt, i) => (
                          <li key={i}>{alt}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {dec.outcome && (
                    <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3">
                      <div className="text-[10px] font-semibold uppercase text-emerald-400 mb-1">
                        Outcome
                      </div>
                      <p className="text-slate-300">{dec.outcome}</p>
                    </div>
                  )}
                </div>

                {dec.document_id && (
                  <button
                    type="button"
                    onClick={() => setPreviewDocId(dec.document_id)}
                    className="text-xs text-emerald-400 hover:underline flex items-center gap-1.5"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Supporting Document: {dec.document_title || 'View Source'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      ) : (
        <div className="echo-surface rounded-2xl p-6 space-y-4">
          {timeline.map((item) => (
            <div
              key={`${item.item_type}-${item.id}`}
              className="border-l-2 border-emerald-500/40 pl-4 pb-3 space-y-1"
            >
              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                <span className="uppercase font-semibold px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300">
                  {item.item_type} · {item.subtype}
                </span>
                <span className="text-slate-400">{formatDate(item.occurred_at)}</span>
                {item.project_name && <span className="text-emerald-300">{item.project_name}</span>}
              </div>
              <div className="text-sm font-semibold text-white">{item.title}</div>
              <p className="text-xs text-slate-400">{item.summary}</p>
              {item.document_id && (
                <button
                  type="button"
                  onClick={() => setPreviewDocId(item.document_id)}
                  className="text-[11px] text-emerald-400 hover:underline"
                >
                  Open Source Document →
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

