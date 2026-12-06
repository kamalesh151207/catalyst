import React, { useState } from 'react';
import { ArrowRight, Building2, CheckCircle2, FolderPlus } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export function OnboardingPage() {
  const { user, memberships, activeOrganizationId, activeRole } = useAuth();
  const navigate = useNavigate();

  const [projectName, setProjectName] = useState('');
  const [projectCode, setProjectCode] = useState('');
  const [projectDesc, setProjectDesc] = useState('');
  const [saving, setSaving] = useState(false);
  const [createdProject, setCreatedProject] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOrg = memberships.find((m) => m.organizationId === activeOrganizationId);
  const canCreateProject = activeRole === 'ADMIN' || activeRole === 'MANAGER';

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganizationId) return;
    setSaving(true);
    setError(null);
    try {
      await apiFetch(`/organizations/${activeOrganizationId}/projects`, {
        method: 'POST',
        body: JSON.stringify({
          name: projectName.trim(),
          code: projectCode.trim().toUpperCase(),
          description: projectDesc.trim(),
        }),
      });
      setCreatedProject(projectName.trim());
      setProjectName('');
      setProjectCode('');
      setProjectDesc('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#030604] flex items-center justify-center p-4">
      <div className="w-full max-w-2xl echo-surface rounded-2xl p-8 space-y-6">
        <div className="flex items-center justify-between gap-4">
          <div>
            <span className="text-xs font-semibold uppercase tracking-wider text-emerald-400">
              Organization Onboarding
            </span>
            <h1 className="text-2xl font-bold text-white mt-1">
              Welcome to CATALYST, {user?.fullName}
            </h1>
            <p className="text-sm text-slate-400 mt-1">
              Workspace: <span className="text-slate-200 font-medium">{activeOrg?.organizationName}</span> · Role:{' '}
              <span className="text-emerald-300 font-medium">{activeRole}</span>
            </p>
          </div>
          <Building2 className="h-10 w-10 text-emerald-400 shrink-0" />
        </div>

        {canCreateProject && (
          <form
            onSubmit={handleCreateProject}
            className="rounded-xl bg-[#040905] border border-emerald-950/70 p-5 space-y-3"
          >
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <FolderPlus className="h-4 w-4 text-emerald-400" />
              Create Your First Project (Optional)
            </div>
            {error && <div className="text-xs text-rose-300">{error}</div>}
            {createdProject && (
              <div className="text-xs text-emerald-300 flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Project "{createdProject}" created!
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                type="text"
                placeholder="Project Name (e.g. Core API)"
                value={projectName}
                onChange={(e) => setProjectName(e.target.value)}
                className="sm:col-span-2 px-3 py-2 text-sm rounded-lg bg-zinc-950 border border-emerald-900/60 text-white"
                required
              />
              <input
                type="text"
                placeholder="Code (CORE)"
                value={projectCode}
                onChange={(e) => setProjectCode(e.target.value)}
                className="px-3 py-2 text-sm rounded-lg bg-zinc-950 border border-emerald-900/60 text-white uppercase"
                required
              />
            </div>
            <input
              type="text"
              placeholder="Short description..."
              value={projectDesc}
              onChange={(e) => setProjectDesc(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-zinc-950 border border-emerald-900/60 text-white"
            />
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/30"
            >
              {saving ? 'Creating...' : 'Create Project'}
            </button>
          </form>
        )}

        <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
          <button
            type="button"
            onClick={() => navigate('/ingest')}
            className="px-4 py-2.5 rounded-lg bg-zinc-950 border border-emerald-900/60 text-sm text-slate-200 hover:border-emerald-500/50"
          >
            Upload Documents
          </button>
          <button
            type="button"
            onClick={() => navigate('/dashboard')}
            className="px-5 py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-sm flex items-center gap-2"
          >
            Continue to CATALYST Dashboard
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}

