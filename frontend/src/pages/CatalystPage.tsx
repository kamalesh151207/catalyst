import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Code2,
  Cpu,
  FileText,
  Globe,
  Languages,
  MessageSquarePlus,
  Mic,
  Presentation,
  Send,
  Sparkles,
  Square,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { VoiceOrbPanel } from '../components/VoiceOrbPanel';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useVoice } from '../context/VoiceContext';

interface Citation {
  index?: number;
  documentId: string;
  documentTitle: string;
  originalFilename?: string;
  pageNumber: number;
  sectionTitle?: string | null;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  language_code: string;
  citations?: Citation[];
  voice_used?: boolean;
  created_at: string;
}

interface ConversationSummary {
  id: string;
  title: string;
  language_code: string;
  message_count: number;
  updated_at: string;
}

export function CatalystPage() {
  const { activeOrganizationId, systemHealth, voicePreferences } = useAuth();
  const { selectedLanguage, setSelectedLanguage, languages, formatDate } = useLanguage();
  const {
    voiceState,
    micSupported,
    lastExchange,
    activeConversationId,
    setActiveConversationId,
    startManualListening,
    speakResponse,
    stopSpeaking,
  } = useVoice();
  const [searchParams] = useSearchParams();

  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState(searchParams.get('q') || '');
  const initialTool = (searchParams.get('tool') as 'chat' | 'gemini' | 'gamma' | 'code' | 'translate') || 'chat';
  const [activeTool, setActiveTool] = useState<'chat' | 'gemini' | 'gamma' | 'code' | 'translate'>(initialTool);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const syncedExchangeIdRef = useRef<string | null>(null);

  const loadConversations = useCallback(async () => {
    if (!activeOrganizationId) return;
    try {
      const list = await apiFetch<ConversationSummary[]>('/ai/conversations');
      setConversations(list);
    } catch {
      // ignore
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  // Append "Hey Catalyst" / voice exchanges directly into the chat thread
  useEffect(() => {
    if (!lastExchange || syncedExchangeIdRef.current === lastExchange.id) return;
    syncedExchangeIdRef.current = lastExchange.id;

    setMessages((prev) => [
      ...prev,
      {
        id: `voice-u-${lastExchange.id}`,
        role: 'user',
        content: lastExchange.transcript,
        language_code: lastExchange.languageCode,
        voice_used: true,
        created_at: new Date().toISOString(),
      },
      {
        id: lastExchange.id,
        role: 'assistant',
        content: lastExchange.responseText,
        language_code: lastExchange.languageCode,
        citations: lastExchange.citations,
        voice_used: true,
        created_at: new Date().toISOString(),
      },
    ]);
    loadConversations();
  }, [lastExchange, loadConversations]);

  const openConversation = async (id: string) => {
    setError(null);
    try {
      const data = await apiFetch<{ conversation: ConversationSummary; messages: ChatMessage[] }>(
        `/ai/conversations/${id}`
      );
      setActiveConversationId(id);
      setMessages(data.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load conversation.');
    }
  };

  const handleDeleteConv = async (id: string) => {
    try {
      await apiFetch(`/ai/conversations/${id}`, { method: 'DELETE' });
      if (activeConversationId === id) {
        setActiveConversationId(null);
        setMessages([]);
      }
      loadConversations();
    } catch {
      // ignore
    }
  };

  const handleSend = async (e?: React.FormEvent, overrideText?: string) => {
    e?.preventDefault();
    const text = (overrideText ?? input).trim();
    if (!text || sending) return;

    setError(null);
    setSending(true);

    const optimisticUser: ChatMessage = {
      id: `tmp-${Date.now()}`,
      role: 'user',
      content: text,
      language_code: selectedLanguage,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);
    if (!overrideText) setInput('');

    try {
      const toolPrefix =
        activeTool === 'gamma'
          ? '[GAMMA SLIDE DECK MODE: Structure the answer as a clean presentation outline with Slide 1, Slide 2, Slide 3, bullet points, and visual layout suggestions] '
          : activeTool === 'code'
          ? '[CODE ARCHITECT MODE: Provide clean, production-ready code blocks, architecture notes, and debugging steps] '
          : activeTool === 'gemini'
          ? '[GEMINI DEEP RESEARCH MODE: Provide thorough multi-angle analysis with verified organizational citations] '
          : activeTool === 'translate'
          ? '[MULTILINGUAL TRANSLATOR MODE: Translate clearly and preserve technical accuracy] '
          : '';

      const res = await apiFetch<{
        conversationId: string;
        messageId: string;
        answer: string;
        responseLanguage: string;
        citations: Citation[];
      }>('/ai/chat', {
        method: 'POST',
        body: JSON.stringify({
          conversationId: activeConversationId,
          message: `${toolPrefix}${text}`,
          languageCode: selectedLanguage,
          mode: 'text',
        }),
      });

      setActiveConversationId(res.conversationId);
      setMessages((prev) => [
        ...prev,
        {
          id: res.messageId,
          role: 'assistant',
          content: res.answer,
          language_code: res.responseLanguage,
          citations: res.citations,
          created_at: new Date().toISOString(),
        },
      ]);
      loadConversations();

      if (voicePreferences?.voice_response_enabled === true && voiceState === 'wake_listening') {
        speakResponse(res.answer, res.responseLanguage);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'CATALYST request failed.');
    } finally {
      setSending(false);
    }
  };

  const isListeningNow = voiceState === 'listening' || voiceState === 'activated';

  const toolTabs = [
    { id: 'chat' as const, label: 'ChatGPT Mode', icon: Sparkles, hint: 'Ask anything or brainstorm' },
    { id: 'gemini' as const, label: 'Gemini Research', icon: Cpu, hint: 'Deep analysis & citations' },
    { id: 'gamma' as const, label: 'Gamma Slides', icon: Presentation, hint: 'Generate slide decks' },
    { id: 'code' as const, label: 'Code Architect', icon: Code2, hint: 'Write & debug code' },
    { id: 'translate' as const, label: 'Translator', icon: Languages, hint: 'Translate 30+ languages' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-white flex items-center gap-2">
            <Sparkles className="h-5 w-5 text-emerald-400" />
            <span>CATALYST AI Studio</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-0.5">
            All-in-one AI (ChatGPT · Gemini · Gamma · Code) · Say &quot;Hey Catalyst&quot; in 30+ languages
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Globe className="h-3.5 w-3.5 text-emerald-400" />
          <select
            aria-label="Language"
            value={selectedLanguage}
            onChange={(e) => setSelectedLanguage(e.target.value)}
            className="px-2.5 py-1.5 text-xs rounded-lg bg-black border border-emerald-900/60 text-white"
          >
            <option value="auto">Auto Language</option>
            {languages.map((l) => (
              <option key={l.code} value={l.code}>
                {l.name} ({l.native_name})
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* All-in-One AI Tool Mode Bar */}
      <div className="flex flex-wrap gap-2">
        {toolTabs.map((tool) => {
          const Icon = tool.icon;
          const active = activeTool === tool.id;
          return (
            <button
              key={tool.id}
              type="button"
              onClick={() => setActiveTool(tool.id)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition-all ${
                active
                  ? 'bg-emerald-500 text-black border-emerald-400 shadow-[0_0_14px_rgba(16,185,129,0.28)]'
                  : 'bg-[#07100a] border-emerald-950 text-emerald-100 hover:border-emerald-500/50'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{tool.label}</span>
            </button>
          );
        })}
      </div>

      {systemHealth && !systemHealth.geminiConfigured && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            Add <code className="px-1 py-0.5 rounded bg-black/40 font-mono">GEMINI_API_KEY</code> in{' '}
            <code className="px-1 py-0.5 rounded bg-black/40 font-mono">backend/.env</code> and restart
            the backend to enable AI replies.
          </span>
        </div>
      )}

      {/* Compact "Hey Catalyst" Voice Bar */}
      <VoiceOrbPanel />

      {/* Chat & History */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-4">
        <div className="echo-surface rounded-xl p-3.5 space-y-2.5 lg:max-h-[560px] flex flex-col">
          <button
            type="button"
            onClick={() => {
              setActiveConversationId(null);
              setMessages([]);
            }}
            className="w-full py-2 px-3 rounded-lg bg-emerald-500/15 border border-emerald-400/40 text-xs font-semibold text-emerald-200 flex items-center justify-center gap-1.5"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
            New Chat
          </button>

          <div className="flex-1 overflow-y-auto space-y-1.5">
            {conversations.length === 0 ? (
              <p className="text-xs text-slate-500 px-1">No conversations yet.</p>
            ) : (
              conversations.map((c) => (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg text-xs border ${
                    activeConversationId === c.id
                      ? 'bg-emerald-500/15 border-emerald-500/40 text-white'
                      : 'bg-[#040905] border-emerald-950/70 text-slate-300 hover:border-emerald-900/60'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => openConversation(c.id)}
                    className="text-left min-w-0 flex-1"
                  >
                    <div className="truncate font-medium">{c.title}</div>
                    <div className="text-[10px] text-slate-500">{formatDate(c.updated_at)}</div>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConv(c.id)}
                    className="opacity-60 hover:opacity-100 text-slate-400 hover:text-rose-400"
                    aria-label="Delete conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Main Chat Area */}
        <div className="lg:col-span-3 echo-surface rounded-xl p-4 flex flex-col h-[560px]">
          <div className="flex-1 overflow-y-auto space-y-3.5 pr-1">
            {messages.length === 0 && (
              <div className="h-full flex flex-col items-center justify-center text-center px-4 space-y-3">
                <Sparkles className="h-8 w-8 text-emerald-400" />
                <div>
                  <h2 className="text-sm font-semibold text-white">
                    Ask CATALYST Anything From Organizational Memory
                  </h2>
                  <p className="text-xs text-slate-400 max-w-md mt-1">
                    Click the mic button to speak, or enable &quot;Hey Catalyst&quot; above and call
                    it hands-free.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2">
                  {[
                    'Find the previous database performance solution from Orion',
                    'What decisions exist for Atlas gateway timeouts?',
                  ].map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => handleSend(undefined, q)}
                      className="text-xs px-3 py-1.5 rounded-full bg-zinc-950 border border-emerald-900/60 text-slate-300 hover:border-emerald-500/50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[85%] rounded-xl p-3.5 text-sm space-y-2 ${
                    m.role === 'user'
                      ? 'bg-emerald-500/15 border border-emerald-500/30 text-white'
                      : 'bg-[#040905] border border-emerald-950/70 text-slate-100'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
                    <span className="font-semibold text-emerald-300">
                      {m.role === 'user' ? (m.voice_used ? 'You (Voice)' : 'You') : 'CATALYST'}
                    </span>
                    {m.role === 'assistant' && (
                      <div className="flex items-center gap-2">
                        {voiceState === 'speaking' ? (
                          <button
                            type="button"
                            onClick={stopSpeaking}
                            className="text-rose-400 hover:text-rose-300 flex items-center gap-1"
                          >
                            <Square className="h-3 w-3" /> Stop
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => speakResponse(m.content, m.language_code)}
                            title="Read aloud"
                            className="text-emerald-400 hover:text-emerald-300"
                          >
                            <Volume2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="whitespace-pre-wrap leading-relaxed text-xs sm:text-sm">
                    {m.content}
                  </div>

                  {m.citations && m.citations.length > 0 && (
                    <div className="pt-2 border-t border-emerald-950/70 flex flex-wrap gap-1.5">
                      {m.citations.map((cit, idx) => (
                        <button
                          key={`${cit.documentId}-${idx}`}
                          type="button"
                          onClick={() => setPreviewDocId(cit.documentId)}
                          className="text-[11px] px-2 py-1 rounded-md bg-zinc-950 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/15 flex items-center gap-1"
                        >
                          <FileText className="h-3 w-3 shrink-0" />
                          <span>
                            {cit.documentTitle} · p.{cit.pageNumber}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {error && (
            <div className="mt-2 rounded-lg bg-rose-500/10 border border-rose-500/30 p-2.5 text-xs text-rose-200">
              {error}
            </div>
          )}

          <form onSubmit={handleSend} className="mt-3 pt-3 border-t border-emerald-950/70 flex gap-2">
            <button
              type="button"
              onClick={startManualListening}
              disabled={!micSupported || isListeningNow}
              title={micSupported ? 'Click and speak your question' : 'Speech recognition unsupported'}
              aria-label="Speak question"
              className={`px-3.5 py-2.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 shrink-0 disabled:opacity-50 ${
                isListeningNow
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-200'
                  : 'bg-zinc-950 border-emerald-900/60 text-emerald-300 hover:border-emerald-500/50'
              }`}
            >
              <Mic className="h-4 w-4" />
              <span className="hidden sm:inline">{isListeningNow ? 'Listening...' : 'Speak'}</span>
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type your question or click Speak..."
              className="flex-1 px-4 py-2.5 rounded-xl bg-[#040905] border border-emerald-900/60 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-emerald-400"
            />

            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black font-semibold text-sm flex items-center gap-1.5 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              {sending ? '...' : 'Ask'}
            </button>
          </form>
        </div>
      </div>

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}
