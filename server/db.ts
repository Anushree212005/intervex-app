import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import {
  Session,
  SessionConfig,
  QuestionData,
  FinalReport,
  EvaluationResult,
  FacialAnalysisResult,
  PresenceSummary,
  SpeakingMetrics,
  SpeakingSummary,
  FillerWordOccurrence,
  User,
  UserPreferences,
  ExperienceLevel,
  PrepAIResponse,
  PrepHistoryEntry,
} from './types.js';

const dbPath = process.env.DATABASE_PATH || './data/introx.db';
const dbDir = path.dirname(dbPath);

if (!fs.existsSync(dbDir)) {
  fs.mkdirSync(dbDir, { recursive: true });
}

export const db = new Database(dbPath);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

export const DEFAULT_USER_PREFERENCES: UserPreferences = {
  theme: 'dark',
  autoSpeak: true,
  ttsMuted: false,
  defaultCameraMode: true,
};

function hasColumn(tableName: string, columnName: string): boolean {
  const columns = db.prepare(`PRAGMA table_info(${tableName})`).all() as { name: string }[];
  return columns.some((c) => c.name === columnName);
}

export function checkDbHealth(): boolean {
  try {
    const row = db.prepare('SELECT 1 AS ok').get() as { ok: number } | undefined;
    return row?.ok === 1;
  } catch {
    return false;
  }
}

