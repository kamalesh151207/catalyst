import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  Eye,
  EyeOff,
  Globe,
  Lock,
  Mail,
  Phone,
  User,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { apiFetch, ApiError } from '../../api/client';
import { CatalystLogo } from '../../components/CatalystLogo';
import { useLanguage } from '../../context/LanguageContext';

function evaluatePasswordStrength(pw: string) {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw)) score++;
  if (/[a-z]/.test(pw)) score++;
  if (/[0-9]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const labels = ['Very Weak', 'Weak', 'Fair', 'Good', 'Strong', 'Enterprise Strong'];
  const colors = [
    'bg-rose-500',
    'bg-rose-500',
    'bg-amber-500',
    'bg-yellow-400',
    'bg-emerald-400',
    'bg-green-400',
  ];
  return { score, label: labels[score], color: colors[score] };
}

export function RegisterPage() {
  const [searchParams] = useSearchParams();
  const inviteFromUrl = searchParams.get('invite') || '';
  const navigate = useNavigate();
  const { languages, selectedLanguage, setSelectedLanguage, t } = useLanguage();

  const [accountType, setAccountType] = useState<'user' | 'company'>(
    inviteFromUrl ? 'company' : 'user'
  );
  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [invitationToken, setInvitationToken] = useState(inviteFromUrl);
  const [joinViaInvite, setJoinViaInvite] = useState(Boolean(inviteFromUrl));
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = useMemo(() => evaluatePasswordStrength(password), [password]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (accountType === 'user') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!contactNumber.trim()) {
        setError('Please enter your contact number.');
        return;
      }
    } else if (!joinViaInvite && companyName.trim().length < 2) {
      setError('Please enter your company name.');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Please enter a valid email address.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Password and confirmation do not match.');
      return;
    }
    if (strength.score < 5) {
      setError(
        'Password must be at least 8 characters and include uppercase, lowercase, a number, and a special character.'
      );
      return;
    }
    if (!termsAccepted) {
      setError('You must agree to the Terms and Privacy Policy to continue.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{
        user: { email: string };
        emailDelivery: { delivered: boolean; providerConfigured: boolean; message: string; devNotice?: string };
        devVerification?: { otp: string; verificationToken: string };
      }>('/auth/register', {
        method: 'POST',
        skipAuthRedirect: true,
        body: JSON.stringify({
          accountType,
          fullName: accountType === 'user' ? fullName.trim() : companyName.trim() || 'Company Admin',
          contactNumber: contactNumber.trim(),
          email: email.trim(),
          ...(accountType === 'company'
            ? joinViaInvite
              ? { invitationToken: invitationToken.trim() }
              : { companyName: companyName.trim(), organizationName: companyName.trim() }
            : {}),
          password,
          confirmPassword,
          termsAccepted,
        }),
      });

      navigate(`/verify-email?email=${encodeURIComponent(res.user.email)}`, {
        state: {
          emailDelivery: res.emailDelivery,
          devVerification: res.devVerification,
        },
      });
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Registration failed. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#030604] flex items-center justify-center p-4 relative">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(16,185,129,0.16),transparent_45%),radial-gradient(circle_at_bottom_right,rgba(34,197,94,0.12),transparent_45%)] pointer-events-none" />

      <div className="w-full max-w-lg echo-surface rounded-2xl p-7 relative z-10 shadow-2xl">
        <div className="flex items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <CatalystLogo size={40} />
            <div>
              <h1 className="text-lg font-bold text-white">{t('createAccount')}</h1>
              <p className="text-xs text-emerald-400">CATALYST · Neural AI</p>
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

        {/* Account Type Switcher: Normal User vs Company */}
        <div className="grid grid-cols-2 gap-2 mb-5 p-1 rounded-xl bg-black border border-emerald-950/80">
          <button
            type="button"
            onClick={() => {
              setAccountType('user');
              setError(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              accountType === 'user'
                ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                : 'text-zinc-400 hover:text-emerald-200'
            }`}
          >
            <User className="h-3.5 w-3.5" />
            Normal User
          </button>
          <button
            type="button"
            onClick={() => {
              setAccountType('company');
              setError(null);
            }}
            className={`py-2 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
              accountType === 'company'
                ? 'bg-emerald-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.3)]'
                : 'text-zinc-400 hover:text-emerald-200'
            }`}
          >
            <Building2 className="h-3.5 w-3.5" />
            Company
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 p-3 text-xs text-rose-200 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          {accountType === 'user' ? (
            <>
              <div>
                <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                  Name
                </label>
                <div className="relative">
                  <User className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Enter your full name"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                  Contact Number
                </label>
                <div className="relative">
                  <Phone className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={contactNumber}
                    onChange={(e) => setContactNumber(e.target.value)}
                    placeholder="+91 98765 43210"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                  Mail Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                    required
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2 text-xs pb-1">
                <button
                  type="button"
                  onClick={() => setJoinViaInvite(false)}
                  className={`px-3 py-1.5 rounded-lg border ${
                    !joinViaInvite
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-black border-emerald-950 text-zinc-400'
                  }`}
                >
                  Register New Company
                </button>
                <button
                  type="button"
                  onClick={() => setJoinViaInvite(true)}
                  className={`px-3 py-1.5 rounded-lg border ${
                    joinViaInvite
                      ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-200'
                      : 'bg-black border-emerald-950 text-zinc-400'
                  }`}
                >
                  Join with Invite Token
                </button>
              </div>

              {!joinViaInvite ? (
                <div>
                  <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                    Company Name
                  </label>
                  <div className="relative">
                    <Building2 className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={companyName}
                      onChange={(e) => setCompanyName(e.target.value)}
                      placeholder="Acme Technologies Pvt Ltd"
                      className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                      required
                    />
                  </div>
                </div>
              ) : (
                <div>
                  <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                    Invitation Token
                  </label>
                  <input
                    type="text"
                    value={invitationToken}
                    onChange={(e) => setInvitationToken(e.target.value)}
                    placeholder="Paste invitation token"
                    className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white font-mono focus:outline-none focus:border-emerald-400"
                    required
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-emerald-100/80 mb-1">
                  Company Mail Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="admin@company.com"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                    required
                  />
                </div>
              </div>
            </>
          )}

          <div>
            <label className="block text-xs font-medium text-emerald-100/80 mb-1">Password</label>
            <div className="relative">
              <Lock className="h-4 w-4 text-emerald-500/70 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 8 chars, mixed case, number & symbol"
                className="w-full pl-9 pr-10 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
            {password && (
              <div className="mt-1.5 space-y-1">
                <div className="h-1.5 w-full rounded-full bg-black overflow-hidden">
                  <div
                    className={`h-full transition-all ${strength.color}`}
                    style={{ width: `${(strength.score / 5) * 100}%` }}
                  />
                </div>
                <div className="text-[11px] text-zinc-400">Strength: {strength.label}</div>
              </div>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-emerald-100/80 mb-1">
              Confirm Password
            </label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Re-enter password"
              className="w-full px-3 py-2 text-sm rounded-lg bg-[#040905] border border-emerald-900/60 text-white focus:outline-none focus:border-emerald-400"
              required
            />
          </div>

          <label className="flex items-start gap-2 text-xs text-zinc-300 cursor-pointer pt-1">
            <input
              type="checkbox"
              checked={termsAccepted}
              onChange={(e) => setTermsAccepted(e.target.checked)}
              className="mt-0.5 rounded border-emerald-700 bg-black accent-emerald-500"
            />
            <span>
              I agree to the CATALYST Terms of Service and Privacy Policy.
            </span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-gradient-to-r from-emerald-400 to-green-600 text-black font-bold text-sm hover:opacity-95 disabled:opacity-50 shadow-[0_0_18px_rgba(16,185,129,0.25)]"
          >
            {loading
              ? 'Creating account...'
              : accountType === 'company'
              ? 'Create Company Account'
              : 'Create User Account'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-zinc-400">
          Already have an account?{' '}
          <Link to="/login" className="text-emerald-400 hover:text-emerald-300 font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
