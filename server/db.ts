import crypto from 'crypto';
import { and, asc, count, desc, eq, ilike, isNotNull, isNull, lte, ne, or } from 'drizzle-orm';
import { db } from '../src/db/index.ts';
import {
  authSessions,
  emailVerifications,
  facialAnalyses,
  passwordResets,
  prepMessages,
  questions,
  sessions,
  settings,
  users,
} from '../src/db/schema.ts';
import {
  DEFAULT_USER_PREFERENCES,
  getOrCreateFirebaseUser,
  mapUserRow,
} from '../src/db/users.ts';
import type {
  Difficulty,
  EvaluationResult,
  ExperienceLevel,
  FacialAnalysisResult,
  FillerWordOccurrence,
  FinalReport,
  InterviewType,
  PrepAIResponse,
  PrepHistoryEntry,
  PresenceSummary,
  QuestionData,
  Session,
  SessionConfig,
  SessionStatus,
  SpeakingMetrics,
  SpeakingSummary,
  User,
  UserPreferences,
} from './types.ts';

export { db, DEFAULT_USER_PREFERENCES, getOrCreateFirebaseUser };

function wrapDbError(context: string, error: unknown): never {
  console.error(`[Intervex DB] ${context}:`, error);
  throw new Error('Database query failed. Please try again later.', { cause: error });
}

function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export async function checkDbHealth(): Promise<boolean> {
  try {
    await db.select({ key: settings.key }).from(settings).limit(1);
    return true;
  } catch (error) {
    console.error('[Intervex DB] Health check failed:', error);
    return false;
  }
}

// Schema is managed declaratively via Drizzle Kit (src/db/schema.ts + UpdateSchema).
export async function initDb(): Promise<void> {
  return;
}

// ==========================================
// User & Authentication Queries
// ==========================================

export async function createUser(params: {
  id: string;
  uid?: string | null;
  email: string;
  passwordHash: string;
  authProvider?: 'google' | 'password';
  fullName: string;
  roleTitle?: string | null;
  experienceLevel?: ExperienceLevel | null;
  emailVerified?: boolean;
}): Promise<User> {
  const now = new Date().toISOString();
  const normalizedEmail = params.email.trim().toLowerCase();

  try {
    const inserted = await db
      .insert(users)
      .values({
        id: params.id,
        uid: params.uid ?? null,
        email: normalizedEmail,
        passwordHash: params.passwordHash,
        authProvider: params.authProvider ?? 'password',
        fullName: params.fullName.trim(),
        roleTitle: params.roleTitle?.trim() || null,
        experienceLevel: params.experienceLevel || null,
        bio: null,
        preferencesJson: JSON.stringify(DEFAULT_USER_PREFERENCES),
        emailVerified: params.emailVerified !== false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    return mapUserRow(inserted[0]);
  } catch (error) {
    wrapDbError('createUser', error);
  }
}

export async function getUserWithPasswordByEmail(
  email: string
): Promise<{ user: User; passwordHash: string; emailVerified: boolean } | null> {
  const normalizedEmail = email.trim().toLowerCase();
  try {
    const rows = await db
      .select()
      .from(users)
      .where(eq(users.email, normalizedEmail))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      user: mapUserRow(row),
      passwordHash: row.passwordHash,
      emailVerified: Boolean(row.emailVerified),
    };
  } catch (error) {
    wrapDbError('getUserWithPasswordByEmail', error);
  }
}

export async function getUserWithPasswordById(
  userId: string
): Promise<{ user: User; passwordHash: string } | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (rows.length === 0) return null;
    const row = rows[0];
    return {
      user: mapUserRow(row),
      passwordHash: row.passwordHash,
    };
  } catch (error) {
    wrapDbError('getUserWithPasswordById', error);
  }
}

export async function getUserById(userId: string): Promise<User | null> {
  try {
    const rows = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    return rows.length > 0 ? mapUserRow(rows[0]) : null;
  } catch (error) {
    wrapDbError('getUserById', error);
  }
}

