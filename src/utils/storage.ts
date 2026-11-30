import { SessionConfig, ThemeMode, UserPreferences } from '../types';

const THEME_KEY = 'introx_theme';
const FORBIDDEN_PATTERNS = ['password', 'token', 'secret', 'apikey', 'api_key', 'session_id'];

function isSafeStorageKey(key: string): boolean {
  const lower = key.toLowerCase();
  return !FORBIDDEN_PATTERNS.some((pattern) => lower.includes(pattern));
}

function safeGet(key: string): string | null {
  if (!isSafeStorageKey(key)) return null;
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeSet(key: string, value: string): void {
  if (!isSafeStorageKey(key)) return;
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // ignore quota or privacy-mode storage blocks
  }
}

function safeRemove(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
}

export const storage = {
  // Theme (global UI appearance)
  getTheme(): ThemeMode {
    const val = safeGet(THEME_KEY);
    return val === 'light' ? 'light' : 'dark';
  },

  setTheme(theme: ThemeMode): void {
    safeSet(THEME_KEY, theme);
  },

  // User-scoped non-sensitive UI preferences
  getUserPreferences(userId: string): Partial<UserPreferences> | null {
    const raw = safeGet(`introx_prefs_${userId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  setUserPreferences(userId: string, prefs: UserPreferences): void {
    safeSet(`introx_prefs_${userId}`, JSON.stringify(prefs));
    this.setTheme(prefs.theme);
  },

  // User-scoped interview configuration draft
  getConfigDraft(userId: string): Partial<SessionConfig> | null {
    const raw = safeGet(`introx_config_draft_${userId}`);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  },

  setConfigDraft(userId: string, draft: Partial<SessionConfig>): void {
    safeSet(`introx_config_draft_${userId}`, JSON.stringify(draft));
  },

  clearConfigDraft(userId: string): void {
    safeRemove(`introx_config_draft_${userId}`);
  },

  // User-scoped temporary answer draft (never sensitive)
  getAnswerDraft(userId: string, questionId: string): string {
    return safeGet(`introx_answer_draft_${userId}_${questionId}`) || '';
  },

  setAnswerDraft(userId: string, questionId: string, text: string): void {
    if (!text.trim()) {
      safeRemove(`introx_answer_draft_${userId}_${questionId}`);
      return;
    }
    safeSet(`introx_answer_draft_${userId}_${questionId}`, text);
  },

  clearAnswerDraft(userId: string, questionId: string): void {
    safeRemove(`introx_answer_draft_${userId}_${questionId}`);
  },

  // Clear all user-scoped cached items on logout to prevent cross-user leakage
  clearUserLocalCache(userId?: string): void {
    try {
      const keysToRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i++) {
        const k = window.localStorage.key(i);
        if (!k) continue;
        if (userId && (k.includes(`_${userId}`) || k.startsWith(`introx_prefs_${userId}`))) {
          keysToRemove.push(k);
        }
        if (!userId && (k.startsWith('introx_config_draft_') || k.startsWith('introx_answer_draft_') || k.startsWith('introx_prefs_'))) {
          keysToRemove.push(k);
        }
      }
      keysToRemove.forEach((k) => window.localStorage.removeItem(k));
    } catch {
      // ignore
    }
  },
};
