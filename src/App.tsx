import React, { useState, useEffect, useCallback } from 'react';
import { AlertCircle, X, Trash2, RefreshCw } from 'lucide-react';
import { Header, AppView } from './components/Header';
import { Dashboard } from './components/Dashboard';
import { InterviewConfig } from './components/InterviewConfig';
import { InterviewSession } from './components/InterviewSession';
import { FinalReportView } from './components/FinalReportView';
import { PastInterviews } from './components/PastInterviews';
import { AnalyticsView } from './components/AnalyticsView';
import { AIConfigModal } from './components/AIConfigModal';
import { LandingPage } from './components/LandingPage';
import { AuthViews, AuthMode } from './components/AuthViews';
import { ProfileView } from './components/ProfileView';
import { PrepAssistant } from './components/PrepAssistant';
import { onAuthStateChanged } from 'firebase/auth';
import { api, setUnauthorizedHandler } from './services/api';
import { auth } from './services/firebase';
import { storage } from './utils/storage';
import {
  Session,
  SessionConfig,
  AIHealthStatus,
  PerformanceSummary,
  User,
  ThemeMode,
} from './types';

export default function App() {
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [authChecked, setAuthChecked] = useState<boolean>(false);
  const [unauthView, setUnauthView] = useState<'landing' | AuthMode>('login');
  const [initialResetToken, setInitialResetToken] = useState<string>('');

  const [currentView, setCurrentView] = useState<AppView>('dashboard');
  const [theme, setTheme] = useState<ThemeMode>(() => storage.getTheme());

  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [sessions, setSessions] = useState<Session[]>([]);
  const [summary, setSummary] = useState<PerformanceSummary | null>(null);
  const [aiHealth, setAIHealth] = useState<AIHealthStatus | null>(null);
  const [checkingHealth, setCheckingHealth] = useState<boolean>(false);
  const [isAISettingsOpen, setIsAISettingsOpen] = useState<boolean>(false);
  const [initialConfigPreset, setInitialConfigPreset] = useState<Partial<SessionConfig> | undefined>();
  const [loading, setLoading] = useState<boolean>(false);

  const [appError, setAppError] = useState<string | null>(null);
  const [pendingDeleteSessionId, setPendingDeleteSessionId] = useState<string | null>(null);
  const [deletingSession, setDeletingSession] = useState<boolean>(false);

  // Apply color theme class on documentElement
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', theme === 'dark');
    root.classList.toggle('light', theme === 'light');
    storage.setTheme(theme);
  }, [theme]);

  // Fetch user-scoped sessions & performance summary
  const refreshData = useCallback(async () => {
    try {
      const [sessionsRes, summaryRes] = await Promise.all([
        api.listSessions({ limit: 50 }).catch(() => ({ sessions: [], total: 0 })),
        api.getPerformanceSummary().catch(() => null),
      ]);
      setSessions(sessionsRes.sessions);
      setSummary(summaryRes);
    } catch (err) {
      console.error('Error fetching data:', err);
    }
  }, []);

  const checkHealth = useCallback(async () => {
    try {
      setCheckingHealth(true);
      const health = await api.checkAIHealth();
      setAIHealth(health);
    } catch (err: any) {
      setAIHealth({
        status: 'disconnected',
        provider: 'local',
        baseUrl: 'http://localhost:1234/v1',
        model: 'local-model',
        message: err.message || 'Cannot connect to AI endpoint',
      });
    } finally {
      setCheckingHealth(false);
    }
  }, []);

  // Register global 401 unauthorized handler & inspect resetToken URL parameter
  useEffect(() => {
    setUnauthorizedHandler(() => {
      setAuthUser(null);
      setActiveSession(null);
      setSessions([]);
      setSummary(null);
      setUnauthView('login');
      setAppError('Your session expired. Please sign in again.');
    });

    const params = new URLSearchParams(window.location.search);
    const token = params.get('resetToken');
    if (token) {
      setInitialResetToken(token);
      setUnauthView('reset');
      params.delete('resetToken');
      const cleaned = params.toString();
      const nextUrl = window.location.pathname + (cleaned ? `?${cleaned}` : '');
      window.history.replaceState({}, '', nextUrl);
    }

    return () => setUnauthorizedHandler(null);
  }, []);

  // Bootstrap authentication state from Firebase Auth or HTTP-only session cookie
  useEffect(() => {
    let mounted = true;
    let bootstrapped = false;

    const hydrateUser = async () => {
      try {
        const res = await api.getMe();
        if (!mounted) return;
        if (res?.user) {
          setAuthUser(res.user);
          if (res.user.preferences?.theme) {
            setTheme(res.user.preferences.theme);
            storage.setUserPreferences(res.user.id, res.user.preferences);
          }
        }
      } catch {
        // User is not authenticated
      } finally {
        if (mounted) setAuthChecked(true);
      }
    };

    const unsubscribe = onAuthStateChanged(auth, () => {
      if (!bootstrapped) {
        bootstrapped = true;
        hydrateUser();
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  // Load protected data whenever authenticated user changes
  useEffect(() => {
    if (authUser) {
      refreshData();
      checkHealth();
    }
  }, [authUser, refreshData, checkHealth]);

  const handleAuthenticated = (user: User) => {
    setAppError(null);
    setAuthUser(user);
    setCurrentView('dashboard');
    if (user.preferences?.theme) {
      setTheme(user.preferences.theme);
      storage.setUserPreferences(user.id, user.preferences);
    }
  };

  const handleUserUpdated = (updated: User) => {
    setAuthUser(updated);
    if (updated.preferences) {
      storage.setUserPreferences(updated.id, updated.preferences);
      if (updated.preferences.theme && updated.preferences.theme !== theme) {
        setTheme(updated.preferences.theme);
      }
    }
  };

  const handleToggleTheme = async () => {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    if (authUser) {
      try {
        const { user } = await api.updatePreferences({ theme: nextTheme });
        setAuthUser(user);
        storage.setUserPreferences(user.id, user.preferences);
      } catch {
        // Non-blocking: local preference still persists
      }
    }
  };

  const handleLogout = async () => {
    const prevUserId = authUser?.id;
    try {
      await api.logout();
    } catch {
      // Ignore network errors during logout
    } finally {
      storage.clearUserLocalCache(prevUserId);
      setAuthUser(null);
      setActiveSession(null);
      setSessions([]);
      setSummary(null);
      setAppError(null);
      setCurrentView('dashboard');
      setUnauthView('login');
    }
  };

  // Navigate to config with optional preset
  const handleStartNew = (preset?: Partial<SessionConfig>) => {
    setAppError(null);
    setInitialConfigPreset(preset);
    setCurrentView('config');
  };

  // Launch interview session
  const handleStartInterview = async (config: SessionConfig) => {
    setAppError(null);
    setLoading(true);
    try {
      const newSession = await api.createSession(config);
      setActiveSession(newSession);
      setCurrentView('session');
      refreshData();
    } finally {
      setLoading(false);
    }
  };

  // View an existing session (either resume session or review report)
  const handleViewSession = async (sessionId: string) => {
    setAppError(null);
    try {
      setLoading(true);
      const session = await api.getSession(sessionId);
      setActiveSession(session);
      if (session.status === 'completed') {
        setCurrentView('report');
      } else {
        setCurrentView('session');
      }
    } catch (err: any) {
      setAppError('Failed to load session: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  // Request deletion confirmation via non-blocking React modal
  const handleDeleteSessionRequest = (sessionId: string) => {
    setAppError(null);
    setPendingDeleteSessionId(sessionId);
  };

  const confirmDeleteSession = async () => {
    if (!pendingDeleteSessionId) return;
    try {
      setDeletingSession(true);
      await api.deleteSession(pendingDeleteSessionId);
      if (activeSession?.id === pendingDeleteSessionId) {
        setActiveSession(null);
        setCurrentView('dashboard');
      }
      setPendingDeleteSessionId(null);
      refreshData();
    } catch (err: any) {
      setPendingDeleteSessionId(null);
      setAppError('Failed to delete session: ' + (err.message || 'Unknown error'));
    } finally {
      setDeletingSession(false);
    }
  };

  // Complete session & generate final report
  const handleFinishSession = async () => {
    if (!activeSession) return;
    setAppError(null);
    try {
      setLoading(true);
      const res = await api.completeSession(activeSession.id);
      setActiveSession(res.session);
      setCurrentView('report');
      refreshData();
    } catch (err: any) {
      setAppError('Failed to generate final report: ' + (err.message || 'Unknown error'));
    } finally {
      setLoading(false);
    }
  };

  // Auth loading state
  if (!authChecked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col items-center justify-center gap-3 font-sans">
        <RefreshCw className="w-7 h-7 text-indigo-400 animate-spin" />
        <p className="text-xs font-medium text-slate-400">Initializing Intervex workspace...</p>
      </div>
    );
  }

  // Public Unauthenticated Views
  if (!authUser) {
    if (unauthView === 'landing') {
      return (
        <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white">
          <LandingPage
            onSignIn={() => setUnauthView('login')}
            onRegister={() => setUnauthView('register')}
            theme={theme}
            onToggleTheme={handleToggleTheme}
          />
        </div>
      );
    }

    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 font-sans selection:bg-indigo-500 selection:text-white">
        {appError && (
          <div className="max-w-md mx-auto pt-6 px-4">
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{appError}</span>
              </div>
              <button
                type="button"
                onClick={() => setAppError(null)}
                aria-label="Dismiss alert"
                className="text-rose-300 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
        <AuthViews
          mode={unauthView}
          initialResetToken={initialResetToken}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onModeChange={(nextMode) => {
            setAppError(null);
            setUnauthView(nextMode);
          }}
          onAuthenticated={handleAuthenticated}
          onOpenOverview={() => {
            setAppError(null);
            setUnauthView('landing');
          }}
        />
      </div>
    );
  }

  // Protected Authenticated Workspace
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col font-sans selection:bg-indigo-500 selection:text-white">
      <Header
        currentView={currentView}
        onNavigate={(view) => {
          setAppError(null);
          if (view === 'config') handleStartNew();
          else setCurrentView(view);
        }}
        aiHealth={aiHealth}
        checkingHealth={checkingHealth}
        onOpenAISettings={() => setIsAISettingsOpen(true)}
        user={authUser}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onLogout={handleLogout}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pt-6 sm:pt-8">
        {appError && (
          <div className="mb-6 p-3.5 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs sm:text-sm flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              <span>{appError}</span>
            </div>
            <button
              type="button"
              onClick={() => setAppError(null)}
              aria-label="Dismiss error"
              className="p-1 rounded-lg hover:bg-rose-500/20 text-rose-300 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {currentView === 'dashboard' && (
          <Dashboard
            userName={authUser.fullName}
            onStartNew={handleStartNew}
            onViewSession={handleViewSession}
            onDeleteSession={handleDeleteSessionRequest}
            onViewHistory={() => setCurrentView('history')}
            onViewAnalytics={() => setCurrentView('analytics')}
            onOpenPrepAI={() => setCurrentView('prep')}
            recentSessions={sessions}
            summary={summary}
            loading={loading}
          />
        )}

        {currentView === 'config' && (
          <InterviewConfig
            userId={authUser.id}
            defaultCameraMode={authUser.preferences?.defaultCameraMode}
            initialConfig={initialConfigPreset}
            onStartInterview={handleStartInterview}
            aiHealth={aiHealth}
            onOpenAISettings={() => setIsAISettingsOpen(true)}
            loading={loading}
            onCancel={() => setCurrentView('dashboard')}
          />
        )}

        {currentView === 'session' && activeSession && (
          <InterviewSession
            userId={authUser.id}
            session={activeSession}
            onSessionUpdated={(updated) => setActiveSession(updated)}
            onFinishSession={handleFinishSession}
            onOpenAISettings={() => setIsAISettingsOpen(true)}
          />
        )}

        {currentView === 'report' && activeSession && (
          <FinalReportView
            session={activeSession}
            onRestart={() =>
              handleStartNew({
                jobTitle: activeSession.jobTitle,
                skills: activeSession.skills,
                experienceLevel: activeSession.experienceLevel,
                interviewType: activeSession.interviewType,
              })
            }
            onBackToDashboard={() => {
              setActiveSession(null);
              setCurrentView('dashboard');
              refreshData();
            }}
          />
        )}

        {currentView === 'history' && (
          <PastInterviews
            sessions={sessions}
            onViewSession={handleViewSession}
            onDeleteSession={handleDeleteSessionRequest}
            onStartNew={() => handleStartNew()}
          />
        )}

        {currentView === 'analytics' && (
          <AnalyticsView
            summary={summary}
            onStartNew={() => handleStartNew()}
          />
        )}

        {currentView === 'prep' && (
          <PrepAssistant
            user={authUser}
            aiHealth={aiHealth}
            onOpenAISettings={() => setIsAISettingsOpen(true)}
            onStartPractice={(preset) => handleStartNew(preset)}
          />
        )}

        {currentView === 'profile' && (
          <ProfileView
            user={authUser}
            onUserUpdated={handleUserUpdated}
            onLogout={handleLogout}
            onBack={() => setCurrentView('dashboard')}
          />
        )}
      </main>

      {/* Non-blocking Delete Session Confirmation Modal */}
      {pendingDeleteSessionId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-2xl bg-slate-900 border border-slate-800 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-400 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-white">Delete Interview Session?</h3>
                <p className="text-xs text-slate-400 leading-relaxed">
                  This will permanently delete the interview questions, your submitted answers, AI evaluations, and final report. This action cannot be undone.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={deletingSession}
                onClick={() => setPendingDeleteSessionId(null)}
                className="min-h-[40px] px-4 py-2 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:bg-slate-800 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deletingSession}
                onClick={confirmDeleteSession}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold shadow-md shadow-rose-600/20 transition-colors disabled:opacity-50"
              >
                {deletingSession ? 'Deleting...' : 'Delete Session'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* AI Configuration Modal */}
      <AIConfigModal
        isOpen={isAISettingsOpen}
        onClose={() => setIsAISettingsOpen(false)}
        currentHealth={aiHealth}
        onHealthUpdated={(health) => setAIHealth(health)}
      />
    </div>
  );
}