export async function updateUserProfile(
  userId: string,
  updates: {
    fullName?: string;
    roleTitle?: string | null;
    experienceLevel?: ExperienceLevel | null;
    bio?: string | null;
  }
): Promise<User | null> {
  const existing = await getUserById(userId);
  if (!existing) return null;

  const now = new Date().toISOString();
  const fullName = updates.fullName !== undefined ? updates.fullName.trim() : existing.fullName;
  const roleTitle =
    updates.roleTitle !== undefined ? updates.roleTitle?.trim() || null : existing.roleTitle ?? null;
  const experienceLevel =
    updates.experienceLevel !== undefined
      ? updates.experienceLevel
      : existing.experienceLevel ?? null;
  const bio = updates.bio !== undefined ? updates.bio?.trim() || null : existing.bio ?? null;

  try {
    const updated = await db
      .update(users)
      .set({
        fullName,
        roleTitle,
        experienceLevel,
        bio,
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .returning();

    return updated.length > 0 ? mapUserRow(updated[0]) : null;
  } catch (error) {
    wrapDbError('updateUserProfile', error);
  }
}

export async function updateUserPassword(userId: string, passwordHash: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db
      .update(users)
      .set({ passwordHash, updatedAt: now })
      .where(eq(users.id, userId));
  } catch (error) {
    wrapDbError('updateUserPassword', error);
  }
}

export async function updateUserPreferences(
  userId: string,
  partialPrefs: Partial<UserPreferences>
): Promise<User | null> {
  const existing = await getUserById(userId);
  if (!existing) return null;

  const merged: UserPreferences = {
    ...existing.preferences,
    ...partialPrefs,
  };
  const now = new Date().toISOString();

  try {
    const updated = await db
      .update(users)
      .set({
        preferencesJson: JSON.stringify(merged),
        updatedAt: now,
      })
      .where(eq(users.id, userId))
      .returning();

    return updated.length > 0 ? mapUserRow(updated[0]) : null;
  } catch (error) {
    wrapDbError('updateUserPreferences', error);
  }
}

export async function deleteUser(userId: string): Promise<boolean> {
  try {
    await db.delete(sessions).where(eq(sessions.userId, userId));
    const deleted = await db
      .delete(users)
      .where(eq(users.id, userId))
      .returning({ id: users.id });
    return deleted.length > 0;
  } catch (error) {
    wrapDbError('deleteUser', error);
  }
}

// ==========================================
// Auth Session Queries
// ==========================================

export async function createAuthSession(params: {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
  userAgent?: string | null;
}): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db.insert(authSessions).values({
      id: params.id,
      userId: params.userId,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt,
      createdAt: now,
      userAgent: params.userAgent ? params.userAgent.slice(0, 255) : null,
    });
  } catch (error) {
    wrapDbError('createAuthSession', error);
  }
}

export async function getAuthSessionUser(tokenHash: string): Promise<User | null> {
  try {
    const rows = await db
      .select({
        user: users,
        expiresAt: authSessions.expiresAt,
      })
      .from(authSessions)
      .innerJoin(users, eq(authSessions.userId, users.id))
      .where(eq(authSessions.tokenHash, tokenHash))
      .limit(1);

    if (rows.length === 0) return null;

    const { user, expiresAt } = rows[0];
    if (new Date(expiresAt).getTime() <= Date.now()) {
      await deleteAuthSessionByTokenHash(tokenHash);
      return null;
    }

    return mapUserRow(user);
  } catch (error) {
    wrapDbError('getAuthSessionUser', error);
  }
}

export async function deleteAuthSessionByTokenHash(tokenHash: string): Promise<void> {
  try {
    await db.delete(authSessions).where(eq(authSessions.tokenHash, tokenHash));
  } catch (error) {
    wrapDbError('deleteAuthSessionByTokenHash', error);
  }
}

export async function deleteAllUserAuthSessions(
  userId: string,
  exceptTokenHash?: string
): Promise<void> {
  try {
    if (exceptTokenHash) {
      await db
        .delete(authSessions)
        .where(and(eq(authSessions.userId, userId), ne(authSessions.tokenHash, exceptTokenHash)));
    } else {
      await db.delete(authSessions).where(eq(authSessions.userId, userId));
    }
  } catch (error) {
    wrapDbError('deleteAllUserAuthSessions', error);
  }
}

export async function cleanupExpiredAuthSessions(): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db.delete(authSessions).where(lte(authSessions.expiresAt, now));
    await db
      .delete(passwordResets)
      .where(or(lte(passwordResets.expiresAt, now), isNotNull(passwordResets.usedAt)));
    await db
      .delete(emailVerifications)
      .where(
        or(lte(emailVerifications.expiresAt, now), isNotNull(emailVerifications.verifiedAt))
      );
  } catch (error) {
    wrapDbError('cleanupExpiredAuthSessions', error);
  }
}

