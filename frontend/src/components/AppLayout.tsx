import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Bell,
  Building2,
  Compass,
  FileText,
  FolderUp,
  GitBranch,
  Globe,
  LayoutDashboard,
  LogOut,
  Menu,
  Mic,
  MicOff,
  Scale,
  Search,
  Settings,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router-dom';
import { apiFetch } from '../api/client';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useVoice } from '../context/VoiceContext';
import { CatalystLogo } from './CatalystLogo';
import { WelcomePopupModal } from './WelcomePopupModal';

export function AppLayout() {
  const {
    user,
    memberships,
    activeOrganizationId,
    activeRole,
    switchOrganization,
    logout,
  } = useAuth();
  const { t, isRtl, languages, selectedLanguage, setSelectedLanguage } = useLanguage();
  const { voiceState, wakeWordEnabled, toggleWakeWord, liveTranscript, lastExchange, voiceError, stopSpeaking } = useVoice();
  const navigate = useNavigate();

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [globalSearch, setGlobalSearch] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (!activeOrganizationId) return;
    apiFetch<{ unreadCount: number }>('/notifications')
      .then((res) => setUnreadCount(res.unreadCount || 0))
      .catch(() => {});
  }, [activeOrganizationId]);

  const handleGlobalSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!globalSearch.trim()) return;
    navigate(`/documents?search=${encodeURIComponent(globalSearch.trim())}`);
  };

  const navGroups = [
    {
      title: 'Core',
      items: [
        { to: '/dashboard', label: t('dashboard'), icon: LayoutDashboard },
        { to: '/catalyst', label: t('catalyst'), icon: Sparkles, highlight: true },
        { to: '/ingest', label: t('ingest'), icon: FolderUp },
        { to: '/documents', label: t('documents'), icon: FileText },
      ],
    },
    {
      title: 'Memory & Insights',
      items: [
        { to: '/discovery', label: t('discovery'), icon: Compass },
        { to: '/decisions', label: t('decisions'), icon: Scale },
        { to: '/conflicts', label: t('conflicts'), icon: AlertTriangle },
        { to: '/graph', label: t('graph'), icon: GitBranch },
        { to: '/analytics', label: t('analytics'), icon: BarChart3 },
      ],
    },
    {
      title: 'Workspace',
      items: [
        { to: '/team', label: t('team'), icon: Users },
        { to: '/voice-settings', label: t('voiceSettings'), icon: Mic },
        { to: '/settings', label: t('settings'), icon: Settings },
      ],
    },
  ];

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  return (
    <div dir={isRtl ? 'rtl' : 'ltr'} className="min-h-screen bg-[#030604] text-emerald-50 flex">
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/80 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Clean Grouped Sidebar */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 shrink-0 bg-[#050c07] border-r border-emerald-950/80 flex flex-col transition-transform duration-200 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="px-5 py-4 border-b border-emerald-950/80 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <CatalystLogo size={34} />
            <div>
              <div className="text-sm font-bold tracking-wider text-white">CATALYST</div>
              <div className="text-[10px] font-medium text-emerald-400">NEURAL AI WORKSPACE</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-emerald-400/70 hover:text-white"
            aria-label="Close sidebar"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
          {navGroups.map((group) => (
            <div key={group.title} className="space-y-1">
              <div className="px-3 text-[10px] font-semibold uppercase tracking-wider text-emerald-500/60">
                {group.title}
              </div>
              {group.items.map((item) => {
                const Icon = item.icon;
                return (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    onClick={() => setSidebarOpen(false)}
                    className={({ isActive }) =>
                      `flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                        isActive
                          ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/40'
                          : item.highlight
                          ? 'text-emerald-200 hover:bg-emerald-500/10 border border-transparent'
                          : 'text-zinc-400 hover:text-emerald-100 hover:bg-emerald-950/50 border border-transparent'
                      }`
                    }
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${item.highlight ? 'text-emerald-400' : ''}`} />
                    <span className="truncate">{item.label}</span>
                  </NavLink>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="p-3 border-t border-emerald-950/80">
          <div className="flex items-center justify-between px-2 py-1.5 text-xs text-zinc-400">
            <span className="truncate font-medium text-emerald-100">{user?.fullName}</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800/50">
              {user?.accountType === 'user' ? 'User' : activeRole || 'Company'}
            </span>
          </div>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-14 bg-[#040a06]/95 border-b border-emerald-950/80 px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-1 min-w-0">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-emerald-300 hover:bg-emerald-950"
              aria-label="Open menu"
            >
              <Menu className="h-5 w-5" />
            </button>

            <form onSubmit={handleGlobalSearch} className="relative max-w-sm w-full hidden sm:block">
              <Search className="h-3.5 w-3.5 text-emerald-500/60 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={globalSearch}
                onChange={(e) => setGlobalSearch(e.target.value)}
                placeholder={t('searchPlaceholder')}
                className="w-full pl-8 pr-3 py-1.5 text-xs rounded-lg bg-black border border-emerald-900/60 text-emerald-50 placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
              />
            </form>
          </div>

          <div className="flex items-center gap-2">
            {/* Global Language Switcher */}
            <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black border border-emerald-900/60 focus-within:border-emerald-400">
              <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
              <select
                aria-label="Global Language"
                value={selectedLanguage}
                onChange={(e) => setSelectedLanguage(e.target.value)}
                className="bg-transparent text-xs text-emerald-100 focus:outline-none max-w-[125px]"
              >
                <option value="auto" className="bg-black text-emerald-100">Auto Lang</option>
                {languages.map((l) => (
                  <option key={l.code} value={l.code} className="bg-black text-emerald-100">
                    {l.name} ({l.native_name})
                  </option>
                ))}
              </select>
            </div>

            {/* Clean Hey Catalyst Wake-Word Button */}
            <button
              type="button"
              onClick={() => toggleWakeWord(!wakeWordEnabled)}
              title="Click to enable Hey Catalyst hands-free voice assistant"
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                wakeWordEnabled
                  ? 'bg-emerald-500/20 border-emerald-400/60 text-emerald-200 shadow-[0_0_12px_rgba(16,185,129,0.25)]'
                  : 'bg-black border-emerald-900/60 text-zinc-300 hover:border-emerald-500/50'
              }`}
            >
              {wakeWordEnabled ? (
                <Mic className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
              ) : (
                <MicOff className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span className="hidden md:inline">
                {wakeWordEnabled ? `Hey Catalyst (${voiceState})` : 'Hey Catalyst'}
              </span>
            </button>

            {/* Organization Switcher (only when user has orgs) */}
            {memberships.length > 0 && (
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black border border-emerald-900/60 focus-within:border-emerald-400">
                <Building2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <select
                  aria-label="Active Organization"
                  value={activeOrganizationId || ''}
                  onChange={(e) => switchOrganization(e.target.value)}
                  className="bg-transparent text-xs text-emerald-100 focus:outline-none max-w-[155px]"
                >
                  {memberships.map((m) => (
                    <option key={m.organizationId} value={m.organizationId} className="bg-black text-emerald-100">
                      {m.organizationName}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="button"
              onClick={() => navigate('/notifications')}
              className="relative p-2 rounded-lg bg-black border border-emerald-900/60 text-emerald-200 hover:text-white"
              aria-label="Notifications"
            >
              <Bell className="h-4 w-4" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 h-4 min-w-4 px-1 rounded-full bg-emerald-500 text-[10px] font-bold text-black flex items-center justify-center">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="p-2 rounded-lg bg-black border border-emerald-900/60 text-zinc-400 hover:text-rose-400"
              aria-label="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-6 max-w-[1440px] w-full mx-auto">
          <Outlet />
        </main>
      </div>

      <WelcomePopupModal />

      {/* Siri-style Floating CATALYST Voice Overlay */}
      {(voiceState === 'wake_listening' ||
        voiceState === 'activated' ||
        voiceState === 'listening' ||
        voiceState === 'processing' ||
        voiceState === 'speaking' ||
        (voiceState === 'error' && Boolean(voiceError))) && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 w-[92%] max-w-md rounded-2xl bg-[#040a06]/95 border border-emerald-400/70 shadow-[0_0_32px_rgba(16,185,129,0.4)] px-4 py-3 flex items-center justify-between gap-3 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <div className="relative h-10 w-10 shrink-0 flex items-center justify-center">
              <div className="absolute inset-0 rounded-full border-2 border-dotted border-emerald-400 animate-orbit-fast-cw" />
              <CatalystLogo size={26} />
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-emerald-300">
                {voiceState === 'wake_listening'
                  ? 'Listening for "Heyy / Hello Catalyst"...'
                  : voiceState === 'activated'
                  ? 'CATALYST Activated'
                  : voiceState === 'listening'
                  ? 'Listening... Speak now'
                  : voiceState === 'processing'
                  ? 'CATALYST is thinking...'
                  : voiceState === 'error'
                  ? 'Voice Notice'
                  : 'CATALYST Speaking...'}
              </div>
              <div className="text-[11px] text-emerald-50/90 truncate">
                {voiceState === 'error' && voiceError
                  ? voiceError
                  : voiceState === 'speaking' && lastExchange?.responseText
                  ? lastExchange.responseText
                  : liveTranscript
                  ? `Heard: "${liveTranscript}"`
                  : voiceState === 'wake_listening'
                  ? 'Say "Hey Catalyst" clearly into your mic'
                  : 'Ask any question or give a command'}
              </div>
            </div>
          </div>

          {voiceState === 'speaking' && (
            <button
              type="button"
              onClick={stopSpeaking}
              className="px-3 py-1.5 rounded-lg bg-rose-500/20 border border-rose-500/50 text-xs font-semibold text-rose-200 shrink-0"
            >
              Stop
            </button>
          )}
        </div>
      )}
    </div>
  );
}
