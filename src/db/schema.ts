import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  pgTable,
  serial,
  text,
} from 'drizzle-orm/pg-core';

export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(),
    uid: text('uid').unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull().default(''),
    authProvider: text('auth_provider').notNull().default('password'),
    fullName: text('full_name').notNull(),
    roleTitle: text('role_title'),
    experienceLevel: text('experience_level'),
    bio: text('bio'),
    preferencesJson: text('preferences_json').notNull(),
    emailVerified: boolean('email_verified').notNull().default(true),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [index('idx_users_email').on(table.email)]
);

export const authSessions = pgTable(
  'auth_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    createdAt: text('created_at').notNull(),
    userAgent: text('user_agent'),
  },
  (table) => [
    index('idx_auth_sessions_token').on(table.tokenHash),
    index('idx_auth_sessions_user').on(table.userId),
  ]
);

export const passwordResets = pgTable(
  'password_resets',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_password_resets_token').on(table.tokenHash)]
);

export const emailVerifications = pgTable(
  'email_verifications',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    codeHash: text('code_hash').notNull(),
    expiresAt: text('expires_at').notNull(),
    verifiedAt: text('verified_at'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_email_verifications_user').on(table.userId)]
);

export const sessions = pgTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'cascade' }),
    jobTitle: text('job_title').notNull(),
    experienceLevel: text('experience_level').notNull(),
    interviewType: text('interview_type').notNull(),
    difficulty: text('difficulty').notNull(),
    skills: text('skills').notNull(),
    numQuestions: integer('num_questions').notNull(),
    durationMinutes: integer('duration_minutes').notNull(),
    jobDescription: text('job_description'),
    useResume: boolean('use_resume').notNull().default(false),
    resumeText: text('resume_text'),
    cameraMode: boolean('camera_mode').notNull().default(true),
    status: text('status').notNull().default('in_progress'),
    totalScore: doublePrecision('total_score'),
    averageScore: doublePrecision('average_score'),
    finalReport: text('final_report'),
    speakingSummary: text('speaking_summary'),
    presenceSummary: text('presence_summary'),
    createdAt: text('created_at').notNull(),
    completedAt: text('completed_at'),
  },
  (table) => [
    index('idx_sessions_created').on(table.createdAt),
    index('idx_sessions_user_created').on(table.userId, table.createdAt),
  ]
);

export const questions = pgTable(
  'questions',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    questionOrder: integer('question_order').notNull(),
    questionText: text('question_text').notNull(),
    questionType: text('question_type').notNull(),
    difficulty: text('difficulty').notNull(),
    category: text('category'),
    expectedCriteria: text('expected_criteria'),
    contextHint: text('context_hint'),
    isFollowUp: boolean('is_follow_up').notNull().default(false),
    parentQuestionId: text('parent_question_id'),
    userAnswer: text('user_answer'),
    answeredAt: text('answered_at'),
    evaluationScore: doublePrecision('evaluation_score'),
    evaluationData: text('evaluation_data'),
    speakingMetrics: text('speaking_metrics'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_questions_session').on(table.sessionId, table.questionOrder)]
);

export const facialAnalyses = pgTable(
  'facial_analyses',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id')
      .notNull()
      .references(() => sessions.id, { onDelete: 'cascade' }),
    faceDetected: boolean('face_detected').notNull(),
    expression: text('expression').notNull(),
    expressionLabel: text('expression_label').notNull(),
    lookingAtCamera: boolean('looking_at_camera').notNull(),
    eyeContactScore: doublePrecision('eye_contact_score').notNull(),
    presenceStatus: text('presence_status').notNull(),
    observations: text('observations').notNull(),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_facial_analyses_session').on(table.sessionId, table.createdAt)]
);

export const settings = pgTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const prepMessages = pgTable(
  'prep_messages',
  {
    id: text('id').primaryKey(),
    seq: serial('seq').notNull(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    role: text('role').notNull(),
    promptText: text('prompt_text').notNull(),
    company: text('company'),
    targetRole: text('target_role'),
    responseJson: text('response_json'),
    createdAt: text('created_at').notNull(),
  },
  (table) => [index('idx_prep_messages_user').on(table.userId, table.createdAt)]
);

export const usersRelations = relations(users, ({ many }) => ({
  authSessions: many(authSessions),
  passwordResets: many(passwordResets),
  emailVerifications: many(emailVerifications),
  sessions: many(sessions),
  prepMessages: many(prepMessages),
}));

export const sessionsRelations = relations(sessions, ({ one, many }) => ({
  user: one(users, {
    fields: [sessions.userId],
    references: [users.id],
  }),
  questions: many(questions),
  facialAnalyses: many(facialAnalyses),
}));

export const questionsRelations = relations(questions, ({ one }) => ({
  session: one(sessions, {
    fields: [questions.sessionId],
    references: [sessions.id],
  }),
}));

export const facialAnalysesRelations = relations(facialAnalyses, ({ one }) => ({
  session: one(sessions, {
    fields: [facialAnalyses.sessionId],
    references: [sessions.id],
  }),
}));

export const prepMessagesRelations = relations(prepMessages, ({ one }) => ({
  user: one(users, {
    fields: [prepMessages.userId],
    references: [users.id],
  }),
}));