// ==========================================
// Email Verification OTP Queries
// ==========================================

export async function setUserEmailVerified(userId: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db
      .update(users)
      .set({ emailVerified: true, updatedAt: now })
      .where(eq(users.id, userId));
  } catch (error) {
    wrapDbError('setUserEmailVerified', error);
  }
}

export async function createEmailVerificationCode(params: {
  id: string;
  userId: string;
  codeHash: string;
  expiresAt: string;
}): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db
      .delete(emailVerifications)
      .where(and(eq(emailVerifications.userId, params.userId), isNull(emailVerifications.verifiedAt)));

    await db.insert(emailVerifications).values({
      id: params.id,
      userId: params.userId,
      codeHash: params.codeHash,
      expiresAt: params.expiresAt,
      verifiedAt: null,
      createdAt: now,
    });
  } catch (error) {
    wrapDbError('createEmailVerificationCode', error);
  }
}

export async function verifyAndConsumeEmailCode(userId: string, codeHash: string): Promise<boolean> {
  try {
    const rows = await db
      .select()
      .from(emailVerifications)
      .where(
        and(
          eq(emailVerifications.userId, userId),
          eq(emailVerifications.codeHash, codeHash),
          isNull(emailVerifications.verifiedAt)
        )
      )
      .limit(1);

    if (rows.length === 0) return false;
    const row = rows[0];
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      return false;
    }

    const now = new Date().toISOString();
    await db
      .update(emailVerifications)
      .set({ verifiedAt: now })
      .where(eq(emailVerifications.id, row.id));
    await setUserEmailVerified(userId);
    return true;
  } catch (error) {
    wrapDbError('verifyAndConsumeEmailCode', error);
  }
}

// ==========================================
// Password Reset Token Queries
// ==========================================

export async function createPasswordResetToken(params: {
  id: string;
  userId: string;
  tokenHash: string;
  expiresAt: string;
}): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db
      .delete(passwordResets)
      .where(and(eq(passwordResets.userId, params.userId), isNull(passwordResets.usedAt)));

    await db.insert(passwordResets).values({
      id: params.id,
      userId: params.userId,
      tokenHash: params.tokenHash,
      expiresAt: params.expiresAt,
      usedAt: null,
      createdAt: now,
    });
  } catch (error) {
    wrapDbError('createPasswordResetToken', error);
  }
}

export async function verifyAndConsumePasswordResetToken(tokenHash: string): Promise<string | null> {
  try {
    const rows = await db
      .select()
      .from(passwordResets)
      .where(and(eq(passwordResets.tokenHash, tokenHash), isNull(passwordResets.usedAt)))
      .limit(1);

    if (rows.length === 0) return null;
    const row = rows[0];
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      return null;
    }

    const now = new Date().toISOString();
    await db
      .update(passwordResets)
      .set({ usedAt: now })
      .where(eq(passwordResets.id, row.id));
    return row.userId;
  } catch (error) {
    wrapDbError('verifyAndConsumePasswordResetToken', error);
  }
}

// ==========================================
// Interview Session Queries (User-Scoped)
// ==========================================

export async function createSession(
  id: string,
  config: SessionConfig,
  userId?: string | null
): Promise<Session> {
  const createdAt = new Date().toISOString();
  const cameraMode = config.cameraMode !== undefined ? Boolean(config.cameraMode) : true;
  const useResume = Boolean(config.useResume && config.resumeText?.trim());
  const resumeText = useResume ? config.resumeText!.trim().slice(0, 12000) : null;

  try {
    await db.insert(sessions).values({
      id,
      userId: userId || null,
      jobTitle: config.jobTitle.trim(),
      experienceLevel: config.experienceLevel,
      interviewType: config.interviewType,
      difficulty: config.difficulty,
      skills: JSON.stringify(config.skills),
      numQuestions: config.numQuestions,
      durationMinutes: config.durationMinutes,
      jobDescription: config.jobDescription?.trim() || null,
      useResume,
      resumeText,
      cameraMode,
      status: 'in_progress',
      createdAt,
    });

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
      useResume,
      resumeText: resumeText || undefined,
      cameraMode,
      status: 'in_progress',
      createdAt,
      questions: [],
    };
  } catch (error) {
    wrapDbError('createSession', error);
  }
}

