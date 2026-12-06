import '@testing-library/jest-dom/vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { WelcomePopupModal } from '../components/WelcomePopupModal';
import { AuthProvider } from '../context/AuthContext';
import { LoginPage } from '../pages/auth/LoginPage';
import { RegisterPage } from '../pages/auth/RegisterPage';
import { isWakePhraseMatch, stripWakePhrase } from '../voice/speechEngine';

describe('PROJECT ECHO Frontend Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('matches HEY CATALYST wake phrase and strips wake prefix cleanly', () => {
    expect(isWakePhraseMatch('Hey Catalyst find the database fix')).toBe(true);
    expect(isWakePhraseMatch('hey catalyst')).toBe(true);
    expect(isWakePhraseMatch('Heyy Catalyst')).toBe(true);
    expect(isWakePhraseMatch('Hay Catalist')).toBe(true);
    expect(isWakePhraseMatch('hello world')).toBe(false);
    expect(stripWakePhrase('Hey Catalyst, open dashboard')).toBe('open dashboard');
  });

  it('renders LoginPage with required fields and controls', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: false,
        status: 401,
        json: async () => ({ error: { code: 'UNAUTHORIZED', message: 'No session' } }),
      })
    );

    render(
      <MemoryRouter>
        <AuthProvider>
          <LoginPage />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText('name@company.com')).toBeInTheDocument();
    });
    expect(screen.getByPlaceholderText('Enter your password')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Sign In/i })).toBeInTheDocument();
  });

  it('renders RegisterPage with required fields and consent checkbox', () => {
    render(
      <MemoryRouter>
        <RegisterPage />
      </MemoryRouter>
    );
    expect(screen.getByPlaceholderText('Jane Doe')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('jane@organization.com')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Acme Engineering Corp')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Create Account/i })).toBeInTheDocument();
  });

  it('shows WelcomePopupModal on first login and dismisses on Maybe Later', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes('/auth/me')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            data: {
              user: {
                id: 'u-1',
                email: 'newuser@test.local',
                fullName: 'New User',
                preferredLanguage: 'auto',
                hasSeenWelcomePopup: false,
              },
              activeOrganizationId: 'org-1',
              activeRole: 'ADMIN',
              memberships: [],
              voicePreferences: null,
            },
          }),
        });
      }
      if (String(url).includes('/auth/welcome-seen')) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({ data: { hasSeenWelcomePopup: true } }),
        });
      }
      return Promise.resolve({ ok: true, status: 200, json: async () => ({ data: {} }) });
    });
    vi.stubGlobal('fetch', fetchMock);

    render(
      <MemoryRouter>
        <AuthProvider>
          <WelcomePopupModal />
        </AuthProvider>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByText('Welcome to PROJECT ECHO!')).toBeInTheDocument();
    });
    expect(
      screen.getByText(/Your organization's knowledge is now connected\. Meet ECHO AI/i)
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enable Voice Assistant/i })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Maybe Later/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Maybe Later/i }));

    await waitFor(() => {
      expect(screen.queryByText('Welcome to PROJECT ECHO!')).not.toBeInTheDocument();
    });
  });
});