export function initDb() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      full_name TEXT NOT NULL,
      role_title TEXT,
      experience_level TEXT,
      bio TEXT,
      preferences_json TEXT NOT NULL,
      email_verified INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS auth_sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL,
      user_agent TEXT,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS email_verifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      code_hash TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      verified_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      job_title TEXT NOT NULL,
      experience_level TEXT NOT NULL,
      interview_type TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      skills TEXT NOT NULL,
      num_questions INTEGER NOT NULL,
      duration_minutes INTEGER NOT NULL,
      job_description TEXT,
      use_resume INTEGER DEFAULT 0,
      resume_text TEXT,
      camera_mode INTEGER DEFAULT 1,
      status TEXT NOT NULL DEFAULT 'in_progress',
      total_score REAL,
      average_score REAL,
      final_report TEXT,
      speaking_summary TEXT,
      presence_summary TEXT,
      created_at TEXT NOT NULL,
      completed_at TEXT
    );

    CREATE TABLE IF NOT EXISTS questions (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      question_order INTEGER NOT NULL,
      question_text TEXT NOT NULL,
      question_type TEXT NOT NULL,
      difficulty TEXT NOT NULL,
      category TEXT,
      expected_criteria TEXT,
      context_hint TEXT,
      is_follow_up INTEGER DEFAULT 0,
      parent_question_id TEXT,
      user_answer TEXT,
      answered_at TEXT,
      evaluation_score REAL,
      evaluation_data TEXT,
      speaking_metrics TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS facial_analyses (
      id TEXT PRIMARY KEY,
      session_id TEXT NOT NULL,
      face_detected INTEGER NOT NULL,
      expression TEXT NOT NULL,
      expression_label TEXT NOT NULL,
      looking_at_camera INTEGER NOT NULL,
      eye_contact_score REAL NOT NULL,
      presence_status TEXT NOT NULL,
      observations TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (session_id) REFERENCES sessions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS prep_messages (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role TEXT NOT NULL,
      prompt_text TEXT NOT NULL,
      company TEXT,
      target_role TEXT,
      response_json TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);

  // Safe non-destructive column migrations for pre-existing introx.db files
  if (!hasColumn('users', 'email_verified')) {
    db.exec(`ALTER TABLE users ADD COLUMN email_verified INTEGER NOT NULL DEFAULT 1;`);
  }
  if (!hasColumn('sessions', 'user_id')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN user_id TEXT;`);
  }
  if (!hasColumn('sessions', 'camera_mode')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN camera_mode INTEGER DEFAULT 1;`);
  }
  if (!hasColumn('sessions', 'speaking_summary')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN speaking_summary TEXT;`);
  }
  if (!hasColumn('sessions', 'presence_summary')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN presence_summary TEXT;`);
  }
  if (!hasColumn('sessions', 'use_resume')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN use_resume INTEGER DEFAULT 0;`);
  }
  if (!hasColumn('sessions', 'resume_text')) {
    db.exec(`ALTER TABLE sessions ADD COLUMN resume_text TEXT;`);
  }
  if (!hasColumn('questions', 'speaking_metrics')) {
    db.exec(`ALTER TABLE questions ADD COLUMN speaking_metrics TEXT;`);
  }

  db.exec(`
    CREATE INDEX IF NOT EXISTS idx_users_email ON users(email);
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_token ON auth_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_auth_sessions_user ON auth_sessions(user_id);
    CREATE INDEX IF NOT EXISTS idx_password_resets_token ON password_resets(token_hash);
    CREATE INDEX IF NOT EXISTS idx_email_verifications_user ON email_verifications(user_id);
    CREATE INDEX IF NOT EXISTS idx_sessions_created ON sessions(created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_sessions_user_created ON sessions(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_questions_session ON questions(session_id, question_order);
    CREATE INDEX IF NOT EXISTS idx_facial_analyses_session ON facial_analyses(session_id, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_prep_messages_user ON prep_messages(user_id, created_at ASC);

    UPDATE settings SET value = 'gemini-4-hydrogen' WHERE key = 'ai_model' AND value IN ('gemini-flash-latest', 'gemini-3.8-flash', 'gemini-2.5-flash', 'gemini-2.5-flash-lite', 'gemini-1.5-flash', 'gemini-1.5-pro', 'gemini-2.0-flash', 'gemini-pro');
    UPDATE settings SET value = 'gemini' WHERE key = 'ai_provider' AND value = 'local';
    INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('ai_provider', 'gemini', datetime('now'));
    INSERT OR IGNORE INTO settings (key, value, updated_at) VALUES ('ai_model', 'gemini-4-hydrogen', datetime('now'));
  `);
}

function parseUserRow(row: any): User {
  let prefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES };
  if (row.preferences_json) {
    try {
      const parsed = JSON.parse(row.preferences_json);
      prefs = { ...DEFAULT_USER_PREFERENCES, ...parsed };
    } catch {
      // use defaults
    }
  }
  return {
    id: row.id,
    email: row.email,
    fullName: row.full_name,
    roleTitle: row.role_title || null,
    experienceLevel: (row.experience_level as ExperienceLevel) || null,
    bio: row.bio || null,
    preferences: prefs,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

// ==========================================
// User & Authentication Queries
// ==========================================

export function createUser(params: {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  roleTitle?: string | null;
  experienceLevel?: ExperienceLevel | null;
  emailVerified?: boolean;
}): User {
  const now = new Date().toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();
  const emailVerifiedInt = params.emailVerified === false ? 0 : 1;
  const stmt = db.prepare(`
    INSERT INTO users (
      id, email, password_hash, full_name, role_title, experience_level, bio, preferences_json, email_verified, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?, ?, ?)
  `);

  stmt.run(
    params.id,
    normalizedEmail,
    params.passwordHash,
    params.fullName.trim(),
    params.roleTitle?.trim() || null,
    params.experienceLevel || null,
    JSON.stringify(DEFAULT_USER_PREFERENCES),
    emailVerifiedInt,
    now,
    now
  );

  return getUserById(params.id)!;
}

export function getUserWithPasswordByEmail(
  email: string
): { user: User; passwordHash: string; emailVerified: boolean } | null {
  const normalizedEmail = email.trim().toLowerCase();
  const row = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = LOWER(?)`)
    .get(normalizedEmail) as any;

  if (!row) return null;
  return {
    user: parseUserRow(row),
    passwordHash: row.password_hash,
    emailVerified: row.email_verified !== 0,
  };
}

export function getUserWithPasswordById(userId: string): { user: User; passwordHash: string } | null {
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as any;
  if (!row) return null;
  return {
    user: parseUserRow(row),
    passwordHash: row.password_hash,
  };
}

export function getUserById(userId: string): User | null {
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId) as any;
  return row ? parseUserRow(row) : null;
}

export function updateUserProfile(
  userId: string,
  updates: {
    fullName?: string;
    roleTitle?: string | null;
    experienceLevel?: ExperienceLevel | null;
    bio?: string | null;
  }
): User | null {
  const existing = getUserById(userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const fullName = updates.fullName !== undefined ? updates.fullName.trim() : existing.fullName;
  const roleTitle = updates.roleTitle !== undefined ? (updates.roleTitle?.trim() || null) : existing.roleTitle;
  const experienceLevel =
    updates.experienceLevel !== undefined ? updates.experienceLevel : existing.experienceLevel;
  const bio = updates.bio !== undefined ? (updates.bio?.trim() || null) : existing.bio;

  db.prepare(`
    UPDATE users
    SET full_name = ?, role_title = ?, experience_level = ?, bio = ?, updated_at = ?
    WHERE id = ?
  `).run(fullName, roleTitle, experienceLevel, bio, now, userId);

  return getUserById(userId);
}

export function updateUserPassword(userId: string, passwordHash: string): void {
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?`).run(
    passwordHash,
    now,
    userId
  );
}

export function updateUserPreferences(
  userId: string,
  partialPrefs: Partial<UserPreferences>
): User | null {
  const existing = getUserById(userId);
  if (!existing) return null;

  const merged: UserPreferences = {
    ...existing.preferences,
    ...partialPrefs,
  };
  const now = new Date().toISOString();

  db.prepare(`UPDATE users SET preferences_json = ?, updated_at = ? WHERE id = ?`).run(
    JSON.stringify(merged),
    now,
    userId
  );

  return getUserById(userId);
}

export function deleteUser(userId: string): boolean {
  db.prepare(`DELETE FROM sessions WHERE user_id = ?`).run(userId);
  const res = db.prepare(`DELETE FROM users WHERE id = ?`).run(userId);
  return res.changes > 0;
}

// Auth Session Queries
export function createAuthSession(params: {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  userAgent?: string | null;
}): void {
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, created_at, user_agent)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    params.id,
    params.userId,
    params.tokenHash,
    params.expiresAt,
    now,
    params.userAgent ? params.userAgent.slice(0, 255) : null
  );
}

export function getAuthSessionUser(tokenHash: string): User | null {
  const row = db
    .prepare(`
      SELECT u.*, s.expires_at AS session_expires_at
      FROM auth_sessions s
      JOIN users u ON s.user_id = u.id
      WHERE s.token_hash = ?
    `)
    .get(tokenHash) as any;

  if (!row) return null;

  if (new Date(row.session_expires_at).getTime() <= Date.now()) {
    deleteAuthSessionByTokenHash(tokenHash);
    return null;
  }

  return parseUserRow(row);
}

export function deleteAuthSessionByTokenHash(tokenHash: string): void {
  db.prepare(`DELETE FROM auth_sessions WHERE token_hash = ?`).run(tokenHash);
}

export function deleteAllUserAuthSessions(userId: string, exceptTokenHash?: string): void {
  if (exceptTokenHash) {
    db.prepare(`DELETE FROM auth_sessions WHERE user_id = ? AND token_hash != ?`).run(
      userId,
      exceptTokenHash
    );
  } else {
    db.prepare(`DELETE FROM auth_sessions WHERE user_id = ?`).run(userId);
  }
}

export function cleanupExpiredAuthSessions(): void {
  const now = new Date().toISOString();
  db.prepare(`DELETE FROM auth_sessions WHERE expires_at <= ?`).run(now);
  db.prepare(`DELETE FROM password_resets WHERE expires_at <= ? OR used_at IS NOT NULL`).run(now);
  db.prepare(`DELETE FROM email_verifications WHERE expires_at <= ? OR verified_at IS NOT NULL`).run(now);
}

// Email Verification OTP Queries
export function setUserEmailVerified(userId: string): void {
  const now = new Date().toISOString();
  db.prepare(`UPDATE users SET email_verified = 1, updated_at = ? WHERE id = ?`).run(now, userId);
}

export function createEmailVerificationCode(params: {
  id: string;
  userId: string;
  codeHash: string;
  expiresAt: string;
}): void {
  const now = new Date().toISOString();
  db.prepare(`DELETE FROM email_verifications WHERE user_id = ? AND verified_at IS NULL`).run(
    params.userId
  );
  db.prepare(`
    INSERT INTO email_verifications (id, user_id, code_hash, expires_at, verified_at, created_at)
    VALUES (?, ?, ?, ?, NULL, ?)
  `).run(params.id, params.userId, params.codeHash, params.expiresAt, now);
}

export function verifyAndConsumeEmailCode(userId: string, codeHash: string): boolean {
  const row = db
    .prepare(
      `SELECT * FROM email_verifications WHERE user_id = ? AND code_hash = ? AND verified_at IS NULL`
    )
    .get(userId, codeHash) as any;

  if (!row) return false;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return false;
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE email_verifications SET verified_at = ? WHERE id = ?`).run(now, row.id);
  setUserEmailVerified(userId);
  return true;
}

// Password Reset Token Queries
export function createPasswordResetToken(params: {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
}): void {
  const now = new Date().toISOString();
  db.prepare(`DELETE FROM password_resets WHERE user_id = ? AND used_at IS NULL`).run(params.userId);
  db.prepare(`
    INSERT INTO password_resets (id, user_id, token_hash, expires_at, used_at, created_at)
    VALUES (?, ?, ?, ?, NULL, ?)
  `).run(params.id, params.userId, params.tokenHash, params.expiresAt, now);
}

export function verifyAndConsumePasswordResetToken(tokenHash: string): string | null {
  const row = db
    .prepare(`SELECT * FROM password_resets WHERE token_hash = ? AND used_at IS NULL`)
    .get(tokenHash) as any;

  if (!row) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }

  const now = new Date().toISOString();
  db.prepare(`UPDATE password_resets SET used_at = ? WHERE id = ?`).run(now, row.id);
  return row.user_id;
}

