import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  BookOpen,
  Code2,
  Compass,
  Cpu,
  FileText,
  FolderKanban,
  GitBranch,
  Layers,
  Mic,
  Presentation,
  Scale,
  Search,
  Sparkles,
  Square,
  Upload,
  Volume2,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { CatalystLogo } from '../components/CatalystLogo';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useVoice } from '../context/VoiceContext';

interface DashboardData {
  stats: {
    total_documents: number;
    total_knowledge_units: number;
    total_projects: number;
    total_decisions: number;
    total_relationships: number;
    total_discoveries: number;
    open_conflicts: number;
  };
  recentUploads: Array<{
    id: string;
    title: string;
    file_extension: string;
    category: string;
    processing_status: string;
    detected_language: string;
    chunk_count: number;
    is_sample: boolean;
    created_at: string;
    project_name: string | null;
    uploaded_by_name: string | null;
  }>;
  recentActivities: Array<{
    id: string;
    action: string;
    summary: string;
    created_at: string;
    actor_name: string | null;
  }>;
  forgottenKnowledgeRecommendations: Array<{
    id: string;
    title: string;
    discovery_type: string;
    relevance_score: number;
    explanation: string;
    historical_date: string | null;
    is_sample: boolean;
    source_document_id: string | null;
    source_document_title: string | null;
  }>;
  importantHistoricalDecisions: Array<{
    id: string;
    title: string;
    summary: string;
    status: string;
    decision_date: string;
    is_sample: boolean;
    project_name: string | null;
  }>;
  knowledgeGrowth: Array<{
    period: string;
    documents: number;
    knowledge_units: number;
  }>;
}

