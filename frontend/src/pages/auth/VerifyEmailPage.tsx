import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch, ApiError, setActiveOrganizationHeader } from '../../api/client';
import { useAuth } from '../../context/AuthContext';

export function VerifyEmailPage() {
  const [searchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const { refreshAuth } = useAuth();

  const tokenFromUrl = searchParams.get('token') || '';
  const emailFromUrl = searchParams.get('email') || '';
  const navState = location.state as {
    emailDelivery?: { delivered: boolean; providerConfigured: boolean; message: string; devNotice?: string };
    devVerification?: { otp: string; verificationToken: string };
  } | null;

  const [email, setEmail] = useState(emailFromUrl);
  const [otp, setOtp] = useState(navState?.devVerification?.otp || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [devVerification, setDevVerification] = useState(navState?.devVerification || null);
  const [emailDelivery, setEmailDelivery] = useState(navState?.emailDelivery || null);

  useEffect(() => {
    if (!tokenFromUrl) return;
    setLoading(true);
    apiFetch<{ activeOrganizationId: string | null; redirectTo: string }>('/auth/verify-email', {
      method: 'POST',
      skipAuthRedirect: true,
      body: JSON.stringify({ token: tokenFromUrl }),
    })
      .then(async (res) => {
        if (res.activeOrganizationId) setActiveOrganizationHeader(res.activeOrganizationId);
        await refreshAuth();
        navigate(res.redirectTo || '/onboarding', { replace: true });
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Verification link invalid or expired.');
      })
      .finally(() => setLoading(false));
  }, [navigate, refreshAuth, tokenFromUrl]);

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ activeOrganizationId: string | null; redirectTo: string }>(
        '/auth/verify-email',
        {
          method: 'POST',
          skipAuthRedirect: true,
          body: JSON.stringify({ email: email.trim(), otp: otp.trim() }),
        }
      );
      if (res.activeOrganizationId) setActiveOrganizationHeader(res.activeOrganizationId);
      await refreshAuth();
      navigate(res.redirectTo || '/onboarding', { replace: true });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!email.trim()) {
      setError('Enter your email address to resend verification.');
      return;
    }
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch<{
        emailDelivery: { delivered: boolean; providerConfigured: boolean; message: string; devNotice?: string };
        devVerification?: { otp: string; verificationToken: string };
      }>('/auth/resend-verification', {
        method: 'POST',
        skipAuthRedirect: true,
        body: JSON.stringify({ email: email.trim() }),
      });
      setEmailDelivery(res.emailDelivery);
      if (res.devVerification) {
        setDevVerification(res.devVerification);
        setOtp(res.devVerification.otp);
      }
      setInfo(res.emailDelivery.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to resend verification.');
    }
  };

  return (
    <div className="min-h-screen bg-[#030604] flex items-center justify-center p-4">
      <div className="w-full max-w-md echo-surface rounded-2xl p-7 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <MailCheck className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Verify Your Email</h1>
            <p className="text-xs text-slate-400">Single-use 6-digit OTP or verification link</p>
          </div>
        </div>

        {emailDelivery && !emailDelivery.providerConfigured && (
          <div className="rounded-xl bg-amber-500/10 border border-amber-500/30 p-3 text-xs text-amber-200 space-y-1.5">
            <div className="font-semibold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-amber-400" />
              SMTP Email Provider Not Configured (Development Mode)
            </div>
            <p>{emailDelivery.message}</p>
            {devVerification && (
              <div className="p-2 rounded bg-[#040905] border border-amber-500/30 font-mono text-emerald-300">
                Dev Verification OTP: <span className="font-bold">{devVerification.otp}</span>
              </div>
            )}
          </div>
        )}

        {emailDelivery?.delivered && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4" />
            <span>Verification email sent via SMTP. Enter the 6-digit OTP below.</span>
          </div>
        )}

        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}
        {info && (
          <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-200">
            {info}
          </div>
        )}

        <form onSubmit={handleVerifyOtp} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Work Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              6-Digit Verification OTP
            </label>
            <input
              type="text"
              maxLength={6}
              value={otp}
              onChange={(e) => setOtp(e.target.value)}
              placeholder="123456"
              className="w-full px-3 py-2 text-sm tracking-widest font-mono rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-sm disabled:opacity-50"
          >
            {loading ? 'Verifying...' : 'Verify & Activate Account'}
          </button>
        </form>

        <div className="flex items-center justify-between text-xs pt-2 border-t border-emerald-950/70">
          <button
            type="button"
            onClick={handleResend}
            className="flex items-center gap-1 text-emerald-400 hover:text-emerald-300"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Resend code
          </button>
          <Link to="/login" className="text-slate-400 hover:text-white">
            Back to login
          </Link>
        </div>
      </div>
    </div>
  );
}

