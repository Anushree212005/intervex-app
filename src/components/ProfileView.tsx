import React, { useState } from 'react';
import {
  User as UserIcon,
  Mail,
  Briefcase,
  Shield,
  Lock,
  Save,
  CheckCircle2,
  AlertCircle,
  Sun,
  Moon,
  Volume2,
  Video,
  LogOut,
} from 'lucide-react';
import { api } from '../services/api';
import { User, ExperienceLevel, ThemeMode } from '../types';

interface ProfileViewProps {
  user: User;
  onUserUpdated: (user: User) => void;
  onLogout: () => void;
  onBack: () => void;
}

const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  'Student',
  'Fresher',
  'Entry Level',
  'Mid-Level',
  'Senior',
];

export const ProfileView: React.FC<ProfileViewProps> = ({
  user,
  onUserUpdated,
  onLogout,
  onBack,
}) => {
  const [fullName, setFullName] = useState(user.fullName);
  const [roleTitle, setRoleTitle] = useState(user.roleTitle || '');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel | ''>(
    user.experienceLevel || ''
  );
  const [bio, setBio] = useState(user.bio || '');
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileMsg, setProfileMsg] = useState<string | null>(null);
  const [profileErr, setProfileErr] = useState<string | null>(null);

  // Password form
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [pwdMsg, setPwdMsg] = useState<string | null>(null);
  const [pwdErr, setPwdErr] = useState<string | null>(null);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileMsg(null);
    setProfileErr(null);

    if (fullName.trim().length < 2) {
      setProfileErr('Full name must be at least 2 characters.');
      return;
    }

    try {
      setSavingProfile(true);
      const { user: updated } = await api.updateProfile({
        fullName: fullName.trim(),
        roleTitle: roleTitle.trim() || null,
        experienceLevel: experienceLevel || null,
        bio: bio.trim() || null,
      });
      onUserUpdated(updated);
      setProfileMsg('Profile details saved.');
    } catch (err: any) {
      setProfileErr(err.message || 'Failed to save profile.');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleUpdatePrefs = async (partial: Partial<User['preferences']>) => {
    try {
      const { user: updated } = await api.updatePreferences(partial);
      onUserUpdated(updated);
    } catch (err: any) {
      setProfileErr(err.message || 'Failed to update preferences.');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdMsg(null);
    setPwdErr(null);

    if (!currentPassword) {
      setPwdErr('Please enter your current password.');
      return;
    }
    if (newPassword.length < 8 || !/[A-Za-z]/.test(newPassword) || !/[0-9]/.test(newPassword)) {
      setPwdErr('New password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setPwdErr('New passwords do not match.');
      return;
    }

    try {
      setSavingPwd(true);
      const res = await api.changePassword({ currentPassword, newPassword });
      setPwdMsg(res.message);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmNewPassword('');
    } catch (err: any) {
      setPwdErr(err.message || 'Failed to change password.');
    } finally {
      setSavingPwd(false);
    }
  };

  const currentTheme: ThemeMode = user.preferences?.theme === 'light' ? 'light' : 'dark';

  return (
    <div className="max-w-4xl mx-auto space-y-6 pb-20 animate-in fade-in duration-200">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight flex items-center gap-2.5">
            <UserIcon className="w-6 h-6 text-indigo-400" />
            Account & Preferences
          </h1>
          <p className="text-slate-400 text-xs sm:text-sm mt-1">
            Manage your candidate profile, interview defaults, theme, and account security.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-800 text-xs font-semibold text-slate-300 hover:bg-slate-800/50 transition-colors"
          >
            Back to Dashboard
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 hover:bg-rose-500/20 text-xs font-semibold transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </div>

      {/* Profile Form */}
      <form
        onSubmit={handleSaveProfile}
        className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-5"
      >
        <div className="flex items-center justify-between border-b border-slate-800/70 pb-3">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Briefcase className="w-4 h-4 text-indigo-400" />
            Candidate Details
          </h2>
          <span className="text-[11px] text-slate-400">
            Joined {new Date(user.createdAt).toLocaleDateString()}
          </span>
        </div>

        {profileErr && (
          <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{profileErr}</span>
          </div>
        )}
        {profileMsg && (
          <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{profileMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">Full Name</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              required
              className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Account Email
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={user.email}
                disabled
                className="w-full min-h-[44px] bg-slate-950/60 border border-slate-800 rounded-xl pl-10 pr-3.5 py-2 text-sm text-slate-400 cursor-not-allowed"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Target Job Title
            </label>
            <input
              type="text"
              value={roleTitle}
              onChange={(e) => setRoleTitle(e.target.value)}
              placeholder="e.g., Product Manager, Software Engineer"
              className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Experience Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel | '')}
              className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              <option value="">Select experience level</option>
              {EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-300 mb-1.5">
            Career Goals / Preparation Notes (Optional)
          </label>
          <textarea
            value={bio}
            onChange={(e) => setBio(e.target.value)}
            rows={3}
            maxLength={600}
            placeholder="Describe roles you are targeting or focus areas for upcoming interviews..."
            className="w-full bg-slate-950 border border-slate-700/80 rounded-xl p-3 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
          />
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingProfile}
            className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-md shadow-indigo-600/20 transition-all disabled:opacity-50"
          >
            <Save className="w-3.5 h-3.5" />
            {savingProfile ? 'Saving...' : 'Save Profile'}
          </button>
        </div>
      </form>

      {/* Synced Preferences */}
      <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-4">
        <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2 border-b border-slate-800/70 pb-3">
          <Shield className="w-4 h-4 text-cyan-400" />
          Workspace & Studio Preferences (Synced Across Devices)
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <button
            type="button"
            onClick={() => handleUpdatePrefs({ theme: currentTheme === 'dark' ? 'light' : 'dark' })}
            className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 text-left space-y-1.5 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Color Theme</span>
              {currentTheme === 'dark' ? (
                <Moon className="w-4 h-4 text-indigo-400" />
              ) : (
                <Sun className="w-4 h-4 text-amber-400" />
              )}
            </div>
            <p className="text-xs text-slate-400 capitalize">Current: {currentTheme} mode</p>
          </button>

          <button
            type="button"
            onClick={() => handleUpdatePrefs({ autoSpeak: !user.preferences.autoSpeak })}
            className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 text-left space-y-1.5 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Auto-Read Questions</span>
              <Volume2
                className={`w-4 h-4 ${
                  user.preferences.autoSpeak ? 'text-emerald-400' : 'text-slate-500'
                }`}
              />
            </div>
            <p className="text-xs text-slate-400">
              {user.preferences.autoSpeak ? 'Enabled (TTS on)' : 'Manual replay only'}
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              handleUpdatePrefs({ defaultCameraMode: !user.preferences.defaultCameraMode })
            }
            className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 hover:border-indigo-500/40 text-left space-y-1.5 transition-all"
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-200">Default Camera Mode</span>
              <Video
                className={`w-4 h-4 ${
                  user.preferences.defaultCameraMode ? 'text-cyan-400' : 'text-slate-500'
                }`}
              />
            </div>
            <p className="text-xs text-slate-400">
              {user.preferences.defaultCameraMode ? 'Live Camera Studio' : 'Standard Workstation'}
            </p>
          </button>
        </div>
      </div>

      {/* Change Password */}
      {user.authProvider === 'google' ? (
        <div className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-2">
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
            <Lock className="w-4 h-4 text-emerald-400" />
            Account Security
          </h2>
          <p className="text-xs text-slate-400 leading-relaxed">
            You are signed in with Google. Password and two-factor security settings are managed directly through your Google account.
          </p>
        </div>
      ) : (
        <form
          onSubmit={handleChangePassword}
          className="p-6 rounded-3xl bg-slate-900/60 border border-slate-800/80 space-y-4"
        >
          <h2 className="text-sm font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2 border-b border-slate-800/70 pb-3">
            <Lock className="w-4 h-4 text-amber-400" />
            Change Password
          </h2>

          {pwdErr && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{pwdErr}</span>
            </div>
          )}
          {pwdMsg && (
            <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{pwdMsg}</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Current Password
              </label>
              <input
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                required
                className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                New Password
              </label>
              <input
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                placeholder="Min 8 chars + number"
                required
                className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                Confirm New Password
              </label>
              <input
                type="password"
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                autoComplete="new-password"
                required
                className="w-full min-h-[44px] bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2 text-sm text-slate-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingPwd}
              className="min-h-[42px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-100 text-xs font-bold border border-slate-700 transition-all disabled:opacity-50"
            >
              <Lock className="w-3.5 h-3.5" />
              {savingPwd ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