export async function getSession(id: string, userId?: string): Promise<Session | null> {
  try {
    const sessionRows = userId
      ? await db
          .select()
          .from(sessions)
          .where(and(eq(sessions.id, id), eq(sessions.userId, userId)))
          .limit(1)
      : await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);

    if (sessionRows.length === 0) return null;
    const sessionRow = sessionRows[0];

    const [questionRows, latestAnalysisRows] = await Promise.all([
      db
        .select()
        .from(questions)
        .where(eq(questions.sessionId, id))
        .orderBy(asc(questions.questionOrder)),
      db
        .select()
        .from(facialAnalyses)
        .where(eq(facialAnalyses.sessionId, id))
        .orderBy(desc(facialAnalyses.createdAt))
        .limit(1),
    ]);

    const mappedQuestions: QuestionData[] = questionRows.map((q) => ({
      id: q.id,
      sessionId: q.sessionId,
      questionOrder: q.questionOrder,
      questionText: q.questionText,
      questionType: q.questionType,
      difficulty: q.difficulty as Difficulty,
      category: q.category || 'General',
      expectedCriteria: safeJsonParse<string[]>(q.expectedCriteria, []),
      contextHint: q.contextHint || undefined,
      isFollowUp: Boolean(q.isFollowUp),
      parentQuestionId: q.parentQuestionId || null,
      userAnswer: q.userAnswer,
      answeredAt: q.answeredAt,
      evaluationScore: q.evaluationScore !== null ? Number(q.evaluationScore) : null,
      evaluationData: safeJsonParse<EvaluationResult | null>(q.evaluationData, null),
      speakingMetrics: safeJsonParse<SpeakingMetrics | null>(q.speakingMetrics, null),
      createdAt: q.createdAt,
    }));

    const latestAnalysisRow = latestAnalysisRows[0];
    const recentFacialAnalysis: FacialAnalysisResult | null = latestAnalysisRow
      ? {
          faceDetected: Boolean(latestAnalysisRow.faceDetected),
          expression: latestAnalysisRow.expression as FacialAnalysisResult['expression'],
          expressionLabel: latestAnalysisRow.expressionLabel,
          lookingAtCamera: Boolean(latestAnalysisRow.lookingAtCamera),
          eyeContactScore: Number(latestAnalysisRow.eyeContactScore),
          presenceStatus: latestAnalysisRow.presenceStatus as FacialAnalysisResult['presenceStatus'],
          observations: safeJsonParse<string[]>(latestAnalysisRow.observations, []),
          analyzedAt: latestAnalysisRow.createdAt,
        }
      : null;

    const finalReport = safeJsonParse<FinalReport | null>(sessionRow.finalReport, null);
    const speakingSummary =
      safeJsonParse<SpeakingSummary | null>(sessionRow.speakingSummary, null) ||
      finalReport?.speakingSummary ||
      null;

    return {
      id: sessionRow.id,
      userId: sessionRow.userId || null,
      jobTitle: sessionRow.jobTitle,
      experienceLevel: sessionRow.experienceLevel as ExperienceLevel,
      interviewType: sessionRow.interviewType as InterviewType,
      difficulty: sessionRow.difficulty as Difficulty,
      skills: safeJsonParse<string[]>(sessionRow.skills, []),
      numQuestions: sessionRow.numQuestions,
      durationMinutes: sessionRow.durationMinutes,
      jobDescription: sessionRow.jobDescription || undefined,
      useResume: Boolean(sessionRow.useResume),
      resumeText: sessionRow.resumeText || undefined,
      cameraMode: sessionRow.cameraMode !== undefined ? Boolean(sessionRow.cameraMode) : true,
      status: sessionRow.status as SessionStatus,
      totalScore: sessionRow.totalScore !== null ? Number(sessionRow.totalScore) : null,
      averageScore: sessionRow.averageScore !== null ? Number(sessionRow.averageScore) : null,
      finalReport,
      speakingSummary,
      recentFacialAnalysis,
      createdAt: sessionRow.createdAt,
      completedAt: sessionRow.completedAt || null,
      questions: mappedQuestions,
    };
  } catch (error) {
    wrapDbError('getSession', error);
  }
}