export function DashboardPage() {
  const { user, activeOrganizationId } = useAuth();
  const { t, formatDate, formatNumber, selectedLanguage } = useLanguage();
  const { wakeWordEnabled, toggleWakeWord, voiceState, speakResponse, stopSpeaking } = useVoice();
  const navigate = useNavigate();

  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchFilter, setSearchFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [quickQuestion, setQuickQuestion] = useState('');
  const [selectedAiTool, setSelectedAiTool] = useState<'chat' | 'gemini' | 'gamma' | 'code'>('chat');
  const [autoReadAi, setAutoReadAi] = useState(false);
  const [aiAsking, setAiAsking] = useState(false);
  const [aiAnswer, setAiAnswer] = useState<{ tool: string; prompt: string; answer: string } | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const loadDashboard = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (searchFilter.trim()) qs.set('search', searchFilter.trim());
      if (fromDate) qs.set('fromDate', fromDate);
      if (toDate) qs.set('toDate', toDate);
      const res = await apiFetch<DashboardData>(`/analytics/dashboard?${qs.toString()}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, fromDate, searchFilter, toDate]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const runInlineCatalystAi = async (promptText: string) => {
    const trimmed = promptText.trim();
    if (!trimmed || aiAsking) return;
    setAiAsking(true);
    setAiError(null);
    const toolPrefix =
      selectedAiTool === 'gamma'
        ? '[GAMMA SLIDE DECK MODE: Create a structured presentation outline with Slide 1, Slide 2, Slide 3, bullet points, and visual layout notes] '
        : selectedAiTool === 'code'
        ? '[CODE ARCHITECT MODE: Provide clean, production-ready code and architecture guidance] '
        : selectedAiTool === 'gemini'
        ? '[GEMINI DEEP RESEARCH MODE: Provide thorough multi-angle analysis with organizational citations] '
        : '';
    try {
      const res = await apiFetch<{ answer: string; responseLanguage?: string }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: `${toolPrefix}${trimmed}`,
          languageCode: selectedLanguage,
          mode: 'text',
        }),
      });
      setAiAnswer({
        tool: aiTools.find((t) => t.id === selectedAiTool)?.label || 'CATALYST AI',
        prompt: trimmed,
        answer: res.answer,
      });
      if (autoReadAi && res.answer) {
        speakResponse(res.answer, res.responseLanguage || selectedLanguage);
      }
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach CATALYST AI.');
    } finally {
      setAiAsking(false);
    }
  };

  const handleQuickAsk = (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickQuestion.trim()) {
      navigate(`/catalyst?tool=${selectedAiTool}`);
      return;
    }
    runInlineCatalystAi(quickQuestion);
  };

  const statCards = data
    ? [
        { label: 'Total Documents', value: data.stats.total_documents, icon: FileText, color: 'text-emerald-400' },
        { label: 'Knowledge Units', value: data.stats.total_knowledge_units, icon: Layers, color: 'text-green-400' },
        { label: 'Projects', value: data.stats.total_projects, icon: FolderKanban, color: 'text-lime-400' },
        { label: 'Decisions', value: data.stats.total_decisions, icon: Scale, color: 'text-emerald-300' },
        { label: 'Graph Relations', value: data.stats.total_relationships, icon: GitBranch, color: 'text-green-300' },
        { label: 'AI Discoveries', value: data.stats.total_discoveries, icon: Sparkles, color: 'text-emerald-400' },
      ]
    : [];

  const maxGrowthUnits = Math.max(
    1,
    ...(data?.knowledgeGrowth.map((g) => g.knowledge_units || g.documents) || [1])
  );

  const aiTools = [
    { id: 'chat' as const, label: 'ChatGPT Mode', desc: 'Conversational AI', icon: Sparkles },
    { id: 'gemini' as const, label: 'Gemini Research', desc: 'Deep Memory RAG', icon: Cpu },
    { id: 'gamma' as const, label: 'Gamma Slides', desc: 'Deck & Doc Builder', icon: Presentation },
    { id: 'code' as const, label: 'Code Architect', desc: 'Code & Debug', icon: Code2 },
  ];

  return (
    <div className="space-y-6">
      {/* EXTRA DASHBOARD HERO ITEM: Multidirectional Dotted Orbital Logo + Welcome Name + Catalyst AI All-in-One */}
      <div className="echo-glass rounded-2xl p-6 relative overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_50%,rgba(16,185,129,0.14),transparent_55%)] pointer-events-none" />
        <div className="relative z-10 flex flex-col lg:flex-row items-center gap-7">
          {/* App Image with Multidirectional Rotating Dotted Lines */}
          <div className="relative h-40 w-40 shrink-0 flex items-center justify-center" style={{ perspective: '600px' }}>
            <div className="absolute inset-0 rounded-full border-2 border-dotted border-emerald-400/55 animate-orbit-cw" />
            <div className="absolute inset-2.5 rounded-full border-2 border-dashed border-green-400/45 animate-orbit-ccw" />
            <div className="absolute inset-1 rounded-full border-2 border-dotted border-emerald-300/60 animate-orbit-tilt-cw" />
            <div className="absolute inset-1 rounded-full border-2 border-dotted border-lime-400/45 animate-orbit-tilt-ccw" />
            <div className="absolute inset-6 rounded-full border border-dotted border-emerald-400/80 animate-orbit-fast-cw" />

            {/* App Core Neural C Logo */}
            <div className="rounded-2xl shadow-[0_0_28px_rgba(16,185,129,0.5)]">
              <CatalystLogo size={82} />
            </div>
          </div>

          {/* Personalized Welcome + Catalyst AI Unified Suite */}
          <div className="flex-1 w-full space-y-4 text-center lg:text-left">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-[11px] font-semibold text-emerald-300 mb-2">
                <Sparkles className="h-3 w-3" />
                CATALYST AI · ALL-IN-ONE INTELLIGENCE HUB
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {t('welcome')}, <span className="text-emerald-400">{user?.fullName || 'Operator'}</span>!
              </h2>
              <p className="text-xs sm:text-sm text-zinc-300 mt-1">
                Everything you need in one place — ChatGPT-style reasoning, Gemini deep research,
                Gamma-style slide decks, Code Architect, and &quot;Hey Catalyst&quot; voice control.
              </p>
            </div>

            {/* All-in-One AI Tool Selector */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {aiTools.map((tool) => {
                const Icon = tool.icon;
                const active = selectedAiTool === tool.id;
                return (
                  <button
                    key={tool.id}
                    type="button"
                    onClick={() => setSelectedAiTool(tool.id)}
                    className={`p-2.5 rounded-xl border text-left transition-all ${
                      active
                        ? 'bg-emerald-500/20 border-emerald-400 text-white shadow-[0_0_14px_rgba(16,185,129,0.2)]'
                        : 'bg-black/80 border-emerald-950 text-zinc-300 hover:border-emerald-500/50'
                    }`}
                  >
                    <Icon className={`h-4 w-4 mb-1 ${active ? 'text-emerald-300' : 'text-emerald-500/80'}`} />
                    <div className="text-xs font-semibold truncate">{tool.label}</div>
                    <div className="text-[10px] text-zinc-400 truncate">{tool.desc}</div>
                  </button>
                );
              })}
              <button
                type="button"
                onClick={() => toggleWakeWord(!wakeWordEnabled)}
                className={`p-2.5 rounded-xl border text-left transition-all col-span-2 sm:col-span-1 ${
                  wakeWordEnabled
                    ? 'bg-emerald-500 text-black border-emerald-300'
                    : 'bg-black/80 border-emerald-950 text-zinc-300 hover:border-emerald-500/50'
                }`}
              >
                <Mic className={`h-4 w-4 mb-1 ${wakeWordEnabled ? 'text-black' : 'text-emerald-400'}`} />
                <div className="text-xs font-semibold truncate">Hey Catalyst</div>
                <div className={`text-[10px] truncate ${wakeWordEnabled ? 'text-black/80' : 'text-zinc-400'}`}>
                  {wakeWordEnabled ? 'Listening...' : 'Enable Voice'}
                </div>
              </button>
            </div>

            {/* Quick Launch Prompt */}
            <form onSubmit={handleQuickAsk} className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Sparkles className="h-4 w-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={quickQuestion}
                  onChange={(e) => setQuickQuestion(e.target.value)}
                  placeholder={`Ask CATALYST (${aiTools.find((t) => t.id === selectedAiTool)?.label}) in any language...`}
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-black border border-emerald-800/70 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const next = !autoReadAi;
                  setAutoReadAi(next);
                  if (next && aiAnswer?.answer) {
                    speakResponse(aiAnswer.answer, selectedLanguage);
                  } else if (!next && voiceState === 'speaking') {
                    stopSpeaking();
                  }
                }}
                title="Automatically read AI answers aloud"
                className={`px-3 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 shrink-0 ${
                  autoReadAi
                    ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200'
                    : 'bg-black border-emerald-900/60 text-zinc-400'
                }`}
              >
                <Volume2 className="h-3.5 w-3.5" />
                <span>{autoReadAi ? 'Auto Play: ON' : 'Auto Play: OFF'}</span>
              </button>
              <button
                type="submit"
                disabled={aiAsking}
                className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-400 to-green-600 text-black font-bold text-xs sm:text-sm hover:opacity-95 shrink-0 disabled:opacity-60"
              >
                {aiAsking ? 'Thinking...' : `Run ${aiTools.find((t) => t.id === selectedAiTool)?.label}`}
              </button>
            </form>

            {aiError && (
              <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 text-left">
                {aiError}
              </div>
            )}

            {aiAnswer && (
              <div className="rounded-xl bg-black/90 border border-emerald-500/40 p-4 text-left space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-emerald-400">
                    {aiAnswer.tool} · &quot;{aiAnswer.prompt}&quot;
                  </span>
                  <div className="flex items-center gap-2.5">
                    {voiceState === 'speaking' ? (
                      <button
                        type="button"
                        onClick={stopSpeaking}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/15 border border-rose-500/40 text-rose-300 text-[11px] flex items-center gap-1"
                      >
                        <Square className="h-3 w-3" /> Stop Reading
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => speakResponse(aiAnswer.answer, selectedLanguage)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] flex items-center gap-1"
                      >
                        <Volume2 className="h-3 w-3" /> Read Aloud
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => navigate(`/catalyst?tool=${selectedAiTool}&q=${encodeURIComponent(aiAnswer.prompt)}`)}
                      className="text-emerald-300 hover:underline text-[11px]"
                    >
                      Open Full Studio →
                    </button>
                    <button
                      type="button"
                      onClick={() => setAiAnswer(null)}
                      className="text-zinc-400 hover:text-white text-[11px]"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className="text-xs sm:text-sm text-emerald-50 whitespace-pre-wrap leading-relaxed max-h-60 overflow-y-auto pr-1">
                  {aiAnswer.answer}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Header + Quick Actions */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-white tracking-tight">
            Organizational Memory Command Center
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Live database metrics · Ask CATALYST or uncover forgotten organizational knowledge
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => navigate('/ingest')}
            className="px-3.5 py-2 rounded-lg bg-black border border-emerald-900/60 text-xs font-medium text-emerald-100 hover:border-emerald-500/60 flex items-center gap-1.5"
          >
            <Upload className="h-3.5 w-3.5 text-emerald-400" />
            Quick Upload
          </button>
          <button
            type="button"
            onClick={() => navigate('/discovery')}
            className="px-3.5 py-2 rounded-lg bg-emerald-500/15 border border-emerald-500/40 text-xs font-medium text-emerald-200 hover:bg-emerald-500/25 flex items-center gap-1.5"
          >
            <Compass className="h-3.5 w-3.5 text-emerald-400" />
            Discover Forgotten Knowledge
          </button>
          <button
            type="button"
            onClick={() => navigate('/catalyst')}
            className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs flex items-center gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5" />
            Open CATALYST AI
          </button>
        </div>
      </div>

      {/* Date/Search Filters */}
      <div className="echo-surface rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-medium text-emerald-300">Filter Knowledge &amp; Timeline</div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-emerald-500/60 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter uploads..."
              className="pl-8 pr-2.5 py-2 rounded-lg bg-black border border-emerald-900/60 text-xs text-emerald-100 w-36"
            />
          </div>
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-2.5 py-2 rounded-lg bg-black border border-emerald-900/60 text-xs text-emerald-100"
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-2.5 py-2 rounded-lg bg-black border border-emerald-900/60 text-xs text-emerald-100"
          />
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-4 text-xs text-rose-200">
          {error}
        </div>
      )}

      {loading && !data ? (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="echo-surface rounded-xl h-24 animate-pulse" />
          ))}
        </div>
      ) : data && data.stats.total_documents === 0 && data.stats.total_projects === 0 ? (
        <div className="echo-surface rounded-2xl p-10 text-center space-y-3">
          <BookOpen className="h-10 w-10 text-emerald-400 mx-auto" />
          <h2 className="text-lg font-semibold text-white">Your Organization Memory Is Ready</h2>
          <p className="text-sm text-slate-400 max-w-lg mx-auto">
            No documents or projects have been added to this organization yet. Upload PDFs, DOCX files,
            or meeting transcripts to activate CATALYST AI and Forgotten Knowledge Discovery.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => navigate('/ingest')}
              className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs"
            >
              Ingest First Document
            </button>
          </div>
        </div>
      ) : (
        data && (
          <>
            {/* KPI Stats Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {statCards.map((card) => {
                const Icon = card.icon;
                return (
                  <div key={card.label} className="echo-surface rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-slate-400">{card.label}</span>
                      <Icon className={`h-4 w-4 ${card.color}`} />
                    </div>
                    <div className="text-2xl font-bold text-white font-display">
                      {formatNumber(card.value)}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Forgotten Knowledge Discovery Spotlight + Knowledge Growth */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              <div className="lg:col-span-2 echo-surface rounded-2xl p-5 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-4 w-4 text-emerald-400" />
                    <h2 className="text-sm font-semibold text-white">
                      Forgotten Knowledge Recommendations
                    </h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => navigate('/discovery')}
                    className="text-xs text-emerald-400 hover:text-emerald-300 flex items-center gap-1"
                  >
                    Explore All <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>

                {data.forgottenKnowledgeRecommendations.length === 0 ? (
                  <div className="text-xs text-slate-400 py-6 text-center bg-[#040905] rounded-xl border border-emerald-950/70">
                    No forgotten knowledge alerts yet. Run an analysis in Forgotten Knowledge Discovery.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {data.forgottenKnowledgeRecommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-xl bg-[#040905] border border-emerald-500/25 p-4 space-y-2 hover:border-emerald-500/40 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="px-2 py-0.5 text-[10px] font-semibold uppercase rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                            {rec.discovery_type.replace('_', ' ')}
                          </span>
                          <span className="text-xs font-mono text-emerald-300">
                            {Math.round(rec.relevance_score * 100)}% match
                          </span>
                        </div>
                        <h3 className="text-xs font-semibold text-white line-clamp-2">{rec.title}</h3>
                        <p className="text-[11px] text-slate-400 line-clamp-3">{rec.explanation}</p>
                        <div className="flex items-center justify-between pt-1 text-[11px]">
                          <span className="text-slate-500">
                            {rec.historical_date ? formatDate(rec.historical_date) : 'Historical'}
                          </span>
                          {rec.source_document_id && (
                            <button
                              type="button"
                              onClick={() => setPreviewDocId(rec.source_document_id)}
                              className="text-emerald-400 hover:underline truncate max-w-[170px]"
                            >
                              Open Source →
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Knowledge Growth Chart */}
              <div className="echo-surface rounded-2xl p-5 flex flex-col justify-between space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Knowledge Growth</h2>
                  {data.stats.open_conflicts > 0 && (
                    <button
                      type="button"
                      onClick={() => navigate('/conflicts')}
                      className="flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {data.stats.open_conflicts} conflict(s)
                    </button>
                  )}
                </div>

                {data.knowledgeGrowth.length === 0 ? (
                  <div className="text-xs text-slate-500 py-8 text-center">No growth history yet.</div>
                ) : (
                  <div className="flex items-end gap-2 h-40 pt-4">
                    {data.knowledgeGrowth.map((g) => {
                      const heightPct = Math.max(
                        12,
                        Math.round(((g.knowledge_units || g.documents) / maxGrowthUnits) * 100)
                      );
                      return (
                        <div key={g.period} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                          <span className="text-[10px] font-mono text-emerald-300">
                            {g.knowledge_units || g.documents}
                          </span>
                          <div
                            className="w-full rounded-t-md bg-gradient-to-t from-green-600/80 to-emerald-400/90"
                            style={{ height: `${heightPct}%` }}
                            title={`${g.period}: ${g.documents} docs, ${g.knowledge_units} units`}
                          />
                          <span className="text-[10px] text-slate-400 truncate max-w-full">
                            {g.period}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Bottom Grid: Recent Uploads, Decisions, Activity Timeline */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Recent Uploads */}
              <div className="echo-surface rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Recent Documents</h2>
                  <button
                    type="button"
                    onClick={() => navigate('/documents')}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    View Library
                  </button>
                </div>
                <div className="space-y-2">
                  {data.recentUploads.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => setPreviewDocId(doc.id)}
                      className="w-full text-left rounded-xl bg-[#040905] border border-emerald-950/70 hover:border-emerald-500/40 p-3 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-white truncate">{doc.title}</div>
                        <div className="text-[11px] text-slate-400 mt-0.5">
                          {doc.project_name || doc.category} · {doc.detected_language}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950/70 text-emerald-300 uppercase shrink-0">
                        {doc.file_extension}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              {/* Important Historical Decisions */}
              <div className="echo-surface rounded-2xl p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-sm font-semibold text-white">Historical Decisions</h2>
                  <button
                    type="button"
                    onClick={() => navigate('/decisions')}
                    className="text-xs text-emerald-400 hover:underline"
                  >
                    Decision Log
                  </button>
                </div>
                <div className="space-y-2">
                  {data.importantHistoricalDecisions.length === 0 ? (
                    <p className="text-xs text-slate-500 py-4">No decisions recorded yet.</p>
                  ) : (
                    data.importantHistoricalDecisions.map((dec) => (
                      <div
                        key={dec.id}
                        className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-white truncate">{dec.title}</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300">
                            {dec.status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 line-clamp-2">{dec.summary}</p>
                        <div className="text-[10px] text-slate-500">{formatDate(dec.decision_date)}</div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Activity Timeline */}
              <div className="echo-surface rounded-2xl p-5 space-y-3">
                <div className="flex items-center gap-2">
                  <Activity className="h-4 w-4 text-emerald-400" />
                  <h2 className="text-sm font-semibold text-white">Organizational Activity</h2>
                </div>
                <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
                  {data.recentActivities.map((act) => (
                    <div key={act.id} className="flex gap-2.5 text-xs border-l-2 border-emerald-500/30 pl-3">
                      <div className="min-w-0">
                        <div className="text-slate-200">{act.summary}</div>
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {act.actor_name || 'System'} · {formatDate(act.created_at)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )
      )}

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

