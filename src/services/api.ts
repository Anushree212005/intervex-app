import { signInWithPopup, signOut } from 'firebase/auth';
import { auth, googleProvider } from './firebase';
import {
  Session,
  SessionConfig,
  QuestionData,
  EvaluationResult,
  FinalReport,
  AIHealthStatus,
  AIConfigData,
  PerformanceSummary,
  FacialAnalysisResult,
  PresenceSummary,
  SpeakingMetrics,
  User,
  UserPreferences,
  ExperienceLevel,
  PrepAIResponse,
  PrepHistoryEntry,
} from '../types';

let unauthorizedHandler: (() => void) | null = null;
// Kept strictly in runtime memory (never localStorage/sessionStorage) so cross-site iframes
// where browsers block third-party cookies still remain authenticated after login/register.
let runtimeSessionToken: string | null = null;

export function setUnauthorizedHandler(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

async function resolveBearerToken(): Promise<string | null> {
  if (auth.currentUser) {
    try {
      return await auth.currentUser.getIdToken();
    } catch {
      // Fall back to runtimeSessionToken if Firebase token refresh fails
    }
  }
  return runtimeSessionToken;
}

async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers || {});
  headers.set('X-Requested-With', 'IntroX-Client');
  if (init.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (!headers.has('Authorization')) {
    const token = await resolveBearerToken();
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
  }

  const res = await fetch(input, {
    ...init,
    headers,
    credentials: 'include',
  });

  if (res.status === 401 && unauthorizedHandler && !input.startsWith('/api/auth/')) {
    runtimeSessionToken = null;
    unauthorizedHandler();
  }

  return res;
}