export async function listSessions(params: {
  userId?: string;
  limit?: number;
  offset?: number;
  status?: string;
  search?: string;
}): Promise<{ sessions: Session[]; total: number }> {
  const limit = params.limit ?? 20;
  const offset = params.offset ?? 0;

  const conditions = [];
  if (params.userId) {
    conditions.push(eq(sessions.userId, params.userId));
  }
  if (params.status && params.status !== 'all') {
    conditions.push(eq(sessions.status, params.status));
  }
  if (params.search && params.search.trim()) {
    const term = `%${params.search.trim()}%`;
    conditions.push(or(ilike(sessions.jobTitle, term), ilike(sessions.skills, term)));
  }

  const whereExpr = conditions.length > 0 ? and(...conditions) : undefined;

  try {
    const [totalRows, rows] = await Promise.all([
      db.select({ value: count() }).from(sessions).where(whereExpr),
      db
        .select()
        .from(sessions)
        .where(whereExpr)
        .orderBy(desc(sessions.createdAt))
        .limit(limit)
        .offset(offset),
    ]);

    const mappedSessions: Session[] = rows.map((r) => ({
      id: r.id,
      userId: r.userId || null,
      jobTitle: r.jobTitle,
      experienceLevel: r.experienceLevel as ExperienceLevel,
      interviewType: r.interviewType as InterviewType,
      difficulty: r.difficulty as Difficulty,
      skills: safeJsonParse<string[]>(r.skills, []),
      numQuestions: r.numQuestions,
      durationMinutes: r.durationMinutes,
      jobDescription: r.jobDescription || undefined,
      useResume: Boolean(r.useResume),
      cameraMode: r.cameraMode !== undefined ? Boolean(r.cameraMode) : true,
      status: r.status as SessionStatus,
      totalScore: r.totalScore !== null ? Number(r.totalScore) : null,
      averageScore: r.averageScore !== null ? Number(r.averageScore) : null,
      finalReport: safeJsonParse<FinalReport | null>(r.finalReport, null),
      speakingSummary: safeJsonParse<SpeakingSummary | null>(r.speakingSummary, null),
      createdAt: r.createdAt,
      completedAt: r.completedAt || null,
    }));

    return {
      sessions: mappedSessions,
      total: Number(totalRows[0]?.value ?? 0),
    };
  } catch (error) {
    wrapDbError('listSessions', error);
  }
}

export async function addQuestion(question: QuestionData): Promise<void> {
  try {
    await db.insert(questions).values({
      id: question.id,
      sessionId: question.sessionId,
      questionOrder: question.questionOrder,
      questionText: question.questionText,
      questionType: question.questionType,
      difficulty: question.difficulty,
      category: question.category,
      expectedCriteria: JSON.stringify(question.expectedCriteria),
      contextHint: question.contextHint || null,
      isFollowUp: Boolean(question.isFollowUp),
      parentQuestionId: question.parentQuestionId || null,
      createdAt: question.createdAt,
    });
  } catch (error) {
    wrapDbError('addQuestion', error);
  }
}

export async function updateQuestionAnswer(
  questionId: string,
  userAnswer: string,
  answeredAt: string,
  evaluationScore?: number | null,
  evaluationData?: EvaluationResult | null,
  speakingMetrics?: SpeakingMetrics | null
): Promise<void> {
  try {
    await db
      .update(questions)
      .set({
        userAnswer,
        answeredAt,
        evaluationScore: evaluationScore !== undefined ? evaluationScore : null,
        evaluationData: evaluationData ? JSON.stringify(evaluationData) : null,
        speakingMetrics: speakingMetrics ? JSON.stringify(speakingMetrics) : null,
      })
      .where(eq(questions.id, questionId));
  } catch (error) {
    wrapDbError('updateQuestionAnswer', error);
  }
}

