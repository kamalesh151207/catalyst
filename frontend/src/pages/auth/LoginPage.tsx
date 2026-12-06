import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  Sparkles,
  User,
} from 'lucide-react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { apiFetch, ApiError, setActiveOrganizationHeader } from '../../api/client';
import { CatalystLogo } from '../../components/CatalystLogo';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';

export function LoginPage() {
  const { refreshAuth } = useAuth();
  const { languages, selectedLanguage, setSelectedLanguage, t } = useLanguage();
  const navigate = useNavigate();
  const location = useLocation();
  const fromPath = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname || '/dashboard';

  const [loginType, setLoginType] = useState<'user' | 'company'>('user');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<{ code?: string; message: string } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (!email.trim() || !password) {
      setError({ message: 'Please enter both your email address and password.' });
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ activeOrganizationId: string | null }>('/auth/login', {
        method: 'POST',
        skipAuthRedirect: true,
        body: JSON.stringify({ email: email.trim(), password, rememberMe }),
      });

      if (res.activeOrganizationId) {
        setActiveOrganizationHeader(res.activeOrganizationId);
      }
      await refreshAuth();
      setNotice('Signed in successfully. Redirecting...');
      navigate(fromPath, { replace: true });
    } catch (err) {
      if (err instanceof ApiError) {
        setError({ code: err.code, message: err.message });
      } else {
        setError({ message: 'Unable to sign in. Please try again.' });
      }
    } finally {
      setLoading(false);
    }
  };

  const fillDemoAccount = () => {
    setLoginType('company');
    setEmail('ananya@trivora-demo.local');
    setPassword('EchoDemo#2026');
    setError(null);
  };

  return (
    <div className="min-h-screen bg-[#030604] flex items-center justify-center p-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(16,185,129,0.16),transparent_45%),radial-gradient(circle_at_bottom_left,rgba(34,197,94,0.12),transparent_45%)] pointer-events-none" />

      <div className="w-full max-w-md echo-surface rounded-2xl p-7 relative z-10 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <CatalystLogo size={40} />
            <div>
              <h1 className="text-lg font-bold text-white tracking-wider">CATALYST</h1>
              <p className="text-xs text-emerald-400">Neural AI Workspace</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-black border border-emerald-900/60">
            <Globe className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
            <select
              aria-label="Language"
              value={selectedLanguage}
              onChange={(e) => setSelectedLanguage(e.target.value)}
              className="bg-transparent text-xs text-emerald-100 focus:outline-none max-w-[110px]"
            >
              <option value="auto" className="bg-black">Auto Lang</option>
              {languages.map((l) => (
                <option key={l.code} value={l.code} className="bg-black">
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Account Mode Toggle: Normal User vs Company */}
        <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl bg-black border border-emerald-950/80">
          <button
            type="button"
            onClick={() => setLoginType('user')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              loginType === 'user'
                ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                : 'text-zinc-400 hover:text-emerald-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Normal User
          </button>
          <button
            type="button"
            onClick={() => setLoginType('company')}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              loginType === 'company'
                ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                : 'text-zinc-400 hover:text-emerald-200'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Company
          </button>
        </div>

        <h2 className="text-xl font-semibold text-white mb-1">{t('signInTitle')}</h2>
        <p className="text-xs text-zinc-400 mb-5">
          {loginType === 'company'
            ? 'Sign in with your company mail address to access your workspace.'
            : 'Sign in with your user mail address to launch CATALYST AI.'}
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div>{error.message}</div>
              {error.code === 'EMAIL_UNVERIFIED' && (
                <Link
                  to={`/verify-email?email=${encodeURIComponent(email)}`}
                  className="inline-block text-emerald-300 underline font-medium"
                >
                  Verify your email address now →
                </Link>
              )}
            </div>
          </div>
        )}

        {notice && (
          <div className="mb-4 rounded-xl bg-emerald-500/15 border border-emerald-500/40 p-3 text-xs text-emerald-200">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-emerald-100/80 mb-1.5">
              {loginType === 'company' ? 'Company Mail Address' : 'Mail Address'}
            </label>
            <div className="relative">
              <Mail className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={loginType === 'company' ? 'admin@company.com' : 'you@example.com'}
                className="w-full pl-9 pr-3 py-2.5 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
                required
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-emerald-100/80 mb-1.5">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter your password"
                className="w-full pl-9 pr-10 py-2.5 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white placeholder-zinc-500 focus:outline-none focus:border-emerald-400"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs">
            <label className="flex items-center gap-2 text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={rememberMe}
                onChange={(e) => setRememberMe(e.target.checked)}
                className="rounded border-emerald-700 bg-black accent-emerald-500"
              />
              Remember me (30 days)
            </label>
            <Link to="/forgot-password" className="text-emerald-400 hover:text-emerald-300">
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-bold text-sm hover:opacity-95 disabled:opacity-50 transition-all shadow-[0_0_18px_rgba(16,185,129,0.25)]"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-emerald-950/80 space-y-3">
          <button
            type="button"
            onClick={fillDemoAccount}
            className="w-full py-2 px-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-xs text-emerald-200 hover:bg-emerald-500/20 flex items-center justify-center gap-1.5"
          >
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            Load Sample Demo Admin Credentials
          </button>

          <p className="text-center text-xs text-zinc-400">
            New to CATALYST?{' '}
            <Link to="/register" className="text-emerald-400 hover:text-emerald-300 font-medium">
              Create an account
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
