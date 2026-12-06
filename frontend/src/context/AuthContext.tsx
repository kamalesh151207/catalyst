import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  apiFetch,
  setActiveOrganizationHeader,
  setUnauthorizedHandler,
} from '../api/client';

export type OrgRole = 'ADMIN' | 'MANAGER' | 'EMPLOYEE';

export interface Membership {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  role: OrgRole;
  status: string;
}

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  contactNumber?: string;
  accountType?: 'user' | 'company';
  preferredLanguage: string;
  hasSeenWelcomePopup: boolean;
}

export interface VoicePreferences {
  wake_word_enabled: boolean;
  mic_permission_granted: boolean;
  preferred_language: string;
  auto_detect_language: boolean;
  voice_response_enabled: boolean;
  voice_name: string;
  voice_gender: 'neutral' | 'female' | 'male';
  speech_rate: number;
  speech_volume: number;
  wake_word_sensitivity: number;
  save_conversation_history: boolean;
  store_raw_audio: boolean;
}

export interface SystemHealth {
  database: string;
  pgvectorExtension: boolean;
  vectorSearchMode: string;
  geminiConfigured: boolean;
  smtpConfigured: boolean;
}

interface AuthContextValue {
  loading: boolean;
  user: AuthUser | null;
  memberships: Membership[];
  activeOrganizationId: string | null;
  activeRole: OrgRole | null;
  voicePreferences: VoicePreferences | null;
  systemHealth: SystemHealth | null;
  refreshAuth: () => Promise<void>;
  markWelcomePopupSeen: () => Promise<void>;
  switchOrganization: (orgId: string) => Promise<void>;
  logout: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  deleteCompany: (orgId: string) => Promise<void>;
  clearAuthState: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [memberships, setMemberships] = useState<Membership[]>([]);
  const [activeOrganizationId, setActiveOrganizationId] = useState<string | null>(null);
  const [activeRole, setActiveRole] = useState<OrgRole | null>(null);
  const [voicePreferences, setVoicePreferences] = useState<VoicePreferences | null>(null);
  const [systemHealth, setSystemHealth] = useState<SystemHealth | null>(null);

  const clearAuthState = useCallback(() => {
    setUser(null);
    setMemberships([]);
    setActiveOrganizationId(null);
    setActiveRole(null);
    setVoicePreferences(null);
    setActiveOrganizationHeader(null);
  }, []);

  const refreshHealth = useCallback(async () => {
    try {
      const health = await apiFetch<SystemHealth>('/health', { skipAuthRedirect: true });
      setSystemHealth(health);
    } catch {
      // Non-blocking
    }
  }, []);

  const refreshAuth = useCallback(async () => {
    try {
      const me = await apiFetch<{
        user: AuthUser;
        activeOrganizationId: string | null;
        activeRole: OrgRole | null;
        memberships: Membership[];
        voicePreferences: VoicePreferences | null;
      }>('/auth/me', { skipAuthRedirect: true });

      setUser(me.user);
      setMemberships(me.memberships);
      setActiveOrganizationId(me.activeOrganizationId);
      setActiveRole(me.activeRole);
      setVoicePreferences(me.voicePreferences);
      setActiveOrganizationHeader(me.activeOrganizationId);
    } catch {
      clearAuthState();
    } finally {
      setLoading(false);
    }
  }, [clearAuthState]);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearAuthState();
    });
    refreshHealth();
    refreshAuth();
  }, [clearAuthState, refreshAuth, refreshHealth]);

  const markWelcomePopupSeen = useCallback(async () => {
    try {
      await apiFetch('/auth/welcome-seen', { method: 'POST' });
    } catch {
      // Do not block UI if request fails
    }
    setUser((prev) => (prev ? { ...prev, hasSeenWelcomePopup: true } : prev));
  }, []);

  const switchOrganization = useCallback(
    async (orgId: string) => {
      const result = await apiFetch<{ activeOrganizationId: string; activeRole: OrgRole }>(
        `/organizations/${orgId}/switch`,
        { method: 'POST' }
      );
      setActiveOrganizationId(result.activeOrganizationId);
      setActiveRole(result.activeRole);
      setActiveOrganizationHeader(result.activeOrganizationId);
      await refreshAuth();
    },
    [refreshAuth]
  );

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // Clear local state regardless
    }
    clearAuthState();
  }, [clearAuthState]);

  const deleteAccount = useCallback(async () => {
    await apiFetch('/auth/account', { method: 'DELETE' });
    clearAuthState();
  }, [clearAuthState]);

  const deleteCompany = useCallback(
    async (orgId: string) => {
      await apiFetch(`/organizations/${orgId}`, { method: 'DELETE' });
      await refreshAuth();
    },
    [refreshAuth]
  );

  return (
    <AuthContext.Provider
      value={{
        loading,
        user,
        memberships,
        activeOrganizationId,
        activeRole,
        voicePreferences,
        systemHealth,
        refreshAuth,
        markWelcomePopupSeen,
        switchOrganization,
        logout,
        deleteAccount,
        deleteCompany,
        clearAuthState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

