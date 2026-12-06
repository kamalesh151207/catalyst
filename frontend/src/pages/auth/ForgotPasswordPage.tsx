import React, { useState } from 'react';
import { AlertTriangle, Mail } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../api/client';

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<{
    message: string;
    emailDelivery?: { providerConfigured: boolean };
    devReset?: { resetToken: string; resetUrl: string };
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const data = await apiFetch<typeof result>('/auth/forgot-password', {
        method: 'POST',
        skipAuthRedirect: true,
        body: JSON.stringify({ email: email.trim() }),
      });
      setResult(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#030604] flex items-center justify-center p-4">
      <div className="w-full max-w-md echo-surface rounded-2xl p-7 space-y-4">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center">
            <Mail className="h-5 w-5 text-emerald-400" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-white">Reset Password</h1>
            <p className="text-xs text-slate-400">Receive a single-use time-limited reset token</p>
          </div>
        </div>

        {error && (
          <div className="rounded-lg bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {result && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-500/30 p-3 text-xs text-emerald-100 space-y-2">
            <div>{result.message}</div>
            {result.devReset && (
              <div className="p-2 rounded bg-[#040905] border border-amber-500/30 text-amber-200 space-y-1">
                <div className="flex items-center gap-1 font-semibold">
                  <AlertTriangle className="h-3.5 w-3.5" /> Dev Mode (SMTP Unconfigured)
                </div>
                <Link
                  to={`/reset-password?token=${result.devReset.resetToken}`}
                  className="text-emerald-300 underline break-all"
                >
                  Open Password Reset Page →
                </Link>
              </div>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Work Email</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@company.com"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white"
              required
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-semibold text-sm disabled:opacity-50"
          >
            {loading ? 'Sending...' : 'Send Reset Instructions'}
          </button>
        </form>

        <div className="text-center text-xs">
          <Link to="/login" className="text-slate-400 hover:text-white">
            Back to Sign In
          </Link>
        </div>
      </div>
    </div>
  );
}

