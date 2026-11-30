import React, { useState } from 'react';
import {
  Mail,
  Lock,
  User as UserIcon,
  ArrowLeft,
  Eye,
  EyeOff,
  AlertCircle,
  CheckCircle2,
  Briefcase,
  Sparkles,
  Sun,
  Moon,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';
import { User, ExperienceLevel, ThemeMode } from '../types';

export type AuthMode = 'login' | 'register' | 'verify' | 'forgot' | 'reset';

interface AuthViewsProps {
  mode: AuthMode;
  initialResetToken?: string;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
  onModeChange: (mode: AuthMode) => void;
  onAuthenticated: (user: User) => void;
  onOpenOverview: () => void;
}

const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  'Student',
  'Fresher',
  'Entry Level',
  'Mid-Level',
  'Senior',
];

export const AuthViews: React.FC<AuthViewsProps> = ({
  mode,
  initialResetToken = '',
  theme = 'dark',
  onToggleTheme,
  onModeChange,
  onAuthenticated,
  onOpenOverview,
}) => {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [roleTitle, setRoleTitle] = useState('');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>('Fresher');
  const [resetToken, setResetToken] = useState(initialResetToken);
  const [verificationCode, setVerificationCode] = useState('');
  const [pendingVerificationEmail, setPendingVerificationEmail] = useState('');
  const [resendingCode, setResendingCode] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const resetMessages = () => {
    setError(null);
    setInfoMsg(null);
  };

  const handleGoogleSignIn = async () => {
    resetMessages();
    try {
      setGoogleLoading(true);
      const { user } = await api.signInWithGoogle();
      onAuthenticated(user);
    } catch (err: any) {
      const code = err?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        return;
      }
      setError(err?.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleResendCode = async () => {
    const targetEmail = (pendingVerificationEmail || email).trim();
    if (!targetEmail) return;
    resetMessages();
    try {
      setResendingCode(true);
      const res = await api.resendVerification(targetEmail);
      setInfoMsg(res.message);
    } catch (err: any) {
      setError(err.message || 'Could not resend verification code.');
    } finally {
      setResendingCode(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    resetMessages();

    if (mode === 'login') {
      if (!email.trim() || !password) {
        setError('Please enter both your email address and password.');
        return;
      }
      try {
        setLoading(true);
        const res = await api.login({ email: email.trim(), password });
        if (res.requiresVerification) {
          setPendingVerificationEmail(res.email || email.trim());
          setVerificationCode('');
          setInfoMsg(
            res.message ||
              'Please verify your email address with the 6-digit code sent to your inbox.'
          );
          onModeChange('verify');
          return;
        }
        if (res.user) {
          onAuthenticated(res.user);
        }
      } catch (err: any) {
        setError(err.message || 'Sign in failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'register') {
      if (fullName.trim().length < 2) {
        setError('Please enter your full name (at least 2 characters).');
        return;
      }
      if (!email.trim().includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('Password must be at least 8 characters and include at least one letter and one number.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      try {
        setLoading(true);
        const res = await api.register({
          email: email.trim(),
          password,
          fullName: fullName.trim(),
          roleTitle: roleTitle.trim() || undefined,
          experienceLevel,
        });
        if (res.requiresVerification) {
          setPendingVerificationEmail(res.email || email.trim());
          setVerificationCode('');
          setInfoMsg(
            res.message ||
              'We sent a 6-digit verification code to your email. Enter it below to complete sign-up.'
          );
          onModeChange('verify');
          return;
        }
        if (res.user) {
          onAuthenticated(res.user);
        }
      } catch (err: any) {
        setError(err.message || 'Registration failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'verify') {
      const cleanCode = verificationCode.replace(/\s+/g, '');
      if (!/^\d{6}$/.test(cleanCode)) {
        setError('Please enter the 6-digit verification code sent to your email.');
        return;
      }
      try {
        setLoading(true);
        const targetEmail = (pendingVerificationEmail || email).trim();
        const { user } = await api.verifyEmail(targetEmail, cleanCode);
        onAuthenticated(user);
      } catch (err: any) {
        setError(err.message || 'Verification failed.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'forgot') {
      if (!email.trim().includes('@')) {
        setError('Please enter a valid email address.');
        return;
      }
      try {
        setLoading(true);
        const res = await api.forgotPassword(email.trim());
        setInfoMsg(res.message);
      } catch (err: any) {
        setError(err.message || 'Could not process password reset request.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (mode === 'reset') {
      if (resetToken.trim().length < 16) {
        setError('Please paste the valid password reset token from your reset link.');
        return;
      }
      if (password.length < 8 || !/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
        setError('New password must be at least 8 characters and include a letter and a number.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
      try {
        setLoading(true);
        const res = await api.resetPassword(resetToken.trim(), password);
        setInfoMsg(res.message);
        setPassword('');
        setConfirmPassword('');
        setTimeout(() => {
          onModeChange('login');
        }, 1200);
      } catch (err: any) {
        setError(err.message || 'Password reset failed.');
      } finally {
        setLoading(false);
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
      <div className="w-full max-w-md space-y-5">
        {/* Top bar: Back to Sign In (on secondary modes) + Theme toggle */}
        <div className="flex items-center justify-between gap-3">
          {mode !== 'login' ? (
            <button
              type="button"
              onClick={() => {
                resetMessages();
                onModeChange('login');
              }}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400 hover:text-white transition-colors min-h-[36px]"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              Back to Sign In
            </button>
          ) : (
            <span className="text-[11px] font-semibold uppercase tracking-wider text-indigo-400">
              Member Sign In Required
            </span>
          )}

          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Toggle color theme"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/70 text-slate-300 hover:text-white transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}
        </div>

        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/75 border border-slate-800 shadow-2xl space-y-6">
          {/* Brand Header */}
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 to-cyan-400 p-[1px]">
                <div className="w-full h-full bg-slate-950 rounded-[11px] flex items-center justify-center">
                  <span className="font-extrabold text-base text-indigo-400">Iv</span>
                </div>
              </div>
              <span className="font-bold text-lg text-white">Intervex</span>
            </div>

            <h1 className="text-2xl font-extrabold text-white tracking-tight pt-1">
              {mode === 'login' && 'Sign in to your workspace'}
              {mode === 'register' && 'Create your Intervex account'}
              {mode === 'verify' && 'Verify your email address'}
              {mode === 'forgot' && 'Reset your password'}
              {mode === 'reset' && 'Set a new password'}
            </h1>
            <p className="text-xs text-slate-400">
              {mode === 'login' && 'Access your saved interviews, speaking metrics, and analytics across devices.'}
              {mode === 'register' && 'Use a valid, active email address. Your sessions and analytics are private to your account.'}
              {mode === 'verify' &&
                `Enter the 6-digit verification code sent to ${pendingVerificationEmail || email || 'your email'}.`}
              {mode === 'forgot' && 'Enter your account email to request a time-limited password reset token.'}
              {mode === 'reset' && 'Enter your reset token and choose a strong new password.'}
            </p>
          </div>

          {/* Alerts */}
          {error && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {infoMsg && (
            <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-emerald-300 text-xs flex items-start gap-2.5">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {(mode === 'login' || mode === 'register') && (
            <div className="space-y-4">
              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={googleLoading || loading}
                className="w-full min-h-[44px] flex items-center justify-center gap-2.5 px-4 py-2.5 rounded-xl bg-slate-950 hover:bg-slate-800 border border-slate-700/80 text-slate-100 text-sm font-semibold transition-all disabled:opacity-50"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>{googleLoading ? 'Signing in with Google...' : 'Continue with Google'}</span>
              </button>

              <div className="relative flex items-center">
                <div className="flex-grow border-t border-slate-800" />
                <span className="shrink mx-3 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  or with email
                </span>
                <div className="flex-grow border-t border-slate-800" />
              </div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === 'register' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Full Name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Alex Morgan"
                    autoComplete="name"
                    required
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'forgot') && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    autoComplete="email"
                    required
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            {mode === 'verify' && (
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    6-Digit Verification Code
                  </label>
                  <div className="relative">
                    <ShieldCheck className="w-4 h-4 text-emerald-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      value={verificationCode}
                      onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      placeholder="123456"
                      autoComplete="one-time-code"
                      required
                      className="w-full min-h-[46px] bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-lg font-mono tracking-[0.35em] text-slate-100 placeholder:text-slate-600 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-400 truncate max-w-[220px]">
                    Sent to {pendingVerificationEmail || email}
                  </span>
                  <button
                    type="button"
                    disabled={resendingCode}
                    onClick={handleResendCode}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold disabled:opacity-50"
                  >
                    {resendingCode ? 'Sending...' : 'Resend code'}
                  </button>
                </div>
              </div>
            )}

            {mode === 'reset' && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Reset Token
                </label>
                <input
                  type="text"
                  value={resetToken}
                  onChange={(e) => setResetToken(e.target.value)}
                  placeholder="Paste the reset token from your reset link"
                  required
                  className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-4 py-2.5 text-xs font-mono text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {mode === 'register' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Target Role (Optional)
                  </label>
                  <div className="relative">
                    <Briefcase className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={roleTitle}
                      onChange={(e) => setRoleTitle(e.target.value)}
                      placeholder="e.g. Data Analyst"
                      className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                    Experience Level
                  </label>
                  <select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
                  >
                    {EXPERIENCE_LEVELS.map((lvl) => (
                      <option key={lvl} value={lvl}>
                        {lvl}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {(mode === 'login' || mode === 'register' || mode === 'reset') && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-semibold text-slate-300">
                    {mode === 'reset' ? 'New Password' : 'Password'}
                  </label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        resetMessages();
                        onModeChange('forgot');
                      }}
                      className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'login' ? 'Enter your password' : 'Min 8 chars, letters + numbers'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-10 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-200 p-1"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {(mode === 'register' || mode === 'reset') && (
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  Confirm Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter password"
                    autoComplete="new-password"
                    required
                    className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl pl-10 pr-4 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[44px] flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold shadow-lg shadow-indigo-600/25 transition-all disabled:opacity-50"
            >
              {loading ? (
                <span>Please wait...</span>
              ) : (
                <>
                  <Sparkles className="w-4 h-4 text-cyan-300" />
                  <span>
                    {mode === 'login' && 'Sign In'}
                    {mode === 'register' && 'Create Account'}
                    {mode === 'verify' && 'Verify Email & Sign In'}
                    {mode === 'forgot' && 'Request Password Reset'}
                    {mode === 'reset' && 'Update Password'}
                  </span>
                </>
              )}
            </button>
          </form>

          {/* Footer Switchers */}
          <div className="pt-4 border-t border-slate-800 text-center text-xs text-slate-400 space-y-2">
            {mode === 'login' && (
              <p>
                New to Intervex?{' '}
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onModeChange('register');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold"
                >
                  Create a free account
                </button>
              </p>
            )}
            {mode === 'register' && (
              <p>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onModeChange('login');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold"
                >
                  Sign in here
                </button>
              </p>
            )}
            {mode === 'forgot' && (
              <div className="space-y-1.5">
                <p>
                  Already have a reset token?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      onModeChange('reset');
                    }}
                    className="text-cyan-400 hover:text-cyan-300 font-semibold"
                  >
                    Enter reset token
                  </button>
                </p>
                <p>
                  Remembered your password?{' '}
                  <button
                    type="button"
                    onClick={() => {
                      resetMessages();
                      onModeChange('login');
                    }}
                    className="text-indigo-400 hover:text-indigo-300 font-semibold"
                  >
                    Back to Sign In
                  </button>
                </p>
              </div>
            )}
            {mode === 'verify' && (
              <p>
                Entered the wrong email?{' '}
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onModeChange('register');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold"
                >
                  Use a different email
                </button>
              </p>
            )}
            {mode === 'reset' && (
              <p>
                <button
                  type="button"
                  onClick={() => {
                    resetMessages();
                    onModeChange('login');
                  }}
                  className="text-indigo-400 hover:text-indigo-300 font-semibold"
                >
                  Return to Sign In
                </button>
              </p>
            )}
            <p className="pt-1">
              <button
                type="button"
                onClick={onOpenOverview}
                className="text-[11px] text-slate-500 hover:text-slate-300 transition-colors underline underline-offset-2"
              >
                About Intervex Platform
              </button>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
