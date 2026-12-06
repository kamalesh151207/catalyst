import { useEffect, useState } from 'react';
import { Calendar, FileText, Globe, Layers, X } from 'lucide-react';
import { apiFetch } from '../api/client';
import { useLanguage } from '../context/LanguageContext';

interface DocumentChunk {
  id: string;
  chunk_index: number;
  page_number: number;
  section_title: string | null;
  content: string;
}

interface DocumentDetail {
  id: string;
  title: string;
  original_filename: string;
  file_extension: string;
  category: string;
  source_type: string;
  detected_language: string;
  processing_status: string;
  page_count: number;
  chunk_count: number;
  raw_text: string;
  is_sample: boolean;
  document_date: string;
  project_name: string | null;
  uploaded_by_name: string | null;
}

export function DocumentPreviewModal({
  documentId,
  onClose,
}: {
  documentId: string | null;
  onClose: () => void;
}) {
  const { formatDate } = useLanguage();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [chunks, setChunks] = useState<DocumentChunk[]>([]);

  useEffect(() => {
    if (!documentId) return;
    setLoading(true);
    setError(null);
    apiFetch<{ document: DocumentDetail; chunks: DocumentChunk[] }>(`/documents/${documentId}`)
      .then((res) => {
        setDoc(res.document);
        setChunks(res.chunks);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load document.'))
      .finally(() => setLoading(false));
  }, [documentId]);

  if (!documentId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="echo-surface w-full max-w-4xl max-h-[88vh] rounded-2xl flex flex-col overflow-hidden shadow-2xl">
        <div className="px-6 py-4 border-b border-emerald-950/70 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <FileText className="h-5 w-5 text-emerald-400 shrink-0" />
              <h2 className="text-base font-semibold text-white truncate">
                {doc?.title || 'Loading Document...'}
              </h2>
              {doc?.is_sample && (
                <span className="px-2 py-0.5 text-[10px] font-semibold rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  SAMPLE DATA
                </span>
              )}
            </div>
            {doc && (
              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400 mt-1">
                <span>{doc.original_filename}</span>
                {doc.project_name && <span className="text-emerald-300">{doc.project_name}</span>}
                <span className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" />
                  {formatDate(doc.document_date)}
                </span>
                <span className="flex items-center gap-1">
                  <Globe className="h-3.5 w-3.5" />
                  {doc.detected_language}
                </span>
                <span className="flex items-center gap-1">
                  <Layers className="h-3.5 w-3.5" />
                  {doc.page_count} page(s) · {doc.chunk_count} chunk(s)
                </span>
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-emerald-950/70"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading && <div className="text-sm text-slate-400">Loading original document & chunks...</div>}
          {error && (
            <div className="text-sm text-rose-300 bg-rose-500/10 border border-rose-500/30 p-3 rounded-lg">
              {error}
            </div>
          )}
          {!loading && !error && doc && (
            <>
              <div className="rounded-xl bg-[#040905] border border-emerald-950/70 p-4">
                <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400 mb-2">
                  Extracted Source Text
                </div>
                <pre className="text-xs text-slate-200 whitespace-pre-wrap font-sans leading-relaxed">
                  {doc.raw_text}
                </pre>
              </div>

              {chunks.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
                    Indexed Knowledge Units ({chunks.length})
                  </div>
                  {chunks.map((c) => (
                    <div
                      key={c.id}
                      className="rounded-lg bg-zinc-950/70 border border-emerald-950/70 p-3 text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between text-slate-400">
                        <span>
                          Chunk #{c.chunk_index + 1} · Page {c.page_number}
                          {c.section_title ? ` · ${c.section_title}` : ''}
                        </span>
                      </div>
                      <p className="text-slate-200 whitespace-pre-wrap">{c.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

