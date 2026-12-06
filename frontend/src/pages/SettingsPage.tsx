import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  KeyRound,
  LogOut,
  Mic,
  Monitor,
  Settings,
  Shield,
  Trash2,
  User,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';

interface SessionRow {
  id: string;
  user_agent: string;
  ip_address: string;
  remember_me: boolean;
  expires_at: string;
  created_at: string;
}

export function SettingsPage() {
  const {
    user,
    memberships,
    activeOrganizationId,
    activeRole,
    voicePreferences,
    refreshAuth,
    systemHealth,
    logout,
    deleteAccount,
    deleteCompany,
  } = useAuth();
  const { languages, formatDate, t } = useLanguage();
  const navigate = useNavigate();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [contactNumber, setContactNumber] = useState(user?.contactNumber || '');
  const [preferredLanguage, setPreferredLanguage] = useState(user?.preferredLanguage || 'auto');
  const [voiceResponseEnabled, setVoiceResponseEnabled] = useState(
    voicePreferences?.voice_response_enabled ?? true
  );
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [currentSessionId, setCurrentSessionId] = useState('');
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [confirmDeleteText, setConfirmDeleteText] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState<'account' | 'company' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const activeOrg = memberships.find((m) => m.organizationId === activeOrganizationId);
  const isCompanyUser = user?.accountType === 'company' || activeRole === 'ADMIN';

  const loadSessions = () => {
    apiFetch<{ currentSessionId: string; sessions: SessionRow[] }>('/auth/sessions')
      .then((res) => {
        setCurrentSessionId(res.currentSessionId);
        setSessions(res.sessions);
      })
      .catch(() => {});
  };

  useEffect(() => {
    if (user) {
      setFullName(user.fullName);
      setContactNumber(user.contactNumber || '');
      setPreferredLanguage(user.preferredLanguage);
    }
    if (voicePreferences) {
      setVoiceResponseEnabled(voicePreferences.voice_response_enabled);
    }
    loadSessions();
  }, [user, voicePreferences]);

  const handleToggleVoiceSetting = async (
    field: 'voice_response_enabled',
    value: boolean
  ) => {
    setNotice(null);
    setVoiceResponseEnabled(value);
    await apiFetch('/voice/preferences', {
      method: 'PATCH',
      body: JSON.stringify({ [field]: value }),
    });
    await refreshAuth();
    setNotice('Voice assistant settings updated.');
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);
    try {
      await apiFetch('/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName: fullName.trim(),
          contactNumber: contactNumber.trim(),
          preferredLanguage,
        }),
      });
      await refreshAuth();
      setNotice('Profile settings updated.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSaving(false);
    }
  };

  const handleRevokeSession = async (id: string) => {
    await apiFetch(`/auth/sessions/${id}`, { method: 'DELETE' });
    loadSessions();
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleConfirmDelete = async () => {
    setError(null);
    setDeleting(true);
    try {
      if (showDeleteConfirm === 'company' && activeOrganizationId) {
        await deleteCompany(activeOrganizationId);
        setShowDeleteConfirm(null);
        setConfirmDeleteText('');
        setNotice('Company has been permanently deleted.');
        if (memberships.length <= 1) {
          await logout();
          navigate('/login');
        }
      } else if (showDeleteConfirm === 'account') {
        await deleteAccount();
        navigate('/login');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion failed.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white flex items-center gap-2">
            <Settings className="h-6 w-6 text-emerald-400" />
            <span>{t('settings')}</span>
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Manage your profile, voice assistant, sessions, and account actions
          </p>
        </div>

        <button
          type="button"
          onClick={handleLogout}
          className="px-4 py-2 rounded-lg bg-black border border-emerald-800/70 text-xs font-semibold text-emerald-200 hover:border-rose-500/60 hover:text-rose-300 flex items-center gap-1.5"
        >
          <LogOut className="h-3.5 w-3.5" />
          {t('logout')}
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs text-emerald-200">
          {notice}
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-500/40 p-3 text-xs text-rose-200">
          {error}
        </div>
      )}

      <form onSubmit={handleSaveProfile} className="echo-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <User className="h-4 w-4 text-emerald-400" />
            {user?.accountType === 'company' ? 'Company Admin Profile' : 'User Profile'}
          </div>
          <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 font-medium">
            {user?.accountType === 'company' ? 'Company Account' : 'Normal User'}
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div>
            <label className="block font-medium text-emerald-100/80 mb-1">Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
          </div>
          <div>
            <label className="block font-medium text-emerald-100/80 mb-1">Mail Address</label>
            <input
              type="email"
              readOnly
              value={user?.email || ''}
              className="w-full px-3 py-2 rounded-lg bg-black border border-emerald-950 text-zinc-400"
            />
          </div>
          <div>
            <label className="block font-medium text-emerald-100/80 mb-1">Contact Number</label>
            <input
              type="tel"
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
              placeholder="+91 98765 43210"
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            />
          </div>
          <div>
            <label className="block font-medium text-emerald-100/80 mb-1">Default Language</label>
            <select
              value={preferredLanguage}
              onChange={(e) => setPreferredLanguage(e.target.value)}
              className="w-full px-3 py-2 rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
            >
              <option value="auto">Automatic</option>
              {languages.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name} ({l.native_name})
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={saving}
          className="px-5 py-2 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-bold text-xs"
        >
          {saving ? 'Saving...' : 'Save Profile'}
        </button>
      </form>

      {/* Voice Assistant Quick Controls */}
      <div className="echo-surface rounded-2xl p-6 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Mic className="h-4 w-4 text-emerald-400" />
            Voice Assistant Settings
          </div>
          <Link to="/voice-settings" className="text-xs text-emerald-400 hover:underline">
            Advanced Voice &amp; Language Settings →
          </Link>
        </div>
        <div className="grid grid-cols-1 gap-3 text-xs">
          <label className="flex items-center justify-between p-3.5 rounded-xl bg-[#040905] border border-emerald-950/80 cursor-pointer">
            <div>
              <div className="font-semibold text-white">Spoken AI Responses (Text-to-Speech)</div>
              <div className="text-zinc-400 mt-0.5">Read CATALYST AI voice answers aloud</div>
            </div>
            <input
              type="checkbox"
              checked={voiceResponseEnabled}
              onChange={(e) => handleToggleVoiceSetting('voice_response_enabled', e.target.checked)}
              className="h-4 w-4 accent-emerald-400"
            />
          </label>
        </div>
      </div>

      {/* Active Sessions */}
      <div className="echo-surface rounded-2xl p-6 space-y-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <KeyRound className="h-4 w-4 text-emerald-400" />
          Active Authenticated Sessions ({sessions.length})
        </div>
        <div className="space-y-2 text-xs">
          {sessions.map((s) => (
            <div
              key={s.id}
              className="rounded-xl bg-[#040905] border border-emerald-950/80 p-3 flex items-center justify-between gap-3"
            >
              <div className="min-w-0 flex items-start gap-2.5">
                <Monitor className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <div className="text-white font-medium truncate">
                    {s.user_agent || 'Web Browser Session'}
                    {s.id === currentSessionId && (
                      <span className="ml-2 px-1.5 py-0.5 text-[10px] rounded bg-emerald-500/15 text-emerald-300">
                        Current
                      </span>
                    )}
                  </div>
                  <div className="text-zinc-400 text-[11px]">
                    IP: {s.ip_address || 'local'} · Expires {formatDate(s.expires_at)}
                  </div>
                </div>
              </div>

              {s.id !== currentSessionId && (
                <button
                  type="button"
                  onClick={() => handleRevokeSession(s.id)}
                  className="px-3 py-1 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300 text-[11px]"
                >
                  Revoke
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Account Actions & Danger Zone: Logout, Delete Company (company user), Delete User Account (normal user) */}
      <div className="echo-surface rounded-2xl p-6 space-y-4 border-rose-500/30">
        <div className="flex items-center gap-2 text-sm font-semibold text-white">
          <AlertTriangle className="h-4 w-4 text-rose-400" />
          Account Actions &amp; Danger Zone
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleLogout}
            className="px-4 py-2 rounded-lg bg-black border border-emerald-800/70 text-xs font-semibold text-emerald-200 hover:border-emerald-400 flex items-center gap-1.5"
          >
            <LogOut className="h-3.5 w-3.5" />
            {t('logout')}
          </button>

          {isCompanyUser && activeOrg && (
            <button
              type="button"
              onClick={() => {
                setShowDeleteConfirm('company');
                setConfirmDeleteText('');
              }}
              className="px-4 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 flex items-center gap-1.5"
            >
              <Building2 className="h-3.5 w-3.5" />
              {t('deleteCompany')} ({activeOrg.organizationName})
            </button>
          )}

          {(!isCompanyUser || user?.accountType === 'user') && (
            <button
              type="button"
              onClick={() => {
                setShowDeleteConfirm('account');
                setConfirmDeleteText('');
              }}
              className="px-4 py-2 rounded-lg bg-rose-500/15 border border-rose-500/40 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 flex items-center gap-1.5"
            >
              <Trash2 className="h-3.5 w-3.5" />
              {t('deleteAccount')}
            </button>
          )}
        </div>

        {showDeleteConfirm && (
          <div className="rounded-xl bg-rose-950/25 border border-rose-500/40 p-4 space-y-3 text-xs">
            <div className="font-semibold text-rose-200">
              {showDeleteConfirm === 'company'
                ? `Permanently delete company "${activeOrg?.organizationName}"? All documents, projects, and company data will be erased.`
                : 'Permanently delete your user account? This action cannot be undone.'}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={confirmDeleteText}
                onChange={(e) => setConfirmDeleteText(e.target.value)}
                placeholder='Type DELETE to confirm'
                className="px-3 py-1.5 rounded-lg bg-black border border-rose-500/40 text-white text-xs"
              />
              <button
                type="button"
                disabled={deleting || confirmDeleteText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleConfirmDelete}
                className="px-4 py-1.5 rounded-lg bg-rose-600 text-white font-semibold disabled:opacity-40"
              >
                {deleting ? 'Deleting...' : 'Confirm Permanent Delete'}
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(null)}
                className="px-3 py-1.5 rounded-lg bg-black border border-zinc-700 text-zinc-300"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Infrastructure & Security Status */}
      {systemHealth && (
        <div className="echo-surface rounded-2xl p-6 space-y-3 text-xs">
          <div className="flex items-center gap-2 text-sm font-semibold text-white">
            <Shield className="h-4 w-4 text-emerald-400" />
            Platform Security &amp; Provider Status
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="p-3 rounded-lg bg-[#040905] border border-emerald-950/80">
              <div className="text-zinc-400">PostgreSQL</div>
              <div className="text-emerald-400 font-semibold mt-0.5">{systemHealth.database}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#040905] border border-emerald-950/80">
              <div className="text-zinc-400">Vector Search</div>
              <div className="text-emerald-300 font-mono mt-0.5">{systemHealth.vectorSearchMode}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#040905] border border-emerald-950/80">
              <div className="text-zinc-400">Gemini AI</div>
              <div className={systemHealth.geminiConfigured ? 'text-emerald-400 font-semibold mt-0.5' : 'text-amber-400 font-semibold mt-0.5'}>
                {systemHealth.geminiConfigured ? 'Configured' : 'Key Required'}
              </div>
            </div>
            <div className="p-3 rounded-lg bg-[#040905] border border-emerald-950/80">
              <div className="text-zinc-400">SMTP Email</div>
              <div className={systemHealth.smtpConfigured ? 'text-emerald-400 font-semibold mt-0.5' : 'text-amber-400 font-semibold mt-0.5'}>
                {systemHealth.smtpConfigured ? 'Configured' : 'Dev Mode'}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