export async function aggregateSpeakingSummary(
  sessionId: string
): Promise<SpeakingSummary | null> {
  try {
    const rows = await db
      .select({ speakingMetrics: questions.speakingMetrics })
      .from(questions)
      .where(and(eq(questions.sessionId, sessionId), isNotNull(questions.speakingMetrics)));

    if (rows.length === 0) return null;

    const metricsList: SpeakingMetrics[] = [];
    for (const row of rows) {
      if (row.speakingMetrics) {
        try {
          metricsList.push(JSON.parse(row.speakingMetrics));
        } catch {
          // ignore malformed
        }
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
        ? Math.round(
            scoredMetrics.reduce((acc, m) => acc + m.clarityScore, 0) / scoredMetrics.length
          )
        : null;

    const summaryNotes: string[] = [];
    if (averageWpm !== null) {
      if (averageWpm >= 115 && averageWpm <= 155) {
        summaryNotes.push(
          `Measured average pace (${averageWpm} WPM) fell in an easy-to-follow conversational range.`
        );
      } else if (averageWpm > 155) {
        summaryNotes.push(
          `Measured speaking pace averaged ${averageWpm} WPM; slowing down slightly on key points can improve emphasis.`
        );
      } else {
        summaryNotes.push(
          `Measured speaking pace averaged ${averageWpm} WPM; practicing smooth transitions can lift momentum.`
        );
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
      summaryNotes.push(
        `Observed ${totalLongPauses} extended pause(s) (>1.5s) during live speech recording.`
      );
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
  } catch (error) {
    wrapDbError('aggregateSpeakingSummary', error);
  }
}

export async function completeSession(
  sessionId: string,
  totalScore: number,
  averageScore: number,
  finalReport: FinalReport,
  speakingSummary?: SpeakingSummary | null
): Promise<void> {
  const completedAt = new Date().toISOString();
  try {
    await db
      .update(sessions)
      .set({
        status: 'completed',
        totalScore,
        averageScore,
        finalReport: JSON.stringify(finalReport),
        speakingSummary: speakingSummary ? JSON.stringify(speakingSummary) : null,
        completedAt,
      })
      .where(eq(sessions.id, sessionId));
  } catch (error) {
    wrapDbError('completeSession', error);
  }
}

export async function deleteSession(
  sessionId: string,
  userId?: string
): Promise<{ changes: number }> {
  try {
    const deleted = userId
      ? await db
          .delete(sessions)
          .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId)))
          .returning({ id: sessions.id })
      : await db
          .delete(sessions)
          .where(eq(sessions.id, sessionId))
          .returning({ id: sessions.id });

    return { changes: deleted.length };
  } catch (error) {
    wrapDbError('deleteSession', error);
  }
}

export async function getPerformanceSummary(userId?: string) {
  try {
    const completedSessions = userId
      ? await db
          .select({
            id: sessions.id,
            jobTitle: sessions.jobTitle,
            interviewType: sessions.interviewType,
            difficulty: sessions.difficulty,
            averageScore: sessions.averageScore,
            createdAt: sessions.createdAt,
            completedAt: sessions.completedAt,
            durationMinutes: sessions.durationMinutes,
            numQuestions: sessions.numQuestions,
          })
          .from(sessions)
          .where(and(eq(sessions.status, 'completed'), eq(sessions.userId, userId)))
          .orderBy(asc(sessions.createdAt))
      : await db
          .select({
            id: sessions.id,
            jobTitle: sessions.jobTitle,
            interviewType: sessions.interviewType,
            difficulty: sessions.difficulty,
            averageScore: sessions.averageScore,
            createdAt: sessions.createdAt,
            completedAt: sessions.completedAt,
            durationMinutes: sessions.durationMinutes,
            numQuestions: sessions.numQuestions,
          })
          .from(sessions)
          .where(eq(sessions.status, 'completed'))
          .orderBy(asc(sessions.createdAt));

    const answeredRows = userId
      ? await db
          .select({ userAnswer: questions.userAnswer })
          .from(questions)
          .innerJoin(sessions, eq(questions.sessionId, sessions.id))
          .where(and(eq(sessions.userId, userId), isNotNull(questions.userAnswer)))
      : await db
          .select({ userAnswer: questions.userAnswer })
          .from(questions)
          .where(isNotNull(questions.userAnswer));

    const totalQuestionsAnswered = answeredRows.filter(
      (r) => typeof r.userAnswer === 'string' && r.userAnswer.trim().length > 0
    ).length;

    const totalInterviews = completedSessions.length;
    const avgOverallScore =
      totalInterviews > 0
        ? Math.round(
            completedSessions.reduce((acc, s) => acc + (s.averageScore || 0), 0) / totalInterviews
          )
        : 0;

    const highestScore =
      totalInterviews > 0
        ? Math.round(Math.max(...completedSessions.map((s) => s.averageScore || 0)))
        : 0;

    const totalMinutes = completedSessions.reduce(
      (acc, s) => acc + (s.durationMinutes || 0),
      0
    );

    const scoreTrend = completedSessions.slice(-10).map((s) => ({
      id: s.id,
      date: s.completedAt ? s.completedAt.split('T')[0] : s.createdAt.split('T')[0],
      role: s.jobTitle,
      score: Math.round(s.averageScore || 0),
      type: s.interviewType,
    }));

    const roleCounts: Record<string, number> = {};
    completedSessions.forEach((s) => {
      roleCounts[s.jobTitle] = (roleCounts[s.jobTitle] || 0) + 1;
    });

    return {
      totalInterviews,
      avgOverallScore,
      highestScore,
      totalQuestionsAnswered,
      totalMinutesPracticed: totalMinutes,
      scoreTrend,
      roleDistribution: Object.entries(roleCounts).map(([role, countVal]) => ({
        role,
        count: countVal,
      })),
    };
  } catch (error) {
    wrapDbError('getPerformanceSummary', error);
  }
}

// ==========================================
// Settings Queries
// ==========================================

export async function getSetting(key: string): Promise<string | null> {
  try {
    const rows = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, key))
      .limit(1);
    return rows.length > 0 ? rows[0].value : null;
  } catch (error) {
    wrapDbError('getSetting', error);
  }
}

