import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  FolderUp,
  RefreshCw,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiFetch, getActiveOrganizationHeader } from '../api/client';
import { useAuth } from '../context/AuthContext';

interface ProjectItem {
  id: string;
  name: string;
  code: string;
}

interface IngestedDoc {
  id: string;
  title: string;
  original_filename: string;
  processing_status: 'pending' | 'processing' | 'completed' | 'failed';
  extraction_status: string;
  processing_error?: string | null;
  detected_language: string;
  chunk_count: number;
  page_count: number;
}

export function IngestionPage() {
  const { activeOrganizationId } = useAuth();
  const [projects, setProjects] = useState<ProjectItem[]>([]);
  const [mode, setMode] = useState<'files' | 'manual'>('files');
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [projectId, setProjectId] = useState('');
  const [category, setCategory] = useState('technical_solution');
  const [sourceType, setSourceType] = useState<'transcript' | 'manual'>('transcript');
  const [manualTitle, setManualTitle] = useState('');
  const [manualContent, setManualContent] = useState('');
  const [documentDate, setDocumentDate] = useState('');

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<IngestedDoc[]>([]);

  useEffect(() => {
    if (!activeOrganizationId) return;
    apiFetch<ProjectItem[]>(`/organizations/${activeOrganizationId}/projects`)
      .then((rows) => setProjects(rows))
      .catch(() => {});
  }, [activeOrganizationId]);

  const handleFileUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedFiles.length === 0) {
      setError('Select at least one PDF, DOCX, or TXT file.');
      return;
    }
    setError(null);
    setUploading(true);
    setProgress(25);

    try {
      const formData = new FormData();
      selectedFiles.forEach((f) => formData.append('files', f));
      if (projectId) formData.append('projectId', projectId);
      formData.append('category', category);
      if (documentDate) formData.append('documentDate', documentDate);

      setProgress(65);
      const res = await apiFetch<{ documents: IngestedDoc[] }>('/documents/upload', {
        method: 'POST',
        headers: {
          ...(getActiveOrganizationHeader()
            ? { 'X-Organization-Id': getActiveOrganizationHeader()! }
            : {}),
        },
        body: formData,
      });
      setProgress(100);
      setResults((prev) => [...res.documents, ...prev]);
      setSelectedFiles([]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed.');
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleManualIngest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUploading(true);
    setProgress(50);
    try {
      const res = await apiFetch<{ documents: IngestedDoc[] }>('/documents/upload', {
        method: 'POST',
        body: JSON.stringify({
          title: manualTitle.trim(),
          content: manualContent.trim(),
          projectId: projectId || null,
          category,
          sourceType,
          documentDate: documentDate || undefined,
        }),
      });
      setProgress(100);
      setResults((prev) => [...res.documents, ...prev]);
      setManualTitle('');
      setManualContent('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to ingest knowledge.');
      setProgress(0);
    } finally {
      setUploading(false);
    }
  };

  const handleRetry = async (docId: string) => {
    try {
      await apiFetch(`/documents/${docId}/reprocess`, { method: 'POST' });
      const updated = await apiFetch<{ document: IngestedDoc }>(`/documents/${docId}`);
      setResults((prev) => prev.map((d) => (d.id === docId ? updated.document : d)));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Retry failed.');
    }
  };

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-white">Knowledge Ingestion</h1>
        <p className="text-xs text-slate-400 mt-1">
          Securely upload PDF, DOCX, TXT, meeting transcripts, or manual records for text extraction,
          chunking, multilingual detection, and vector indexing.
        </p>
      </div>

      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => setMode('files')}
          className={`px-4 py-2 rounded-lg text-xs font-medium border ${
            mode === 'files'
              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
              : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
          }`}
        >
          Upload Files (PDF, DOCX, TXT)
        </button>
        <button
          type="button"
          onClick={() => setMode('manual')}
          className={`px-4 py-2 rounded-lg text-xs font-medium border ${
            mode === 'manual'
              ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
              : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
          }`}
        >
          Meeting Transcript / Manual Entry
        </button>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="echo-surface rounded-2xl p-6 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Project Association
            </label>
            <select
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="">General Organization Knowledge</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.code})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Category</label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="technical_solution">Technical Solution</option>
              <option value="architecture_spec">Architecture Spec</option>
              <option value="meeting_transcript">Meeting Transcript</option>
              <option value="incident_report">Incident Report / Postmortem</option>
              <option value="decision_record">Decision Record</option>
              <option value="general">General Document</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Document Historical Date (Optional)
            </label>
            <input
              type="date"
              value={documentDate}
              onChange={(e) => setDocumentDate(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
          </div>
        </div>

        {mode === 'files' ? (
          <form onSubmit={handleFileUpload} className="space-y-4">
            <label className="block border-2 border-dashed border-emerald-900/60 hover:border-emerald-500/50 rounded-2xl p-8 text-center cursor-pointer bg-[#040905]/60">
              <FolderUp className="h-10 w-10 text-emerald-400 mx-auto mb-2" />
              <div className="text-sm font-medium text-white">
                Click to select PDF, DOCX, TXT, or Markdown files (up to 10 files, 25MB each)
              </div>
              <div className="text-xs text-slate-400 mt-1">
                Files are stored securely outside public web directories with strict tenant isolation.
              </div>
              <input
                type="file"
                multiple
                accept=".pdf,.docx,.txt,.md"
                onChange={(e) => setSelectedFiles(Array.from(e.target.files || []))}
                className="hidden"
              />
            </label>

            {selectedFiles.length > 0 && (
              <div className="space-y-1.5">
                {selectedFiles.map((f) => (
                  <div
                    key={f.name}
                    className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#040905] border border-emerald-950/70 text-xs"
                  >
                    <span className="text-slate-200 flex items-center gap-2">
                      <FileText className="h-4 w-4 text-emerald-400" />
                      {f.name}
                    </span>
                    <span className="text-slate-400">{Math.round(f.size / 1024)} KB</span>
                  </div>
                ))}
              </div>
            )}

            {uploading && (
              <div className="space-y-1">
                <div className="h-2 rounded-full bg-emerald-950/70 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-emerald-400 to-green-500 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <div className="text-[11px] text-emerald-300">
                  Extracting pages, chunking, and indexing...
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={uploading || selectedFiles.length === 0}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-sm flex items-center gap-2 disabled:opacity-50"
            >
              <Upload className="h-4 w-4" />
              {uploading ? 'Processing...' : 'Upload & Extract Knowledge'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleManualIngest} className="space-y-4">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setSourceType('transcript')}
                className={`px-3 py-1.5 rounded-lg text-xs border ${
                  sourceType === 'transcript'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
                }`}
              >
                Meeting Transcript
              </button>
              <button
                type="button"
                onClick={() => setSourceType('manual')}
                className={`px-3 py-1.5 rounded-lg text-xs border ${
                  sourceType === 'manual'
                    ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                    : 'bg-zinc-950 border-emerald-900/60 text-slate-400'
                }`}
              >
                Manual Knowledge Note
              </button>
            </div>

            <input
              type="text"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              placeholder="Title (e.g. Incident Postmortem or Engineering Sync Notes)"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />

            <textarea
              rows={8}
              value={manualContent}
              onChange={(e) => setManualContent(e.target.value)}
              placeholder="Paste meeting transcript or technical notes in any language (English, Tamil, Hindi, Tanglish, etc.)..."
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />

            <button
              type="submit"
              disabled={uploading}
              className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-sm disabled:opacity-50"
            >
              {uploading ? 'Indexing...' : 'Save & Index Knowledge'}
            </button>
          </form>
        )}
      </div>

      {/* Ingestion Results */}
      {results.length > 0 && (
        <div className="echo-surface rounded-2xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white">Processing History (Current Session)</h2>
          <div className="space-y-2">
            {results.map((doc) => (
              <div
                key={doc.id}
                className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 flex flex-wrap items-center justify-between gap-3"
              >
                <div>
                  <div className="text-xs font-semibold text-white">{doc.title}</div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    {doc.original_filename} · Language: {doc.detected_language} · {doc.page_count}{' '}
                    page(s) · {doc.chunk_count} chunks
                  </div>
                  {doc.processing_error && (
                    <div className="text-[11px] text-rose-300 mt-1">{doc.processing_error}</div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-medium border ${
                      doc.processing_status === 'completed'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : doc.processing_status === 'failed'
                        ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                        : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                    }`}
                  >
                    {doc.processing_status === 'completed' ? (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5" />
                    )}
                    {doc.processing_status}
                  </span>
                  {doc.processing_status === 'failed' && (
                    <button
                      type="button"
                      onClick={() => handleRetry(doc.id)}
                      className="px-2.5 py-1 rounded-lg bg-emerald-950/70 text-xs text-emerald-300 flex items-center gap-1"
                    >
                      <RefreshCw className="h-3 w-3" /> Retry
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