// ==========================================
// Interview Session Queries (User-Scoped)
// ==========================================

export function createSession(id: string, config: SessionConfig, userId?: string | null): Session {
  const createdAt = new Date().toISOString();
  const cameraMode = config.cameraMode !== undefined ? (config.cameraMode ? 1 : 0) : 1;
  const useResume = config.useResume && config.resumeText?.trim() ? 1 : 0;
  const resumeText = useResume ? config.resumeText!.trim().slice(0, 12000) : null;

  const stmt = db.prepare(`
    INSERT INTO sessions (
      id, user_id, job_title, experience_level, interview_type, difficulty,
      skills, num_questions, duration_minutes, job_description, use_resume, resume_text, camera_mode,
      status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?)
  `);

  stmt.run(
    id,
    userId || null,
    config.jobTitle.trim(),
    config.experienceLevel,
    config.interviewType,
    config.difficulty,
    JSON.stringify(config.skills),
    config.numQuestions,
    config.durationMinutes,
    config.jobDescription?.trim() || null,
    useResume,
    resumeText,
    cameraMode,
    createdAt
  );

  return {
    id,
    userId: userId || null,
    jobTitle: config.jobTitle.trim(),
    experienceLevel: config.experienceLevel,
    interviewType: config.interviewType,
    difficulty: config.difficulty,
    skills: config.skills,
    numQuestions: config.numQuestions,
    durationMinutes: config.durationMinutes,
    jobDescription: config.jobDescription?.trim(),
    useResume: Boolean(useResume),
    resumeText: resumeText || undefined,
    cameraMode: Boolean(cameraMode),
    status: 'in_progress',
    createdAt,
    questions: [],
  };
}

