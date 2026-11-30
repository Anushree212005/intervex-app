import React, { useState } from 'react';
import {
  Sparkles,
  Cpu,
  History,
  BarChart3,
  LayoutDashboard,
  AlertCircle,
  RefreshCw,
  Sun,
  Moon,
  User as UserIcon,
  LogOut,
  Menu,
  X,
  MessageSquare,
} from 'lucide-react';
import { AIHealthStatus, ThemeMode, User } from '../types';

export type AppView =
  | 'dashboard'
  | 'config'
  | 'session'
  | 'report'
  | 'history'
  | 'analytics'
  | 'prep'
  | 'profile';

interface HeaderProps {
  currentView: AppView;
  onNavigate: (view: 'dashboard' | 'config' | 'history' | 'analytics' | 'prep' | 'profile') => void;
  aiHealth: AIHealthStatus | null;
  checkingHealth: boolean;
  onOpenAISettings: () => void;
  user: User;
  theme: ThemeMode;
  onToggleTheme: () => void;
  onLogout: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentView,
  onNavigate,
  aiHealth,
  checkingHealth,
  onOpenAISettings,
  user,
  theme,
  onToggleTheme,
  onLogout,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAIConnected = aiHealth?.status === 'connected';

  const handleNav = (view: 'dashboard' | 'config' | 'history' | 'analytics' | 'prep' | 'profile') => {
    setMobileMenuOpen(false);
    onNavigate(view);
  };

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800/80 bg-slate-950/85 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2">
        {/* Brand */}
        <button
          type="button"
          onClick={() => handleNav('dashboard')}
          className="flex items-center gap-2.5 text-left group select-none shrink-0"
        >
          <div className="w-9 h-9 rounded-xl bg-gradient-to-tr from-indigo-600 via-indigo-500 to-cyan-400 p-[1px] shadow-md shadow-indigo-500/20">
            <div className="w-full h-full bg-slate-950 rounded-[11px] flex items-center justify-center">
              <span className="font-extrabold text-lg tracking-tight bg-gradient-to-r from-indigo-400 to-cyan-300 bg-clip-text text-transparent">
                Iv
              </span>
            </div>
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-base sm:text-lg text-white tracking-tight">Intervex</span>
              <span className="hidden sm:inline-block text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-500/10 text-indigo-400 border border-indigo-500/20">
                Studio
              </span>
            </div>
          </div>
        </button>

        {/* Desktop Navigation */}
        <nav className="hidden lg:flex items-center gap-1 bg-slate-900/60 p-1 rounded-xl border border-slate-800/60">
          <button
            type="button"
            onClick={() => handleNav('dashboard')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              currentView === 'dashboard'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <LayoutDashboard className="w-3.5 h-3.5" />
            Dashboard
          </button>

          <button
            type="button"
            onClick={() => handleNav('config')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              currentView === 'config'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
            New Interview
          </button>

          <button
            type="button"
            onClick={() => handleNav('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              currentView === 'history'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <History className="w-3.5 h-3.5" />
            History
          </button>

          <button
            type="button"
            onClick={() => handleNav('analytics')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              currentView === 'analytics'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Analytics
          </button>

          <button
            type="button"
            onClick={() => handleNav('prep')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-all ${
              currentView === 'prep'
                ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/40'
            }`}
          >
            <MessageSquare className="w-3.5 h-3.5 text-indigo-400" />
            Prep AI
          </button>
        </nav>

        {/* Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          {/* AI Health Button */}
          <button
            type="button"
            onClick={onOpenAISettings}
            title="Configure AI Model & Endpoint"
            className={`min-h-[38px] flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-medium border transition-all whitespace-nowrap ${
              isAIConnected
                ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30 hover:bg-emerald-500/20'
                : 'bg-rose-500/10 text-rose-300 border-rose-500/30 hover:bg-rose-500/20'
            }`}
          >
            {checkingHealth ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin text-slate-400" />
            ) : isAIConnected ? (
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
            ) : (
              <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0" />
            )}

            <span className="hidden sm:inline">
              {isAIConnected
                ? `${aiHealth?.provider === 'gemini' ? 'Gemini' : 'Local'}: Ready`
                : 'AI Setup'}
            </span>
            <Cpu className="w-3.5 h-3.5 opacity-70" />
          </button>

          {/* Theme Toggle */}
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle color theme"
            title={theme === 'dark' ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 text-slate-300 hover:text-white transition-colors"
          >
            {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Account / Profile Button */}
          <button
            type="button"
            onClick={() => handleNav('profile')}
            className={`hidden sm:flex min-h-[38px] items-center gap-2 px-3 py-1.5 rounded-xl border text-xs font-medium transition-all max-w-[160px] ${
              currentView === 'profile'
                ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                : 'bg-slate-900/60 border-slate-800 text-slate-200 hover:border-slate-700'
            }`}
            title="Account & Preferences"
          >
            <UserIcon className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
            <span className="truncate">{user.fullName}</span>
          </button>

          {/* Desktop Logout */}
          <button
            type="button"
            onClick={onLogout}
            title="Sign Out"
            aria-label="Sign Out"
            className="hidden sm:flex min-h-[38px] min-w-[38px] items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 text-slate-400 hover:text-rose-400 hover:border-rose-500/30 transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>

          {/* Mobile Hamburger Menu */}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            aria-label="Toggle navigation menu"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/60 text-slate-200"
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Responsive Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div className="lg:hidden border-t border-slate-800 bg-slate-950/95 px-4 py-3 space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => handleNav('dashboard')}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
                currentView === 'dashboard'
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => handleNav('config')}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
                currentView === 'config'
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300'
              }`}
            >
              <Sparkles className="w-4 h-4 text-cyan-400" />
              New Interview
            </button>
            <button
              type="button"
              onClick={() => handleNav('history')}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
                currentView === 'history'
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300'
              }`}
            >
              <History className="w-4 h-4" />
              History
            </button>
            <button
              type="button"
              onClick={() => handleNav('analytics')}
              className={`min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
                currentView === 'analytics'
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              Analytics
            </button>
            <button
              type="button"
              onClick={() => handleNav('prep')}
              className={`col-span-2 min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-semibold border ${
                currentView === 'prep'
                  ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                  : 'bg-slate-900/60 border-slate-800 text-slate-300'
              }`}
            >
              <MessageSquare className="w-4 h-4 text-indigo-400" />
              Prep AI &amp; Company Questions
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
            <button
              type="button"
              onClick={() => handleNav('profile')}
              className="flex-1 min-h-[44px] flex items-center gap-2 px-3 py-2 rounded-xl bg-slate-900/60 border border-slate-800 text-xs font-semibold text-slate-200 truncate"
            >
              <UserIcon className="w-4 h-4 text-indigo-400 shrink-0" />
              <span className="truncate">{user.fullName}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMobileMenuOpen(false);
                onLogout();
              }}
              className="min-h-[44px] flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-400 text-xs font-semibold"
            >
              <LogOut className="w-4 h-4" />
              Sign Out
            </button>
          </div>
        </div>
      )}
    </header>
  );
};
