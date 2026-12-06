import { useCallback, useEffect, useState } from 'react';
import { Eye, FileText, RefreshCw, Search, Trash2, Upload } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { DocumentPreviewModal } from '../components/DocumentPreviewModal';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface DocumentRow {
  id: string;
  title: string;
  original_filename: string;
  file_extension: string;
  category: string;
  source_type: string;
  detected_language: string;
  processing_status: string;
  extraction_status: string;
  page_count: number;
  chunk_count: number;
  is_sample: boolean;
  document_date: string;
  created_at: string;
  project_name: string | null;
  uploaded_by_name: string | null;
}

export function DocumentsPage() {
  const { activeOrganizationId } = useAuth();
  const { formatDate } = useLanguage();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const [docs, setDocs] = useState<DocumentRow[]>([]);
  const [projects, setProjects] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState(searchParams.get('search') || '');
  const [category, setCategory] = useState('');
  const [projectId, setProjectId] = useState('');
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);

  const loadDocs = useCallback(async () => {
    if (!activeOrganizationId) return;
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams({ page: String(page), limit: '15' });
      if (search.trim()) qs.set('search', search.trim());
      if (category) qs.set('category', category);
      if (projectId) qs.set('projectId', projectId);
      if (status) qs.set('status', status);

      const res = await apiFetch<{
        documents: DocumentRow[];
        pagination: { page: number; limit: number; total: number };
      }>(`/documents?${qs.toString()}`);
      setDocs(res.documents);
      setTotal(res.pagination.total);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, [activeOrganizationId, category, page, projectId, search, status]);

  useEffect(() => {
    if (!activeOrganizationId) return;
    apiFetch<Array<{ id: string; name: string }>>(`/organizations/${activeOrganizationId}/projects`)
      .then(setProjects)
      .catch(() => {});
  }, [activeOrganizationId]);

  useEffect(() => {
    loadDocs();
  }, [loadDocs]);

  const handleReprocess = async (id: string) => {
    setNotice(null);
    try {
      await apiFetch(`/documents/${id}/reprocess`, { method: 'POST' });
      setNotice('Document reprocessed successfully.');
      loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reprocess failed.');
    }
  };

  const handleDelete = async (doc: DocumentRow) => {
    if (!window.confirm(`Delete "${doc.title}"? This action removes it from active search.`)) return;
    setNotice(null);
    try {
      await apiFetch(`/documents/${doc.id}`, { method: 'DELETE' });
      setNotice(`Deleted "${doc.title}".`);
      loadDocs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete document.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white">Document Library</h1>
          <p className="text-xs text-zinc-400 mt-1">
            Original source documents, multilingual metadata, page references, and extraction status
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate('/ingest')}
          className="px-4 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs flex items-center gap-1.5"
        >
          <Upload className="h-3.5 w-3.5" />
          Upload Document
        </button>
      </div>

      {/* Filters */}
      <div className="echo-surface rounded-2xl p-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="lg:col-span-2 relative">
          <Search className="h-4 w-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Search titles, filenames, or content..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
          />
        </div>

        <select
          value={category}
          onChange={(e) => {
            setPage(1);
            setCategory(e.target.value);
          }}
          className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
        >
          <option value="">All Categories</option>
          <option value="technical_solution">Technical Solution</option>
          <option value="architecture_spec">Architecture Spec</option>
          <option value="meeting_transcript">Meeting Transcript</option>
          <option value="incident_report">Incident Report</option>
          <option value="general">General</option>
        </select>

        <select
          value={projectId}
          onChange={(e) => {
            setPage(1);
            setProjectId(e.target.value);
          }}
          className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
        >
          <option value="">All Projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>

        <select
          value={status}
          onChange={(e) => {
            setPage(1);
            setStatus(e.target.value);
          }}
          className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
        >
          <option value="">All Statuses</option>
          <option value="completed">Completed</option>
          <option value="processing">Processing</option>
          <option value="pending">Pending</option>
          <option value="failed">Failed</option>
        </select>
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

      <div className="echo-surface rounded-2xl overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-[#040905] border-b border-emerald-950/70 text-slate-400">
              <tr>
                <th className="px-4 py-3 font-medium">Document</th>
                <th className="px-4 py-3 font-medium">Type / Lang</th>
                <th className="px-4 py-3 font-medium">Project</th>
                <th className="px-4 py-3 font-medium">Uploaded By</th>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-emerald-950/70/70">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-slate-400">
                    Loading documents...
                  </td>
                </tr>
              ) : docs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No documents match your current filters.
                  </td>
                </tr>
              ) : (
                docs.map((doc) => (
                  <tr key={doc.id} className="hover:bg-zinc-950/50">
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 text-emerald-400 shrink-0" />
                        <div>
                          <div className="font-medium text-white flex items-center gap-1.5">
                            <span>{doc.title}</span>
                            {doc.is_sample && (
                              <span className="px-1.5 py-0.5 text-[9px] rounded bg-amber-500/15 text-amber-300 border border-amber-500/30">
                                SAMPLE
                              </span>
                            )}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            {doc.original_filename} · {doc.page_count}p · {doc.chunk_count} chunks
                          </div>
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-300">
                      <span className="uppercase font-mono text-[11px]">{doc.file_extension}</span> ·{' '}
                      <span>{doc.detected_language}</span>
                    </td>
                    <td className="px-4 py-3 text-slate-300">{doc.project_name || 'General'}</td>
                    <td className="px-4 py-3 text-slate-400">{doc.uploaded_by_name || 'System'}</td>
                    <td className="px-4 py-3 text-slate-400">{formatDate(doc.document_date)}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                          doc.processing_status === 'completed'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : doc.processing_status === 'failed'
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {doc.processing_status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setPreviewDocId(doc.id)}
                          className="p-1.5 rounded bg-emerald-950/70 hover:bg-emerald-500/20 text-emerald-300"
                          title="Preview document"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReprocess(doc.id)}
                          className="p-1.5 rounded bg-emerald-950/70 hover:bg-green-500/20 text-green-300"
                          title="Reprocess document"
                        >
                          <RefreshCw className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDelete(doc)}
                          className="p-1.5 rounded bg-emerald-950/70 hover:bg-rose-500/20 text-rose-300"
                          title="Delete document"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-3 border-t border-emerald-950/70 flex items-center justify-between text-xs text-slate-400">
          <span>Total: {total} document(s)</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1}
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              className="px-3 py-1 rounded bg-zinc-950 border border-emerald-900/60 disabled:opacity-40"
            >
              Previous
            </button>
            <span>Page {page}</span>
            <button
              type="button"
              disabled={page * 15 >= total}
              onClick={() => setPage((p) => p + 1)}
              className="px-3 py-1 rounded bg-zinc-950 border border-emerald-900/60 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      </div>

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
    </div>
  );
}