export const api = {
  // Authentication & Accounts
  async register(payload: {
    email: string;
    password: string;
    fullName: string;
    roleTitle?: string;
    experienceLevel?: ExperienceLevel;
  }): Promise<{ user?: User; requiresVerification?: boolean; email?: string; message?: string }> {
    const res = await apiFetch('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to register account.');
    if (typeof data.sessionToken === 'string' && data.sessionToken) {
      runtimeSessionToken = data.sessionToken;
    }
    return data;
  },

  async login(payload: {
    email: string;
    password: string;
  }): Promise<{ user?: User; requiresVerification?: boolean; email?: string; message?: string }> {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 403 && data.requiresVerification) {
      return {
        requiresVerification: true,
        email: data.email,
        message: data.error || 'Please verify your email address.',
      };
    }
    if (!res.ok) throw new Error(data.error || 'Failed to sign in.');
    if (typeof data.sessionToken === 'string' && data.sessionToken) {
      runtimeSessionToken = data.sessionToken;
    }
    return { user: data.user };
  },

  async verifyEmail(email: string, code: string): Promise<{ user: User }> {
    const res = await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ email, code }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Email verification failed.');
    if (typeof data.sessionToken === 'string' && data.sessionToken) {
      runtimeSessionToken = data.sessionToken;
    }
    return { user: data.user };
  },

  async resendVerification(email: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/resend-verification', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Could not resend verification code.');
    return data;
  },

  async signInWithGoogle(): Promise<{ user: User }> {
    const credential = await signInWithPopup(auth, googleProvider);
    const idToken = await credential.user.getIdToken(true);
    const res = await apiFetch('/api/auth/me', {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.user) {
      throw new Error(data.error || 'Failed to complete Google sign-in.');
    }
    return { user: data.user };
  },

  async logout(): Promise<void> {
    try {
      await Promise.allSettled([
        apiFetch('/api/auth/logout', { method: 'POST' }),
        auth.currentUser ? signOut(auth) : Promise.resolve(),
      ]);
    } finally {
      runtimeSessionToken = null;
    }
  },

  async getMe(): Promise<{ user: User } | null> {
    const res = await apiFetch('/api/auth/me');
    if (res.status === 401) {
      runtimeSessionToken = null;
      return null;
    }
    if (!res.ok) return null;
    return res.json();
  },

  async forgotPassword(email: string): Promise<{
    success: boolean;
    emailConfigured?: boolean;
    message: string;
  }> {
    const res = await apiFetch('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to request password reset.');
    return data;
  },

  async resetPassword(token: string, newPassword: string): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to reset password.');
    return data;
  },

  // Profile & Preferences
  async updateProfile(payload: {
    fullName?: string;
    roleTitle?: string | null;
    experienceLevel?: ExperienceLevel | null;
    bio?: string | null;
  }): Promise<{ user: User }> {
    const res = await apiFetch('/api/profile', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to update profile.');
    return data;
  },

  async changePassword(payload: {
    currentPassword: string;
    newPassword: string;
  }): Promise<{ success: boolean; message: string }> {
    const res = await apiFetch('/api/profile/password', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to change password.');
    return data;
  },

  async updatePreferences(partial: Partial<UserPreferences>): Promise<{ user: User }> {
    const res = await apiFetch('/api/profile/preferences', {
      method: 'PUT',
      body: JSON.stringify(partial),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || 'Failed to save preferences.');
    return data;
  },

  // AI Health & Configuration
  async checkAIHealth(): Promise<AIHealthStatus> {
    const res = await apiFetch('/api/ai/health');
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.message || err.error || 'Failed to check AI health');
    }
    return res.json();
  },

  async getAIConfig(): Promise<AIConfigData> {
    const res = await apiFetch('/api/ai/config');
    if (!res.ok) throw new Error('Failed to fetch AI configuration');
    return res.json();
  },

  async updateAIConfig(config: {
    provider?: 'local' | 'gemini';
    baseUrl?: string;
    model?: string;
    apiKey?: string;
  }): Promise<{ success: boolean; config: AIConfigData }> {
    const res = await apiFetch('/api/ai/config', {
      method: 'POST',
      body: JSON.stringify(config),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to update AI configuration');
    }
    return res.json();
  },

  async transcribeAudio(audio: string, mimeType: string): Promise<{ transcript: string }> {
    const res = await apiFetch('/api/ai/transcribe', {
      method: 'POST',
      body: JSON.stringify({ audio, mimeType }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to transcribe voice recording');
    }
    return data;
  },

  async parseResumePdf(fileData: string): Promise<{ text: string }> {
    const res = await apiFetch('/api/ai/parse-resume', {
      method: 'POST',
      body: JSON.stringify({ fileData }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to extract text from PDF resume');
    }
    return data;
  },

  async getPrepHistory(): Promise<{ messages: PrepHistoryEntry[] }> {
    const res = await apiFetch('/api/ai/prep-history');
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!res.ok) throw new Error('Failed to load Prep AI history');
      throw new Error('Server returned an unexpected response while loading Prep AI history.');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to load Prep AI history');
    }
    const rawMessages: unknown[] = Array.isArray(data?.messages) ? data.messages : [];
    const messages = rawMessages.filter(
      (item): item is PrepHistoryEntry =>
        Boolean(
          item &&
            typeof item === 'object' &&
            'role' in item &&
            ((item as PrepHistoryEntry).role === 'user' ||
              (item as PrepHistoryEntry).role === 'assistant') &&
            typeof (item as PrepHistoryEntry).id === 'string'
        )
    );
    return { messages };
  },

  async clearPrepHistory(): Promise<void> {
    const res = await apiFetch('/api/ai/prep-history', { method: 'DELETE' });
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Failed to clear Prep AI history');
    }
  },

  async askPrepAI(payload: {
    question: string;
    company?: string;
    targetRole?: string;
    roundType?: string;
    experienceLevel?: ExperienceLevel;
  }): Promise<{
    userEntry: PrepHistoryEntry;
    assistantEntry: PrepHistoryEntry;
    result: PrepAIResponse;
  }> {
    const res = await apiFetch('/api/ai/prep-ask', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (!contentType.includes('application/json')) {
      if (!res.ok) throw new Error('Failed to get response from Prep AI');
      throw new Error('Server returned an unexpected response. Please try asking again.');
    }
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      throw new Error(data?.error || 'Failed to get response from Prep AI');
    }
    if (!data || typeof data !== 'object') {
      throw new Error('Empty response received from Prep AI. Please try again.');
    }
    const validEntry = (entry: unknown): entry is PrepHistoryEntry =>
      Boolean(
        entry &&
          typeof entry === 'object' &&
          'role' in entry &&
          ((entry as PrepHistoryEntry).role === 'user' ||
            (entry as PrepHistoryEntry).role === 'assistant')
      );

    if (!validEntry(data.userEntry) || !validEntry(data.assistantEntry)) {
      if (data.result && typeof data.result === 'object') {
        const now = new Date().toISOString();
        return {
          userEntry: validEntry(data.userEntry)
            ? data.userEntry
            : {
                id: `prep_u_${Date.now()}`,
                userId: '',
                role: 'user',
                promptText: payload.question,
                company: payload.company || null,
                targetRole: payload.targetRole || null,
                createdAt: now,
              },
          assistantEntry: validEntry(data.assistantEntry)
            ? data.assistantEntry
            : {
                id: `prep_a_${Date.now() + 1}`,
                userId: '',
                role: 'assistant',
                promptText: payload.question,
                company: data.result.companyFocus || payload.company || null,
                targetRole: payload.targetRole || null,
                response: data.result as PrepAIResponse,
                createdAt: now,
              },
          result: data.result as PrepAIResponse,
        };
      }
      throw new Error('Incomplete Prep AI response received. Please try again.');
    }
    return data as {
      userEntry: PrepHistoryEntry;
      assistantEntry: PrepHistoryEntry;
      result: PrepAIResponse;
    };
  },

  // Sessions
  async listSessions(params?: {
    status?: string;
    search?: string;
    limit?: number;
    offset?: number;
  }): Promise<{ sessions: Session[]; total: number }> {
    const query = new URLSearchParams();
    if (params?.status) query.set('status', params.status);
    if (params?.search) query.set('search', params.search);
    if (params?.limit) query.set('limit', String(params.limit));
    if (params?.offset) query.set('offset', String(params.offset));

    const res = await apiFetch(`/api/sessions?${query.toString()}`);
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to fetch sessions');
    }
    return res.json();
  },

  async createSession(config: SessionConfig): Promise<Session> {
    const res = await apiFetch('/api/sessions', {
      method: 'POST',
      body: JSON.stringify(config),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to create interview session');
    }
    return data;
  },

  async getSession(id: string): Promise<Session> {
    const res = await apiFetch(`/api/sessions/${id}`);
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'Session not found');
    }
    return res.json();
  },

  async submitAnswer(
    sessionId: string,
    questionId: string,
    userAnswer: string,
    speakingMetrics?: SpeakingMetrics | null
  ): Promise<{
    success: boolean;
    evaluation: EvaluationResult;
    followUpCreated: QuestionData | null;
    session: Session;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/submit-answer`, {
      method: 'POST',
      body: JSON.stringify({ questionId, userAnswer, speakingMetrics }),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to evaluate answer');
    }
    return data;
  },

  async nextQuestion(sessionId: string): Promise<{
    question: QuestionData;
    session: Session;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/next-question`, {
      method: 'POST',
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to generate next question');
    }
    return data;
  },

  async completeSession(sessionId: string): Promise<{
    success: boolean;
    report: FinalReport;
    session: Session;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/complete`, {
      method: 'POST',
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error(data.error || 'Failed to complete interview session');
    }
    return data;
  },

  async deleteSession(sessionId: string): Promise<void> {
    const res = await apiFetch(`/api/sessions/${sessionId}`, {
      method: 'DELETE',
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || 'Failed to delete session');
    }
  },

  async getPerformanceSummary(): Promise<PerformanceSummary> {
    const res = await apiFetch('/api/performance-summary');
    if (!res.ok) throw new Error('Failed to fetch performance summary');
    return res.json();
  },

  async analyzeFace(
    sessionId: string,
    image: string
  ): Promise<{
    success: boolean;
    analysis: FacialAnalysisResult;
    presenceSummary?: PresenceSummary | null;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/analyze-face`, {
      method: 'POST',
      body: JSON.stringify({ image }),
    });
    return res.json();
  },

  async getPresenceSummary(sessionId: string): Promise<{
    success: boolean;
    presenceSummary: PresenceSummary | null;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/presence`);
    return res.json();
  },

  async savePresenceSummary(
    sessionId: string,
    presenceSummary: PresenceSummary
  ): Promise<{
    success: boolean;
    message: string;
  }> {
    const res = await apiFetch(`/api/sessions/${sessionId}/presence-summary`, {
      method: 'POST',
      body: JSON.stringify({ presenceSummary }),
    });
    return res.json();
  },
};