export async function setSetting(key: string, value: string): Promise<void> {
  const now = new Date().toISOString();
  try {
    await db
      .insert(settings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({
        target: settings.key,
        set: { value, updatedAt: now },
      });
  } catch (error) {
    wrapDbError('setSetting', error);
  }
}

// ==========================================
// Facial Analysis & Presence
// ==========================================

export async function getSessionFacialAnalyses(
  sessionId: string
): Promise<FacialAnalysisResult[]> {
  try {
    const rows = await db
      .select()
      .from(facialAnalyses)
      .where(eq(facialAnalyses.sessionId, sessionId))
      .orderBy(asc(facialAnalyses.createdAt));

    return rows.map((row) => ({
      faceDetected: Boolean(row.faceDetected),
      expression: row.expression as FacialAnalysisResult['expression'],
      expressionLabel: row.expressionLabel,
      lookingAtCamera: Boolean(row.lookingAtCamera),
      eyeContactScore: Number(row.eyeContactScore),
      presenceStatus: row.presenceStatus as FacialAnalysisResult['presenceStatus'],
      observations: safeJsonParse<string[]>(row.observations, []),
      analyzedAt: row.createdAt,
    }));
  } catch (error) {
    wrapDbError('getSessionFacialAnalyses', error);
  }
}

export async function addFacialAnalysis(
  sessionId: string,
  analysis: FacialAnalysisResult
): Promise<void> {
  const id = 'fa_' + crypto.randomUUID();
  try {
    await db.insert(facialAnalyses).values({
      id,
      sessionId,
      faceDetected: Boolean(analysis.faceDetected),
      expression: analysis.expression,
      expressionLabel: analysis.expressionLabel,
      lookingAtCamera: Boolean(analysis.lookingAtCamera),
      eyeContactScore: analysis.eyeContactScore,
      presenceStatus: analysis.presenceStatus,
      observations: JSON.stringify(analysis.observations || []),
      createdAt: analysis.analyzedAt || new Date().toISOString(),
    });
  } catch (error) {
    wrapDbError('addFacialAnalysis', error);
  }
}

export async function savePresenceSummary(
  sessionId: string,
  summary: PresenceSummary
): Promise<void> {
  try {
    await db
      .update(sessions)
      .set({ presenceSummary: JSON.stringify(summary) })
      .where(eq(sessions.id, sessionId));

    const id = 'fa_summary_' + crypto.randomUUID();
    await db.insert(facialAnalyses).values({
      id,
      sessionId,
      faceDetected: summary.faceDetectedRatio > 50,
      expression: summary.dominantExpression,
      expressionLabel: `Presence: ${summary.faceDetectedRatio}% | Centering: ${summary.centeringScore ?? 100}% | Eye Contact: ${summary.cameraEyeContactRatio}%`,
      lookingAtCamera: summary.cameraEyeContactRatio > 50,
      eyeContactScore: summary.cameraEyeContactRatio,
      presenceStatus: summary.faceDetectedRatio >= 70 ? 'present' : 'distracted',
      observations: JSON.stringify(summary.feedbackNotes || []),
      createdAt: new Date().toISOString(),
    });
  } catch (error) {
    wrapDbError('savePresenceSummary', error);
  }
}

export async function getPresenceSummary(sessionId: string): Promise<PresenceSummary | null> {
  try {
    const sessionRows = await db
      .select({ presenceSummary: sessions.presenceSummary })
      .from(sessions)
      .where(eq(sessions.id, sessionId))
      .limit(1);

    const rawSummary = sessionRows[0]?.presenceSummary;
    if (rawSummary) {
      try {
        const parsed = JSON.parse(rawSummary) as PresenceSummary;
        if (parsed && typeof parsed.totalFramesAnalyzed === 'number') {
          return parsed;
        }
      } catch {
        // fall through to facial_analyses aggregation
      }
    }

    const analyses = await getSessionFacialAnalyses(sessionId);
    if (analyses.length === 0) return null;

    const total = analyses.length;
    const faceDetectedCount = analyses.filter((a) => a.faceDetected).length;
    const lookingAtCameraCount = analyses.filter((a) => a.lookingAtCamera).length;

    const expressionCounts: Record<string, number> = {};
    analyses.forEach((a) => {
      if (a.faceDetected && a.expression !== 'not_detected') {
        expressionCounts[a.expression] = (expressionCounts[a.expression] || 0) + 1;
      }
    });

    let dominantExpression = 'neutral';
    let maxCount = 0;
    for (const [exp, expCount] of Object.entries(expressionCounts)) {
      if (expCount > maxCount) {
        maxCount = expCount;
        dominantExpression = exp;
      }
    }

    const faceDetectedRatio = Math.round((faceDetectedCount / total) * 100);
    const cameraEyeContactRatio = Math.round((lookingAtCameraCount / total) * 100);
    const avgEyeContactScore = Math.round(
      analyses.reduce((sum, a) => sum + (a.eyeContactScore || 0), 0) / total
    );

    const feedbackNotes: string[] = [];
    if (faceDetectedRatio >= 90) {
      feedbackNotes.push('Consistent in-frame camera presence maintained throughout the interview.');
    } else if (faceDetectedRatio < 75) {
      feedbackNotes.push(
        'Face was momentarily out of frame during certain checkpoints. Keep centered.'
      );
    }

    if (cameraEyeContactRatio >= 80) {
      feedbackNotes.push('Strong approximate visual alignment towards the camera lens.');
    } else if (cameraEyeContactRatio < 60) {
      feedbackNotes.push(
        'Approximate gaze drifted away from camera center during several checkpoints.'
      );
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
      engagementScore: Math.round(
        faceDetectedRatio * 0.4 + cameraEyeContactRatio * 0.4 + avgEyeContactScore * 0.2
      ),
      feedbackNotes,
    };
  } catch (error) {
    wrapDbError('getPresenceSummary', error);
  }
}

// ==========================================
// AI Interview Prep Q&A History (User-Scoped)
// ==========================================

export async function addPrepMessage(params: {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  promptText: string;
  company?: string | null;
  targetRole?: string | null;
  response?: PrepAIResponse | null;
  createdAt?: string;
}): Promise<PrepHistoryEntry> {
  const createdAt = params.createdAt || new Date().toISOString();
  try {
    await db.insert(prepMessages).values({
      id: params.id,
      userId: params.userId,
      role: params.role,
      promptText: params.promptText,
      company: params.company?.trim() || null,
      targetRole: params.targetRole?.trim() || null,
      responseJson: params.response ? JSON.stringify(params.response) : null,
      createdAt,
    });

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
  } catch (error) {
    wrapDbError('addPrepMessage', error);
  }
}

export async function listPrepMessages(
  userId: string,
  limit = 40
): Promise<PrepHistoryEntry[]> {
  try {
    const latestRows = await db
      .select()
      .from(prepMessages)
      .where(eq(prepMessages.userId, userId))
      .orderBy(desc(prepMessages.createdAt), desc(prepMessages.seq))
      .limit(limit);

    // Return chronologically oldest -> newest
    const chronological = latestRows.reverse();

    return chronological.map((row) => ({
      id: row.id,
      userId: row.userId,
      role: row.role === 'assistant' ? 'assistant' : 'user',
      promptText: row.promptText,
      company: row.company || null,
      targetRole: row.targetRole || null,
      response: safeJsonParse<PrepAIResponse | null>(row.responseJson, null),
      createdAt: row.createdAt,
    }));
  } catch (error) {
    wrapDbError('listPrepMessages', error);
  }
}

export async function clearPrepMessages(userId: string): Promise<void> {
  try {
    await db.delete(prepMessages).where(eq(prepMessages.userId, userId));
  } catch (error) {
    wrapDbError('clearPrepMessages', error);
  }
}