export function getSession(id: string, userId?: string): Session | null {
  const sessionRow = userId
    ? (db.prepare(`SELECT * FROM sessions WHERE id = ? AND user_id = ?`).get(id, userId) as any)
    : (db.prepare(`SELECT * FROM sessions WHERE id = ?`).get(id) as any);

  if (!sessionRow) return null;

  const questionRows = db
    .prepare(`SELECT * FROM questions WHERE session_id = ? ORDER BY question_order ASC`)
    .all(id) as any[];

  const questions: QuestionData[] = questionRows.map((q) => ({
    id: q.id,
    sessionId: q.session_id,
    questionOrder: q.question_order,
    questionText: q.question_text,
    questionType: q.question_type,
    difficulty: q.difficulty,
    category: q.category || 'General',
    expectedCriteria: q.expected_criteria ? JSON.parse(q.expected_criteria) : [],
    contextHint: q.context_hint || undefined,
    isFollowUp: Boolean(q.is_follow_up),
    parentQuestionId: q.parent_question_id || null,
    userAnswer: q.user_answer,
    answeredAt: q.answered_at,
    evaluationScore: q.evaluation_score !== null ? Number(q.evaluation_score) : null,
    evaluationData: q.evaluation_data ? JSON.parse(q.evaluation_data) : null,
    speakingMetrics: q.speaking_metrics ? JSON.parse(q.speaking_metrics) : null,
    createdAt: q.created_at,
  }));

  const latestAnalysisRow = db
    .prepare(`SELECT * FROM facial_analyses WHERE session_id = ? ORDER BY created_at DESC LIMIT 1`)
    .get(id) as any;

  const recentFacialAnalysis: FacialAnalysisResult | null = latestAnalysisRow
    ? {
        faceDetected: Boolean(latestAnalysisRow.face_detected),
        expression: latestAnalysisRow.expression,
        expressionLabel: latestAnalysisRow.expression_label,
        lookingAtCamera: Boolean(latestAnalysisRow.looking_at_camera),
        eyeContactScore: Number(latestAnalysisRow.eye_contact_score),
        presenceStatus: latestAnalysisRow.presence_status,
        observations: latestAnalysisRow.observations ? JSON.parse(latestAnalysisRow.observations) : [],
        analyzedAt: latestAnalysisRow.created_at,
      }
    : null;

  const finalReport: FinalReport | null = sessionRow.final_report
    ? JSON.parse(sessionRow.final_report)
    : null;
  const speakingSummary: SpeakingSummary | null = sessionRow.speaking_summary
    ? JSON.parse(sessionRow.speaking_summary)
    : finalReport?.speakingSummary || null;

  return {
    id: sessionRow.id,
    userId: sessionRow.user_id || null,
    jobTitle: sessionRow.job_title,
    experienceLevel: sessionRow.experience_level,
    interviewType: sessionRow.interview_type,
    difficulty: sessionRow.difficulty,
    skills: JSON.parse(sessionRow.skills),
    numQuestions: sessionRow.num_questions,
    durationMinutes: sessionRow.duration_minutes,
    jobDescription: sessionRow.job_description || undefined,
    useResume: Boolean(sessionRow.use_resume),
    resumeText: sessionRow.resume_text || undefined,
    cameraMode: sessionRow.camera_mode !== undefined ? Boolean(sessionRow.camera_mode) : true,
    status: sessionRow.status,
    totalScore: sessionRow.total_score !== null ? Number(sessionRow.total_score) : null,
    averageScore: sessionRow.average_score !== null ? Number(sessionRow.average_score) : null,
    finalReport,
    speakingSummary,
    recentFacialAnalysis,
    createdAt: sessionRow.created_at,
    completedAt: sessionRow.completed_at || null,
    questions,
  };
}

