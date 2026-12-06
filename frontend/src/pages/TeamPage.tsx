import React, { useCallback, useEffect, useState } from 'react';
import { Building2, FolderPlus, Plus, Shield, Trash2, UserPlus, Users } from 'lucide-react';
import { apiFetch } from '../api/client';
import { OrgRole, useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface MemberRow {
  id: string;
  user_id: string;
  full_name: string;
  email: string;
  role: OrgRole;
  job_title: string;
  department: string;
  status: string;
  joined_at: string;
}

interface InvitationRow {
  id: string;
  email: string;
  role: OrgRole;
  status: string;
  expires_at: string;
}

interface ProjectRow {
  id: string;
  name: string;
  code: string;
  description: string;
  status: string;
  document_count: number;
  decision_count: number;
  is_sample: boolean;
}

export function TeamPage() {
  const { activeOrganizationId, activeRole, memberships, refreshAuth } = useAuth();
  const { formatDate } = useLanguage();

  const [members, setMembers] = useState<MemberRow[]>([]);
  const [invitations, setInvitations] = useState<InvitationRow[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [orgDetails, setOrgDetails] = useState<{
    name: string;
    description: string;
    industry: string;
  } | null>(null);

  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<OrgRole>('EMPLOYEE');
  const [inviteResult, setInviteResult] = useState<{
    inviteLink: string;
    message: string;
  } | null>(null);

  const [newProjName, setNewProjName] = useState('');
  const [newProjCode, setNewProjCode] = useState('');
  const [newProjDesc, setNewProjDesc] = useState('');

  const [newOrgName, setNewOrgName] = useState('');
  const [newOrgIndustry, setNewOrgIndustry] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isAdmin = activeRole === 'ADMIN';
  const canManageProjects = activeRole === 'ADMIN' || activeRole === 'MANAGER';

  const loadTeam = useCallback(async () => {
    if (!activeOrganizationId) return;
    try {
      const [memRes, orgRes, projRes] = await Promise.all([
        apiFetch<{ members: MemberRow[]; invitations: InvitationRow[] }>('/members'),
        apiFetch<{ name: string; description: string; industry: string }>(
          `/organizations/${activeOrganizationId}`
        ),
        apiFetch<ProjectRow[]>(`/organizations/${activeOrganizationId}/projects`),
      ]);
      setMembers(memRes.members);
      setInvitations(memRes.invitations);
      setOrgDetails(orgRes);
      setProjects(projRes);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load organization data.');
    }
  }, [activeOrganizationId]);

  useEffect(() => {
    loadTeam();
  }, [loadTeam]);

  const handleInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInviteResult(null);
    try {
      const res = await apiFetch<{
        inviteLink: string;
        emailDelivery: { message: string };
      }>('/members/invite', {
        method: 'POST',
        body: JSON.stringify({ email: inviteEmail.trim(), role: inviteRole }),
      });
      setInviteResult({
        inviteLink: res.inviteLink,
        message: res.emailDelivery.message,
      });
      setInviteEmail('');
      loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Invitation failed.');
    }
  };

  const handleRoleChange = async (memberId: string, role: OrgRole) => {
    setError(null);
    try {
      await apiFetch(`/members/${memberId}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role }),
      });
      setNotice('Updated member role.');
      loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update role.');
    }
  };

  const handleRemoveMember = async (memberId: string, name: string) => {
    if (!window.confirm(`Remove ${name} from this organization?`)) return;
    setError(null);
    try {
      await apiFetch(`/members/${memberId}`, { method: 'DELETE' });
      setNotice(`Removed ${name}.`);
      loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to remove member.');
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganizationId) return;
    setError(null);
    try {
      await apiFetch(`/organizations/${activeOrganizationId}/projects`, {
        method: 'POST',
        body: JSON.stringify({
          name: newProjName.trim(),
          code: newProjCode.trim().toUpperCase(),
          description: newProjDesc.trim(),
        }),
      });
      setNewProjName('');
      setNewProjCode('');
      setNewProjDesc('');
      setNotice('Project created.');
      loadTeam();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create project.');
    }
  };

  const handleCreateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch('/organizations', {
        method: 'POST',
        body: JSON.stringify({
          name: newOrgName.trim(),
          industry: newOrgIndustry.trim(),
        }),
      });
      setNewOrgName('');
      setNewOrgIndustry('');
      await refreshAuth();
      setNotice('New organization created and activated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create organization.');
    }
  };

  const handleUpdateOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeOrganizationId || !orgDetails) return;
    try {
      await apiFetch(`/organizations/${activeOrganizationId}`, {
        method: 'PATCH',
        body: JSON.stringify(orgDetails),
      });
      await refreshAuth();
      setNotice('Organization details updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update organization.');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white flex items-center gap-2">
          <Users className="h-6 w-6 text-emerald-400" />
          <span>Team & Organization Management</span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          Multi-tenant isolation, RBAC roles (ADMIN, MANAGER, EMPLOYEE), invitations, and projects
        </p>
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

      {/* Team Directory + Invite Member */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 echo-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white">Team Directory ({members.length})</h2>
          <div className="space-y-2">
            {members.map((m) => (
              <div
                key={m.id}
                className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">{m.full_name}</div>
                  <div className="text-slate-400">{m.email}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5">
                    {m.job_title || 'Team Member'} {m.department ? `· ${m.department}` : ''} · Joined{' '}
                    {formatDate(m.joined_at)}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {isAdmin ? (
                    <>
                      <select
                        value={m.role}
                        onChange={(e) => handleRoleChange(m.id, e.target.value as OrgRole)}
                        className="px-2.5 py-1.5 rounded-lg bg-zinc-950 border border-emerald-900/60 text-xs text-emerald-300"
                      >
                        <option value="ADMIN">ADMIN</option>
                        <option value="MANAGER">MANAGER</option>
                        <option value="EMPLOYEE">EMPLOYEE</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => handleRemoveMember(m.id, m.full_name)}
                        className="p-1.5 rounded-lg bg-zinc-950 border border-emerald-900/60 text-slate-400 hover:text-rose-400"
                        title="Remove member"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 text-[11px]">
                      {m.role}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>

          {invitations.length > 0 && (
            <div className="pt-3 border-t border-emerald-950/70 space-y-2">
              <div className="text-xs font-semibold text-slate-400">Pending Invitations</div>
              {invitations.map((inv) => (
                <div
                  key={inv.id}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-[#040905] border border-emerald-950/70 text-xs"
                >
                  <span className="text-slate-200">{inv.email}</span>
                  <span className="text-emerald-300">{inv.role}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Invite Member Form */}
        <div className="echo-surface rounded-2xl p-5 space-y-4">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <UserPlus className="h-4 w-4 text-emerald-400" />
            Invite Member
          </div>
          {!isAdmin ? (
            <div className="text-xs text-slate-400 flex items-center gap-2">
              <Shield className="h-4 w-4 text-amber-400" />
              Only Organization Admins can invite new members or change roles.
            </div>
          ) : (
            <form onSubmit={handleInvite} className="space-y-3">
              <input
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="colleague@company.com"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
                required
              />
              <select
                value={inviteRole}
                onChange={(e) => setInviteRole(e.target.value as OrgRole)}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              >
                <option value="EMPLOYEE">EMPLOYEE</option>
                <option value="MANAGER">MANAGER</option>
                <option value="ADMIN">ADMIN</option>
              </select>
              <button
                type="submit"
                className="w-full py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-xs"
              >
                Generate Invitation
              </button>
            </form>
          )}

          {inviteResult && (
            <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs space-y-1.5">
              <div className="text-emerald-200">{inviteResult.message}</div>
              <input
                type="text"
                readOnly
                value={inviteResult.inviteLink}
                className="w-full px-2 py-1 rounded bg-[#040905] border border-emerald-900/60 text-[11px] font-mono text-emerald-300"
              />
            </div>
          )}
        </div>
      </div>

      {/* Projects & Organization Settings */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="echo-surface rounded-2xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <FolderPlus className="h-4 w-4 text-emerald-400" />
            Projects ({projects.length})
          </h2>
          {canManageProjects && (
            <form onSubmit={handleCreateProject} className="space-y-2.5">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={newProjName}
                  onChange={(e) => setNewProjName(e.target.value)}
                  placeholder="Project Name"
                  className="col-span-2 px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
                  required
                />
                <input
                  type="text"
                  value={newProjCode}
                  onChange={(e) => setNewProjCode(e.target.value)}
                  placeholder="CODE"
                  className="px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white uppercase"
                  required
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newProjDesc}
                  onChange={(e) => setNewProjDesc(e.target.value)}
                  placeholder="Description..."
                  className="flex-1 px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
                />
                <button
                  type="submit"
                  className="px-3 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-semibold text-emerald-200 flex items-center gap-1"
                >
                  <Plus className="h-3.5 w-3.5" /> Add
                </button>
              </div>
            </form>
          )}
          <div className="space-y-2 text-xs">
            {projects.map((p) => (
              <div
                key={p.id}
                className="rounded-xl bg-[#040905] border border-emerald-950/70 p-3 flex items-center justify-between"
              >
                <div>
                  <div className="font-semibold text-white">
                    {p.name} <span className="font-mono text-emerald-400">({p.code})</span>
                  </div>
                  <div className="text-slate-400">{p.description}</div>
                </div>
                <span className="text-[11px] text-slate-400">
                  {p.document_count} docs · {p.decision_count} decisions
                </span>
              </div>
            ))}
          </div>
        </div>

        {/* Organization Settings & Create Another Org */}
        <div className="space-y-5">
          {orgDetails && isAdmin && (
            <form onSubmit={handleUpdateOrg} className="echo-surface rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-semibold text-white flex items-center gap-2">
                <Building2 className="h-4 w-4 text-emerald-400" />
                Active Organization Settings
              </h2>
              <input
                type="text"
                value={orgDetails.name}
                onChange={(e) => setOrgDetails({ ...orgDetails, name: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              />
              <input
                type="text"
                value={orgDetails.industry}
                onChange={(e) => setOrgDetails({ ...orgDetails, industry: e.target.value })}
                placeholder="Industry"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              />
              <textarea
                rows={2}
                value={orgDetails.description}
                onChange={(e) => setOrgDetails({ ...orgDetails, description: e.target.value })}
                placeholder="Organization description"
                className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              />
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-500/20 border border-emerald-400/40 text-xs font-semibold text-emerald-200"
              >
                Save Organization Settings
              </button>
            </form>
          )}

          <form onSubmit={handleCreateOrg} className="echo-surface rounded-2xl p-5 space-y-3">
            <h2 className="text-sm font-semibold text-white">
              Create Additional Organization ({memberships.length} joined)
            </h2>
            <input
              type="text"
              value={newOrgName}
              onChange={(e) => setNewOrgName(e.target.value)}
              placeholder="New Organization Name"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
            <input
              type="text"
              value={newOrgIndustry}
              onChange={(e) => setNewOrgIndustry(e.target.value)}
              placeholder="Industry (Optional)"
              className="w-full px-3 py-2 text-xs rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-zinc-950 border border-emerald-900/60 text-xs text-emerald-300 hover:border-emerald-500/50"
            >
              Create New Organization
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