export function listSessions(params: {
  userId?: string;
  limit?: number;
  offset?: number;
  status?: string;
  search?: string;
}): { sessions: Session[]; total: number } {
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;

  const whereClauses: string[] = [];
  const queryArgs: any[] = [];

  if (params.userId) {
    whereClauses.push(`user_id = ?`);
    queryArgs.push(params.userId);
  }

  if (params.status && params.status !== 'all') {
    whereClauses.push(`status = ?`);
    queryArgs.push(params.status);
  }

  if (params.search && params.search.trim()) {
    whereClauses.push(`(job_title LIKE ? OR skills LIKE ?)`);
    const term = `%${params.search.trim()}%`;
    queryArgs.push(term, term);
  }

  const whereSQL = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';

  const totalRow = db
    .prepare(`SELECT COUNT(*) as count FROM sessions ${whereSQL}`)
    .get(...queryArgs) as { count: number };

  const rows = db
    .prepare(`SELECT * FROM sessions ${whereSQL} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...queryArgs, limit, offset) as any[];

  const sessions: Session[] = rows.map((r) => ({
    id: r.id,
    userId: r.user_id || null,
    jobTitle: r.job_title,
    experienceLevel: r.experience_level,
    interviewType: r.interview_type,
    difficulty: r.difficulty,
    skills: JSON.parse(r.skills),
    numQuestions: r.num_questions,
    durationMinutes: r.duration_minutes,
    jobDescription: r.job_description || undefined,
    useResume: Boolean(r.use_resume),
    cameraMode: r.camera_mode !== undefined ? Boolean(r.camera_mode) : true,
    status: r.status,
    totalScore: r.total_score !== null ? Number(r.total_score) : null,
    averageScore: r.average_score !== null ? Number(r.average_score) : null,
    finalReport: r.final_report ? JSON.parse(r.final_report) : null,
    speakingSummary: r.speaking_summary ? JSON.parse(r.speaking_summary) : null,
    createdAt: r.created_at,
    completedAt: r.completed_at || null,
  }));

  return { sessions, total: totalRow.count };
}

export function addQuestion(question: QuestionData) {
  const stmt = db.prepare(`
    INSERT INTO questions (
      id, session_id, question_order, question_text, question_type,
      difficulty, category, expected_criteria, context_hint,
      is_follow_up, parent_question_id, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    question.id,
    question.sessionId,
    question.questionOrder,
    question.questionText,
    question.questionType,
    question.difficulty,
    question.category,
    JSON.stringify(question.expectedCriteria),
    question.contextHint || null,
    question.isFollowUp ? 1 : 0,
    question.parentQuestionId || null,
    question.createdAt
  );
}

export function updateQuestionAnswer(
  questionId: string,
  userAnswer: string,
  answeredAt: string,
  evaluationScore?: number | null,
  evaluationData?: EvaluationResult | null,
  speakingMetrics?: SpeakingMetrics | null
) {
  const stmt = db.prepare(`
    UPDATE questions
    SET user_answer = ?,
        answered_at = ?,
        evaluation_score = ?,
        evaluation_data = ?,
        speaking_metrics = ?
    WHERE id = ?
  `);

  stmt.run(
    userAnswer,
    answeredAt,
    evaluationScore !== undefined ? evaluationScore : null,
    evaluationData ? JSON.stringify(evaluationData) : null,
    speakingMetrics ? JSON.stringify(speakingMetrics) : null,
    questionId
  );
}

export function aggregateSpeakingSummary(sessionId: string): SpeakingSummary | null {
  const rows = db
    .prepare(`SELECT speaking_metrics FROM questions WHERE session_id = ? AND speaking_metrics IS NOT NULL`)
    .all(sessionId) as { speaking_metrics: string }[];

  if (rows.length === 0) return null;

  const metricsList: SpeakingMetrics[] = [];
  for (const row of rows) {
    try {
      metricsList.push(JSON.parse(row.speaking_metrics));
    } catch {
      // ignore malformed
    }
  }

  if (metricsList.length === 0) return null;

  const voiceMetrics = metricsList.filter((m) => m.wordsPerMinute !== null && m.wordsPerMinute > 0);
  const averageWpm =
    voiceMetrics.length > 0
      ? Math.round(
          voiceMetrics.reduce((acc, m) => acc + (m.wordsPerMinute || 0), 0) / voiceMetrics.length
        )
      : null;

  const totalSpeakingSeconds = metricsList.reduce(
    (acc, m) => acc + (m.speakingDurationSeconds || 0),
    0
  );
  const totalFillerWords = metricsList.reduce((acc, m) => acc + (m.fillerWordCount || 0), 0);
  const totalRepeatedWords = metricsList.reduce((acc, m) => acc + (m.repeatedWordCount || 0), 0);
  const totalLongPauses = metricsList.reduce((acc, m) => acc + (m.pauseCount || 0), 0);

  const fillerMap: Record<string, number> = {};
  for (const m of metricsList) {
    for (const f of m.fillerWordsFound || []) {
      fillerMap[f.word] = (fillerMap[f.word] || 0) + f.count;
    }
  }

  const topFillerWords: FillerWordOccurrence[] = Object.entries(fillerMap)
    .map(([word, count]) => ({ word, count }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const scoredMetrics = metricsList.filter((m) => m.clarityScore > 0);
  const averageClarityScore =
    scoredMetrics.length > 0
      ? Math.round(scoredMetrics.reduce((acc, m) => acc + m.clarityScore, 0) / scoredMetrics.length)
      : null;

  const summaryNotes: string[] = [];
  if (averageWpm !== null) {
    if (averageWpm >= 115 && averageWpm <= 155) {
      summaryNotes.push(`Measured average pace (${averageWpm} WPM) fell in an easy-to-follow conversational range.`);
    } else if (averageWpm > 155) {
      summaryNotes.push(`Measured speaking pace averaged ${averageWpm} WPM; slowing down slightly on key points can improve emphasis.`);
    } else {
      summaryNotes.push(`Measured speaking pace averaged ${averageWpm} WPM; practicing smooth transitions can lift momentum.`);
    }
  } else {
    summaryNotes.push('Answers were primarily typed or too brief for spoken WPM calculation.');
  }

  if (totalFillerWords === 0) {
    summaryNotes.push('No common filler phrases detected across your recorded responses.');
  } else {
    summaryNotes.push(
      `Detected ${totalFillerWords} filler word occurrence(s)${
        topFillerWords.length > 0 ? ` (most frequent: "${topFillerWords[0].word}")` : ''
      }. Replacing fillers with brief silent pauses sounds more composed.`
    );
  }

  if (totalLongPauses > 0) {
    summaryNotes.push(`Observed ${totalLongPauses} extended pause(s) (>1.5s) during live speech recording.`);
  }

  return {
    averageWpm,
    totalSpeakingSeconds,
    totalFillerWords,
    topFillerWords,
    totalRepeatedWords,
    totalLongPauses,
    averageClarityScore,
    voiceQuestionsCount: voiceMetrics.length,
    summaryNotes,
  };
}

export function completeSession(
  sessionId: string,
  totalScore: number,
  averageScore: number,
  finalReport: FinalReport,
  speakingSummary?: SpeakingSummary | null
) {
  const completedAt = new Date().toISOString();
  const stmt = db.prepare(`
    UPDATE sessions
    SET status = 'completed',
        total_score = ?,
        average_score = ?,
        final_report = ?,
        speaking_summary = ?,
        completed_at = ?
    WHERE id = ?
  `);

  stmt.run(
    totalScore,
    averageScore,
    JSON.stringify(finalReport),
    speakingSummary ? JSON.stringify(speakingSummary) : null,
    completedAt,
    sessionId
  );
}

export function deleteSession(sessionId: string, userId?: string) {
  if (userId) {
    const stmt = db.prepare(`DELETE FROM sessions WHERE id = ? AND user_id = ?`);
    return stmt.run(sessionId, userId);
  }
  const stmt = db.prepare(`DELETE FROM sessions WHERE id = ?`);
  return stmt.run(sessionId);
}

export function getPerformanceSummary(userId?: string) {
  const completedSessions = userId
    ? (db
        .prepare(
          `SELECT id, job_title, interview_type, difficulty, average_score, created_at, completed_at, duration_minutes, num_questions
           FROM sessions WHERE status = 'completed' AND user_id = ? ORDER BY created_at ASC`
        )
        .all(userId) as any[])
    : (db
        .prepare(
          `SELECT id, job_title, interview_type, difficulty, average_score, created_at, completed_at, duration_minutes, num_questions
           FROM sessions WHERE status = 'completed' ORDER BY created_at ASC`
        )
        .all() as any[]);

  const totalQuestionsAnsweredRow = userId
    ? (db
        .prepare(
          `SELECT COUNT(*) as count
           FROM questions q
           JOIN sessions s ON q.session_id = s.id
           WHERE s.user_id = ? AND q.user_answer IS NOT NULL AND TRIM(q.user_answer) != ''`
        )
        .get(userId) as { count: number })
    : (db
        .prepare(
          `SELECT COUNT(*) as count FROM questions WHERE user_answer IS NOT NULL AND TRIM(user_answer) != ''`
        )
        .get() as { count: number });

  const totalInterviews = completedSessions.length;
  const avgOverallScore =
    totalInterviews > 0
      ? Math.round(
          completedSessions.reduce((acc, s) => acc + (s.average_score || 0), 0) / totalInterviews
        )
      : 0;

  const highestScore =
    totalInterviews > 0
      ? Math.round(Math.max(...completedSessions.map((s) => s.average_score || 0)))
      : 0;

  const totalMinutes = completedSessions.reduce(
    (acc, s) => acc + (s.duration_minutes || 0),
    0
  );

  const scoreTrend = completedSessions.slice(-10).map((s) => ({
    id: s.id,
    date: s.completed_at ? s.completed_at.split('T')[0] : s.created_at.split('T')[0],
    role: s.job_title,
    score: Math.round(s.average_score || 0),
    type: s.interview_type,
  }));

  const roleCounts: Record<string, number> = {};
  completedSessions.forEach((s) => {
    roleCounts[s.job_title] = (roleCounts[s.job_title] || 0) + 1;
  });

  return {
    totalInterviews,
    avgOverallScore,
    highestScore,
    totalQuestionsAnswered: totalQuestionsAnsweredRow.count,
    totalMinutesPracticed: totalMinutes,
    scoreTrend,
    roleDistribution: Object.entries(roleCounts).map(([role, count]) => ({
      role,
      count,
    })),
  };
}

export function getSetting(key: string): string | null {
  const row = db.prepare(`SELECT value FROM settings WHERE key = ?`).get(key) as {
    value: string;
  } | null;
  return row ? row.value : null;
}

export function setSetting(key: string, value: string) {
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO settings (key, value, updated_at) VALUES (?, ?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  ).run(key, value, now);
}

// ==========================================
// Facial Analysis & Presence
// ==========================================

export function getSessionFacialAnalyses(sessionId: string): FacialAnalysisResult[] {
  const rows = db
    .prepare(`SELECT * FROM facial_analyses WHERE session_id = ? ORDER BY created_at ASC`)
    .all(sessionId) as any[];

  return rows.map((row) => ({
    faceDetected: Boolean(row.face_detected),
    expression: row.expression,
    expressionLabel: row.expression_label,
    lookingAtCamera: Boolean(row.looking_at_camera),
    eyeContactScore: Number(row.eye_contact_score),
    presenceStatus: row.presence_status,
    observations: row.observations ? JSON.parse(row.observations) : [],
    analyzedAt: row.created_at,
  }));
}

export function addFacialAnalysis(sessionId: string, analysis: FacialAnalysisResult) {
  const id = 'fa_' + crypto.randomUUID();
  const stmt = db.prepare(`
    INSERT INTO facial_analyses (
      id, session_id, face_detected, expression, expression_label,
      looking_at_camera, eye_contact_score, presence_status, observations, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    id,
    sessionId,
    analysis.faceDetected ? 1 : 0,
    analysis.expression,
    analysis.expressionLabel,
    analysis.lookingAtCamera ? 1 : 0,
    analysis.eyeContactScore,
    analysis.presenceStatus,
    JSON.stringify(analysis.observations || []),
    analysis.analyzedAt || new Date().toISOString()
  );
}

export function savePresenceSummary(sessionId: string, summary: PresenceSummary) {
  db.prepare(`UPDATE sessions SET presence_summary = ? WHERE id = ?`).run(
    JSON.stringify(summary),
    sessionId
  );

  const id = 'fa_summary_' + crypto.randomUUID();
  const stmt = db.prepare(`
    INSERT INTO facial_analyses (
      id, session_id, face_detected, expression, expression_label,
      looking_at_camera, eye_contact_score, presence_status, observations, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  stmt.run(
    id,
    sessionId,
    summary.faceDetectedRatio > 50 ? 1 : 0,
    summary.dominantExpression,
    `Presence: ${summary.faceDetectedRatio}% | Centering: ${summary.centeringScore ?? 100}% | Eye Contact: ${summary.cameraEyeContactRatio}%`,
    summary.cameraEyeContactRatio > 50 ? 1 : 0,
    summary.cameraEyeContactRatio,
    summary.faceDetectedRatio >= 70 ? 'present' : 'distracted',
    JSON.stringify(summary.feedbackNotes || []),
    new Date().toISOString()
  );
}

export function getPresenceSummary(sessionId: string): PresenceSummary | null {
  const sessionRow = db
    .prepare(`SELECT presence_summary FROM sessions WHERE id = ?`)
    .get(sessionId) as { presence_summary?: string | null } | undefined;

  if (sessionRow?.presence_summary) {
    try {
      const parsed = JSON.parse(sessionRow.presence_summary) as PresenceSummary;
      if (parsed && typeof parsed.totalFramesAnalyzed === 'number') {
        return parsed;
      }
    } catch {
      // fall through to facial_analyses aggregation
    }
  }

  const analyses = getSessionFacialAnalyses(sessionId);
  if (analyses.length === 0) return null;

  const total = analyses.length;
  const faceDetectedCount = analyses.filter((a: FacialAnalysisResult) => a.faceDetected).length;
  const lookingAtCameraCount = analyses.filter((a: FacialAnalysisResult) => a.lookingAtCamera).length;

  const expressionCounts: Record<string, number> = {};
  analyses.forEach((a: FacialAnalysisResult) => {
    if (a.faceDetected && a.expression !== 'not_detected') {
      expressionCounts[a.expression] = (expressionCounts[a.expression] || 0) + 1;
    }
  });

  let dominantExpression = 'neutral';
  let maxCount = 0;
  for (const [exp, count] of Object.entries(expressionCounts)) {
    if (count > maxCount) {
      maxCount = count;
      dominantExpression = exp;
    }
  }

  const faceDetectedRatio = Math.round((faceDetectedCount / total) * 100);
  const cameraEyeContactRatio = Math.round((lookingAtCameraCount / total) * 100);
  const avgEyeContactScore = Math.round(
    analyses.reduce((sum: number, a: FacialAnalysisResult) => sum + (a.eyeContactScore || 0), 0) / total
  );

  const feedbackNotes: string[] = [];
  if (faceDetectedRatio >= 90) {
    feedbackNotes.push('Consistent in-frame camera presence maintained throughout the interview.');
  } else if (faceDetectedRatio < 75) {
    feedbackNotes.push('Face was momentarily out of frame during certain checkpoints. Keep centered.');
  }

  if (cameraEyeContactRatio >= 80) {
    feedbackNotes.push('Strong approximate visual alignment towards the camera lens.');
  } else if (cameraEyeContactRatio < 60) {
    feedbackNotes.push('Approximate gaze drifted away from camera center during several checkpoints.');
  }

  if (dominantExpression === 'happy') {
    feedbackNotes.push('Approachable, positive demeanor with visible smiles.');
  } else if (dominantExpression === 'focused') {
    feedbackNotes.push('Attentive, composed focus displayed during questions.');
  } else {
    feedbackNotes.push('Composed, professional baseline presentation maintained.');
  }

  return {
    totalFramesAnalyzed: total,
    faceDetectedRatio,
    cameraEyeContactRatio,
    dominantExpression,
    expressionCounts,
    engagementScore: Math.round(faceDetectedRatio * 0.4 + cameraEyeContactRatio * 0.4 + avgEyeContactScore * 0.2),
    feedbackNotes,
  };
}

// ==========================================
// AI Interview Prep Q&A History (User-Scoped)
// ==========================================

export function addPrepMessage(params: {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  promptText: string;
  company?: string | null;
  targetRole?: string | null;
  response?: PrepAIResponse | null;
  createdAt?: string;
}): PrepHistoryEntry {
  const createdAt = params.createdAt || new Date().toISOString();
  db.prepare(`
    INSERT INTO prep_messages (
      id, user_id, role, prompt_text, company, target_role, response_json, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    params.id,
    params.userId,
    params.role,
    params.promptText,
    params.company?.trim() || null,
    params.targetRole?.trim() || null,
    params.response ? JSON.stringify(params.response) : null,
    createdAt
  );

  return {
    id: params.id,
    userId: params.userId,
    role: params.role,
    promptText: params.promptText,
    company: params.company?.trim() || null,
    targetRole: params.targetRole?.trim() || null,
    response: params.response || null,
    createdAt,
  };
}

export function listPrepMessages(userId: string, limit = 40): PrepHistoryEntry[] {
  const rows = db
    .prepare(
      `SELECT * FROM (
         SELECT *, rowid AS _rid FROM prep_messages WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?
       ) ORDER BY created_at ASC, _rid ASC`
    )
    .all(userId, limit) as any[];

  return rows.map((row) => {
    let parsedResponse: PrepAIResponse | null = null;
    if (row.response_json) {
      try {
        parsedResponse = JSON.parse(row.response_json) as PrepAIResponse;
      } catch {
        parsedResponse = null;
      }
    }
    return {
      id: row.id,
      userId: row.user_id,
      role: row.role === 'assistant' ? 'assistant' : 'user',
      promptText: row.prompt_text,
      company: row.company || null,
      targetRole: row.target_role || null,
      response: parsedResponse,
      createdAt: row.created_at,
    };
  });
}

export function clearPrepMessages(userId: string): void {
  db.prepare(`DELETE FROM prep_messages WHERE user_id = ?`).run(userId);
}
