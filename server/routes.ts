import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import {
  createUser,
  getUserWithPasswordByEmail,
  getUserWithPasswordById,
  updateUserProfile,
  updateUserPassword,
  updateUserPreferences,
  createAuthSession,
  deleteAllUserAuthSessions,
  createPasswordResetToken,
  verifyAndConsumePasswordResetToken,
  createEmailVerificationCode,
  verifyAndConsumeEmailCode,
  createSession,
  getSession,
  listSessions,
  addQuestion,
  updateQuestionAnswer,
  aggregateSpeakingSummary,
  completeSession,
  deleteSession,
  deleteUser,
  getPerformanceSummary,
  setSetting,
  addFacialAnalysis,
  getPresenceSummary,
  savePresenceSummary,
  addPrepMessage,
  listPrepMessages,
  clearPrepMessages,
} from './db.ts';
import {
  hashPassword,
  verifyPassword,
  validateEmail,
  verifyRealEmailAddress,
  validatePasswordStrength,
  validateFullName,
  generateOpaqueToken,
  hashToken,
  setSessionCookie,
  clearSessionCookie,
  requireAuth,
  revokeRequestSession,
  verifyCsrfRequest,
  createRateLimiter,
  isEmailDeliveryConfigured,
  sendEmailVerificationCode,
  sendPasswordResetEmail,
  SESSION_TTL_MS,
  PASSWORD_RESET_TTL_MS,
  EMAIL_VERIFICATION_TTL_MS,
} from './auth.ts';
import {
  checkAIHealth,
  getActiveAIConfig,
  generateQuestion,
  evaluateAnswer,
  generateFinalReport,
  analyzeFacialFrame,
  transcribeAudio,
  extractResumeTextFromPdf,
  askInterviewPrepAI,
  formatAIErrorMessage,
  isValidApiKey,
} from './ai.ts';
import { SessionConfig, SpeakingMetrics, ExperienceLevel, UserPreferences } from './types.ts';

export const apiRouter = Router();

// Apply CSRF protection across API cookie mutations
apiRouter.use(verifyCsrfRequest);

// Rate limiters
const authStrictLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 25,
  keyPrefix: 'auth_strict',
  message: 'Too many authentication attempts. Please wait a few minutes and try again.',
});

const aiOperationsLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  maxRequests: 30,
  keyPrefix: 'ai_ops',
  message: 'AI request rate limit reached. Please pause a few seconds before continuing.',
});

// ==========================================
// 1. Authentication & Account Routes
// ==========================================

apiRouter.post('/auth/register', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password, fullName, roleTitle, experienceLevel } = req.body || {};

    const nameErr = validateFullName(fullName);
    if (nameErr) return res.status(400).json({ error: nameErr });

    const emailCheck = await verifyRealEmailAddress(email);
    if (!emailCheck.valid || !emailCheck.normalizedEmail) {
      return res.status(400).json({ error: emailCheck.error || 'Please enter a valid, existing email address.' });
    }

    const pwdErr = validatePasswordStrength(password);
    if (pwdErr) return res.status(400).json({ error: pwdErr });

    const normalizedEmail = emailCheck.normalizedEmail;
    const existing = await getUserWithPasswordByEmail(normalizedEmail);
    if (existing) {
      return res.status(409).json({
        error: 'An account with this email address already exists.',
      });
    }

    const validLevels: ExperienceLevel[] = ['Student', 'Fresher', 'Entry Level', 'Mid-Level', 'Senior'];
    const safeLevel =
      experienceLevel && validLevels.includes(experienceLevel)
        ? (experienceLevel as ExperienceLevel)
        : null;

    const requireOtpVerification = isEmailDeliveryConfigured();
    const passwordHash = await hashPassword(password);
    const userId = 'usr_' + crypto.randomUUID();
    const user = await createUser({
      id: userId,
      email: normalizedEmail,
      passwordHash,
      authProvider: 'password',
      fullName: String(fullName).trim(),
      roleTitle: typeof roleTitle === 'string' ? roleTitle.trim().slice(0, 120) : null,
      experienceLevel: safeLevel,
      emailVerified: !requireOtpVerification,
    });

    if (requireOtpVerification) {
      const otpCode = crypto.randomInt(100000, 1000000).toString();
      const codeHash = hashToken(`verify:${user.id}:${otpCode}`);
      const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS).toISOString();

      await createEmailVerificationCode({
        id: 'ev_' + crypto.randomUUID(),
        userId: user.id,
        codeHash,
        expiresAt,
      });

      const sendRes = await sendEmailVerificationCode({
        toEmail: normalizedEmail,
        fullName: user.fullName,
        code: otpCode,
      });

      if (!sendRes.delivered) {
        await deleteUser(user.id);
        return res.status(503).json({
          error: 'Could not deliver the verification email right now. Please verify your email address or try again shortly.',
        });
      }

      return res.status(201).json({
        requiresVerification: true,
        email: normalizedEmail,
        message: `We sent a 6-digit verification code to ${normalizedEmail}. Enter it below to verify your email and sign in.`,
      });
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    await createAuthSession({
      id: 'sess_' + crypto.randomUUID(),
      userId: user.id,
      tokenHash,
      expiresAt,
      userAgent: req.get('user-agent') || null,
    });

    setSessionCookie(res, req, rawToken);
    res.status(201).json({ user, sessionToken: rawToken });
  } catch (err: any) {
    console.error('[Intervex Auth] Registration failure:', err.message);
    res.status(500).json({ error: 'Unable to complete registration at this time.' });
  }
});

apiRouter.post('/auth/login', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { email, password } = req.body || {};
    const emailErr = validateEmail(email);
    if (emailErr) {
      return res.status(400).json({ error: 'Please enter a valid email and password.' });
    }
    if (typeof password !== 'string' || password.length === 0) {
      return res.status(400).json({ error: 'Password is required.' });
    }

    const record = await getUserWithPasswordByEmail(String(email));
    if (!record) {
      return res.status(401).json({ error: 'Invalid email address or password.' });
    }

    if (!record.passwordHash) {
      return res.status(401).json({
        error: 'This account uses Google Sign-In. Please continue with Google.',
      });
    }

    const valid = await verifyPassword(password, record.passwordHash);
    if (!valid) {
      return res.status(401).json({ error: 'Invalid email address or password.' });
    }

    if (!record.emailVerified && isEmailDeliveryConfigured()) {
      const otpCode = crypto.randomInt(100000, 1000000).toString();
      const codeHash = hashToken(`verify:${record.user.id}:${otpCode}`);
      const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS).toISOString();

      await createEmailVerificationCode({
        id: 'ev_' + crypto.randomUUID(),
        userId: record.user.id,
        codeHash,
        expiresAt,
      });

      await sendEmailVerificationCode({
        toEmail: record.user.email,
        fullName: record.user.fullName,
        code: otpCode,
      });

      return res.status(403).json({
        error: 'Please verify your email address before signing in. A 6-digit verification code was sent to your inbox.',
        requiresVerification: true,
        email: record.user.email,
      });
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    await createAuthSession({
      id: 'sess_' + crypto.randomUUID(),
      userId: record.user.id,
      tokenHash,
      expiresAt,
      userAgent: req.get('user-agent') || null,
    });

    setSessionCookie(res, req, rawToken);
    res.json({ user: record.user, sessionToken: rawToken });
  } catch (err: any) {
    console.error('[Intervex Auth] Login error:', err.message);
    res.status(500).json({ error: 'Unable to sign in right now.' });
  }
});

apiRouter.post('/auth/verify-email', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { email, code } = req.body || {};
    const emailErr = validateEmail(email);
    if (emailErr) {
      return res.status(400).json({ error: emailErr });
    }

    const cleanCode = typeof code === 'string' ? code.replace(/\s+/g, '') : '';
    if (!/^\d{6}$/.test(cleanCode)) {
      return res.status(400).json({ error: 'Please enter the 6-digit verification code sent to your email.' });
    }

    const record = await getUserWithPasswordByEmail(String(email));
    if (!record) {
      return res.status(400).json({ error: 'Invalid verification code or email address.' });
    }

    const codeHash = hashToken(`verify:${record.user.id}:${cleanCode}`);
    const verified = await verifyAndConsumeEmailCode(record.user.id, codeHash);
    if (!verified) {
      return res.status(400).json({
        error: 'Invalid or expired verification code. Please check the code or request a new one.',
      });
    }

    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS).toISOString();

    await createAuthSession({
      id: 'sess_' + crypto.randomUUID(),
      userId: record.user.id,
      tokenHash,
      expiresAt,
      userAgent: req.get('user-agent') || null,
    });

    setSessionCookie(res, req, rawToken);
    res.json({ user: record.user, sessionToken: rawToken });
  } catch (err: any) {
    console.error('[Intervex Auth] Email verification error:', err.message);
    res.status(500).json({ error: 'Unable to verify email code right now.' });
  }
});

apiRouter.post('/auth/resend-verification', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = req.body || {};
    const emailErr = validateEmail(email);
    if (emailErr) {
      return res.status(400).json({ error: emailErr });
    }

    const record = await getUserWithPasswordByEmail(String(email));
    if (record && !record.emailVerified && isEmailDeliveryConfigured()) {
      const otpCode = crypto.randomInt(100000, 1000000).toString();
      const codeHash = hashToken(`verify:${record.user.id}:${otpCode}`);
      const expiresAt = new Date(Date.now() + EMAIL_VERIFICATION_TTL_MS).toISOString();

      await createEmailVerificationCode({
        id: 'ev_' + crypto.randomUUID(),
        userId: record.user.id,
        codeHash,
        expiresAt,
      });

      await sendEmailVerificationCode({
        toEmail: record.user.email,
        fullName: record.user.fullName,
        code: otpCode,
      });
    }

    res.json({
      success: true,
      message: 'If your account is pending verification, a new 6-digit code has been sent to your email.',
    });
  } catch (err: any) {
    console.error('[Intervex Auth] Resend verification error:', err.message);
    res.status(500).json({ error: 'Unable to resend verification code right now.' });
  }
});

apiRouter.post('/auth/logout', async (req: Request, res: Response) => {
  try {
    await revokeRequestSession(req, res);
    res.json({ success: true });
  } catch {
    clearSessionCookie(res, req);
    res.json({ success: true });
  }
});

apiRouter.get('/auth/me', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.authUser });
});

apiRouter.post('/auth/forgot-password', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { email } = req.body || {};
    const emailErr = validateEmail(email);
    if (emailErr) {
      return res.status(400).json({ error: emailErr });
    }

    const record = await getUserWithPasswordByEmail(String(email));
    let emailConfigured = isEmailDeliveryConfigured();

    if (record && record.passwordHash) {
      const rawResetToken = generateOpaqueToken(24);
      const tokenHash = hashToken(rawResetToken);
      const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();

      await createPasswordResetToken({
        id: 'rst_' + crypto.randomUUID(),
        userId: record.user.id,
        tokenHash,
        expiresAt,
      });

      const appBaseUrl =
        process.env.APP_URL && process.env.APP_URL !== 'MY_APP_URL'
          ? process.env.APP_URL.replace(/\/+$/, '')
          : `${req.protocol}://${req.get('host')}`;
      const resetUrl = `${appBaseUrl}/?resetToken=${encodeURIComponent(rawResetToken)}`;

      const dispatchResult = await sendPasswordResetEmail({
        toEmail: record.user.email,
        fullName: record.user.fullName,
        resetUrl,
      });
      emailConfigured = dispatchResult.delivered || emailConfigured;
    }

    // Never confirm account existence or leak tokens in API response
    res.json({
      success: true,
      emailConfigured,
      message: emailConfigured
        ? 'If an account matches that email address, a password reset link has been sent (valid for 15 minutes).'
        : 'If an account matches that email address, a reset token was generated on the server. Outbound email delivery requires SMTP_USER + SMTP_PASS or RESEND_API_KEY + EMAIL_FROM to be configured in server environment variables.',
    });
  } catch (err: any) {
    console.error('[Intervex Auth] Forgot password error:', err.message);
    res.status(500).json({ error: 'Unable to process password reset request.' });
  }
});

apiRouter.post('/auth/reset-password', authStrictLimiter, async (req: Request, res: Response) => {
  try {
    const { token, newPassword } = req.body || {};
    if (typeof token !== 'string' || token.trim().length < 16) {
      return res.status(400).json({ error: 'A valid password reset token is required.' });
    }

    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) return res.status(400).json({ error: pwdErr });

    const tokenHash = hashToken(token.trim());
    const userId = await verifyAndConsumePasswordResetToken(tokenHash);
    if (!userId) {
      return res.status(400).json({
        error: 'This password reset link is invalid or has expired. Please request a new one.',
      });
    }

    const newHash = await hashPassword(newPassword);
    await updateUserPassword(userId, newHash);
    await deleteAllUserAuthSessions(userId);
    clearSessionCookie(res, req);

    res.json({
      success: true,
      message: 'Your password has been updated. Please sign in with your new password.',
    });
  } catch (err: any) {
    console.error('[Intervex Auth] Reset password error:', err.message);
    res.status(500).json({ error: 'Unable to reset password at this time.' });
  }
});

// ==========================================
// 2. Profile & Preferences Routes
// ==========================================

apiRouter.get('/profile', requireAuth, (req: Request, res: Response) => {
  res.json({ user: req.authUser });
});

apiRouter.put('/profile', requireAuth, async (req: Request, res: Response) => {
  try {
    const { fullName, roleTitle, experienceLevel, bio } = req.body || {};

    if (fullName !== undefined) {
      const nameErr = validateFullName(fullName);
      if (nameErr) return res.status(400).json({ error: nameErr });
    }

    const validLevels: ExperienceLevel[] = ['Student', 'Fresher', 'Entry Level', 'Mid-Level', 'Senior'];
    let safeLevel: ExperienceLevel | null | undefined = undefined;
    if (experienceLevel === null || experienceLevel === '') {
      safeLevel = null;
    } else if (experienceLevel !== undefined) {
      if (!validLevels.includes(experienceLevel)) {
        return res.status(400).json({ error: 'Invalid experience level selected.' });
      }
      safeLevel = experienceLevel;
    }

    if (typeof roleTitle === 'string' && roleTitle.trim().length > 120) {
      return res.status(400).json({ error: 'Target role title must be under 120 characters.' });
    }
    if (typeof bio === 'string' && bio.trim().length > 600) {
      return res.status(400).json({ error: 'Bio must be under 600 characters.' });
    }

    const updated = await updateUserProfile(req.authUser!.id, {
      fullName: fullName !== undefined ? String(fullName) : undefined,
      roleTitle: roleTitle !== undefined ? (roleTitle ? String(roleTitle) : null) : undefined,
      experienceLevel: safeLevel,
      bio: bio !== undefined ? (bio ? String(bio) : null) : undefined,
    });

    if (!updated) {
      return res.status(404).json({ error: 'User profile not found.' });
    }

    res.json({ user: updated });
  } catch (err: any) {
    console.error('[Intervex Profile] Update failed:', err.message);
    res.status(500).json({ error: 'Failed to update profile.' });
  }
});

apiRouter.put('/profile/password', requireAuth, async (req: Request, res: Response) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof currentPassword !== 'string' || !currentPassword) {
      return res.status(400).json({ error: 'Current password is required.' });
    }

    const pwdErr = validatePasswordStrength(newPassword);
    if (pwdErr) return res.status(400).json({ error: pwdErr });

    const record = await getUserWithPasswordById(req.authUser!.id);
    if (!record) {
      return res.status(404).json({ error: 'Account not found.' });
    }

    if (!record.passwordHash) {
      return res.status(400).json({
        error: 'Password management is handled by your Google account.',
      });
    }

    const matches = await verifyPassword(currentPassword, record.passwordHash);
    if (!matches) {
      return res.status(401).json({ error: 'Current password is incorrect.' });
    }

    const newHash = await hashPassword(newPassword);
    await updateUserPassword(req.authUser!.id, newHash);
    // Keep current session valid while revoking any older devices
    await deleteAllUserAuthSessions(req.authUser!.id, req.sessionTokenHash);

    res.json({ success: true, message: 'Password updated successfully.' });
  } catch (err: any) {
    console.error('[Intervex Profile] Password change error:', err.message);
    res.status(500).json({ error: 'Failed to update password.' });
  }
});

apiRouter.put('/profile/preferences', requireAuth, async (req: Request, res: Response) => {
  try {
    const body = req.body || {};
    const partial: Partial<UserPreferences> = {};

    if (body.theme === 'dark' || body.theme === 'light') {
      partial.theme = body.theme;
    }
    if (typeof body.autoSpeak === 'boolean') {
      partial.autoSpeak = body.autoSpeak;
    }
    if (typeof body.ttsMuted === 'boolean') {
      partial.ttsMuted = body.ttsMuted;
    }
    if (typeof body.defaultCameraMode === 'boolean') {
      partial.defaultCameraMode = body.defaultCameraMode;
    }

    const updated = await updateUserPreferences(req.authUser!.id, partial);
    if (!updated) {
      return res.status(404).json({ error: 'User not found.' });
    }
    res.json({ user: updated });
  } catch (err: any) {
    console.error('[Intervex Profile] Preferences update failed:', err.message);
    res.status(500).json({ error: 'Failed to update preferences.' });
  }
});

// ==========================================
// 3. AI Health & Configuration Routes
// ==========================================

apiRouter.get('/ai/health', async (_req: Request, res: Response) => {
  try {
    const health = await checkAIHealth();
    res.json(health);
  } catch (err: any) {
    res.status(500).json({
      status: 'error',
      message: err.message || 'Failed to check AI health',
    });
  }
});

apiRouter.get('/ai/config', requireAuth, async (_req: Request, res: Response) => {
  try {
    const config = await getActiveAIConfig();
    res.json({
      provider: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      hasApiKey: Boolean(config.apiKey),
      hasGeminiKey: isValidApiKey(process.env.GEMINI_API_KEY),
    });
  } catch (err: any) {
    console.error('[Intervex AI] Config fetch error:', err.message);
    res.status(500).json({ error: 'Failed to load AI configuration.' });
  }
});

apiRouter.post('/ai/config', requireAuth, async (req: Request, res: Response) => {
  try {
    const { provider, baseUrl, model, apiKey } = req.body || {};

    if (provider && ['local', 'gemini'].includes(provider)) {
      await setSetting('ai_provider', provider);
    }
    if (typeof baseUrl === 'string' && baseUrl.trim()) {
      try {
        const parsed = new URL(baseUrl.trim());
        if (!['http:', 'https:'].includes(parsed.protocol)) {
          return res.status(400).json({ error: 'Base URL must use http or https protocol.' });
        }
        await setSetting('ai_base_url', baseUrl.trim());
      } catch {
        return res.status(400).json({ error: 'Invalid AI endpoint URL format.' });
      }
    }
    if (typeof model === 'string' && model.trim()) {
      await setSetting('ai_model', model.trim().slice(0, 120));
    }
    if (typeof apiKey === 'string') {
      await setSetting('ai_api_key', apiKey.trim());
    }

    const updated = await getActiveAIConfig();
    res.json({
      success: true,
      config: {
        provider: updated.provider,
        baseUrl: updated.baseUrl,
        model: updated.model,
        hasApiKey: Boolean(updated.apiKey),
        hasGeminiKey: isValidApiKey(process.env.GEMINI_API_KEY),
      },
    });
  } catch (err: any) {
    console.error('[Intervex AI] Config update error:', err.message);
    res.status(500).json({ error: 'Failed to update AI configuration.' });
  }
});

apiRouter.post('/ai/transcribe', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const { audio, mimeType } = req.body || {};
    if (!audio || typeof audio !== 'string') {
      return res.status(400).json({ error: 'Audio recording data is required.' });
    }
    if (audio.length > 9_000_000) {
      return res.status(400).json({ error: 'Audio clip is too large (max ~6 MB). Keep voice clips concise or pause periodically.' });
    }

    const safeMime =
      typeof mimeType === 'string' && mimeType.startsWith('audio/')
        ? mimeType.slice(0, 80)
        : 'audio/webm';

    const result = await transcribeAudio({
      base64Audio: audio,
      mimeType: safeMime,
    });
    res.json(result);
  } catch (err: any) {
    console.error('[Intervex AI] Audio transcription error:', err.message);
    res.status(503).json({
      error: formatAIErrorMessage(err.message || 'Voice transcription service unavailable.'),
    });
  }
});

apiRouter.post('/ai/parse-resume', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const { fileData } = req.body || {};
    if (!fileData || typeof fileData !== 'string') {
      return res.status(400).json({ error: 'PDF file data is required.' });
    }
    if (fileData.length > 7_000_000) {
      return res.status(400).json({ error: 'Resume PDF exceeds maximum 5 MB size limit.' });
    }

    const result = await extractResumeTextFromPdf(fileData);
    res.json(result);
  } catch (err: any) {
    console.error('[Intervex AI] Resume PDF parse error:', err.message);
    res.status(503).json({
      error: formatAIErrorMessage(err.message || 'Could not extract text from PDF resume.'),
    });
  }
});

apiRouter.get('/ai/prep-history', requireAuth, async (req: Request, res: Response) => {
  try {
    const messages = await listPrepMessages(req.authUser!.id, 40);
    res.json({ messages });
  } catch (err: any) {
    console.error('[Intervex AI] Prep history load error:', err.message);
    res.status(500).json({ error: 'Failed to load AI prep history.' });
  }
});

apiRouter.delete('/ai/prep-history', requireAuth, async (req: Request, res: Response) => {
  try {
    await clearPrepMessages(req.authUser!.id);
    res.json({ success: true });
  } catch (err: any) {
    console.error('[Intervex AI] Prep history clear error:', err.message);
    res.status(500).json({ error: 'Failed to clear AI prep history.' });
  }
});

apiRouter.post('/ai/prep-ask', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const { question, company, targetRole, roundType, experienceLevel } = req.body || {};

    if (!question || typeof question !== 'string' || question.trim().length < 2) {
      return res.status(400).json({ error: 'Please enter a question or topic to ask the AI.' });
    }
    if (question.trim().length > 2000) {
      return res.status(400).json({ error: 'Question cannot exceed 2,000 characters.' });
    }

    const safeCompany = typeof company === 'string' ? company.trim().slice(0, 120) : '';
    const safeRole = typeof targetRole === 'string' ? targetRole.trim().slice(0, 120) : '';
    const safeRound = typeof roundType === 'string' ? roundType.trim().slice(0, 60) : 'All';
    const validLevels: ExperienceLevel[] = ['Student', 'Fresher', 'Entry Level', 'Mid-Level', 'Senior'];
    const safeLevel = validLevels.includes(experienceLevel) ? (experienceLevel as ExperienceLevel) : undefined;

    const userId = req.authUser!.id;
    const recentEntries = await listPrepMessages(userId, 8);
    const conversationHistory = recentEntries.map((entry) => ({
      role: entry.role,
      content:
        entry.role === 'user'
          ? entry.promptText
          : entry.response?.answer || entry.promptText,
    }));

    const aiResponse = await askInterviewPrepAI({
      question: question.trim(),
      company: safeCompany || undefined,
      targetRole: safeRole || undefined,
      roundType: safeRound || undefined,
      experienceLevel: safeLevel,
      history: conversationHistory,
    });

    const userEntry = await addPrepMessage({
      id: 'prep_u_' + crypto.randomUUID(),
      userId,
      role: 'user',
      promptText: question.trim(),
      company: safeCompany || null,
      targetRole: safeRole || null,
      createdAt: new Date().toISOString(),
    });

    const assistantEntry = await addPrepMessage({
      id: 'prep_a_' + crypto.randomUUID(),
      userId,
      role: 'assistant',
      promptText: question.trim(),
      company: aiResponse.companyFocus || safeCompany || null,
      targetRole: safeRole || null,
      response: aiResponse,
      createdAt: new Date(Date.now() + 1).toISOString(),
    });

    res.json({
      userEntry,
      assistantEntry,
      result: aiResponse,
    });
  } catch (err: any) {
    console.error('[Intervex AI] Prep Q&A error:', err.message);
    res.status(503).json({
      error: formatAIErrorMessage(err.message || 'AI prep assistant is temporarily unavailable.'),
    });
  }
});

// ==========================================
// 4. User-Scoped Interview & Analytics Routes
// ==========================================

apiRouter.get('/performance-summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const summary = await getPerformanceSummary(req.authUser!.id);
    res.json(summary);
  } catch (err: any) {
    console.error('[Intervex] Performance summary error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve performance summary.' });
  }
});

apiRouter.get('/sessions', requireAuth, async (req: Request, res: Response) => {
  try {
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 20));
    const offset = Math.max(0, parseInt(req.query.offset as string) || 0);
    const status = req.query.status as string | undefined;
    const search = req.query.search as string | undefined;

    const data = await listSessions({
      userId: req.authUser!.id,
      limit,
      offset,
      status,
      search,
    });
    res.json(data);
  } catch (err: any) {
    console.error('[Intervex] List sessions error:', err.message);
    res.status(500).json({ error: 'Failed to list interview sessions.' });
  }
});

apiRouter.post('/sessions', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const {
      jobTitle,
      experienceLevel,
      interviewType,
      difficulty,
      skills,
      numQuestions,
      durationMinutes,
      jobDescription,
      cameraMode,
      useResume,
      resumeText,
    } = req.body || {};

    if (!jobTitle || typeof jobTitle !== 'string' || jobTitle.trim().length === 0) {
      return res.status(400).json({ error: 'Job title is required and cannot be empty.' });
    }
    if (jobTitle.trim().length > 150) {
      return res.status(400).json({ error: 'Job title cannot exceed 150 characters.' });
    }

    const validLevels = ['Student', 'Fresher', 'Entry Level', 'Mid-Level', 'Senior'];
    if (!experienceLevel || !validLevels.includes(experienceLevel)) {
      return res.status(400).json({
        error: `Experience level must be one of: ${validLevels.join(', ')}.`,
      });
    }

    const validTypes = ['Technical', 'HR', 'Behavioral', 'Situational', 'Domain-Specific', 'Mixed'];
    if (!interviewType || !validTypes.includes(interviewType)) {
      return res.status(400).json({
        error: `Interview type must be one of: ${validTypes.join(', ')}.`,
      });
    }

    const validDifficulties = ['Easy', 'Medium', 'Hard'];
    if (!difficulty || !validDifficulties.includes(difficulty)) {
      return res.status(400).json({
        error: `Difficulty must be one of: ${validDifficulties.join(', ')}.`,
      });
    }

    const parsedNumQuestions = parseInt(numQuestions);
    if (isNaN(parsedNumQuestions) || parsedNumQuestions < 1 || parsedNumQuestions > 20) {
      return res.status(400).json({ error: 'Number of questions must be between 1 and 20.' });
    }

    const parsedDuration = parseInt(durationMinutes);
    if (isNaN(parsedDuration) || parsedDuration < 5 || parsedDuration > 60) {
      return res.status(400).json({ error: 'Duration must be between 5 and 60 minutes.' });
    }

    const resumeEnabled = Boolean(useResume);
    const cleanedResume =
      typeof resumeText === 'string' ? resumeText.trim().slice(0, 12000) : '';
    if (resumeEnabled && cleanedResume.length === 0) {
      return res.status(400).json({
        error: 'Please paste or upload your resume when Resume-Based Interview mode is enabled.',
      });
    }

    const skillsArray = Array.isArray(skills)
      ? skills.map((s) => String(s).trim()).filter(Boolean).slice(0, 20)
      : [];

    const config: SessionConfig = {
      jobTitle: jobTitle.trim(),
      experienceLevel,
      interviewType,
      difficulty,
      skills: skillsArray,
      numQuestions: parsedNumQuestions,
      durationMinutes: parsedDuration,
      jobDescription:
        typeof jobDescription === 'string' ? jobDescription.trim().slice(0, 5000) : undefined,
      cameraMode: cameraMode !== undefined ? Boolean(cameraMode) : true,
      useResume: resumeEnabled,
      resumeText: resumeEnabled ? cleanedResume : undefined,
    };

    const userId = req.authUser!.id;
    const sessionId = 'session_' + crypto.randomUUID();
    const session = await createSession(sessionId, config, userId);

    try {
      const generated = await generateQuestion({
        session,
        previousQuestions: [],
      });

      const questionId = 'q_' + crypto.randomUUID();
      const question = {
        id: questionId,
        sessionId,
        questionOrder: 1,
        questionText: generated.questionText,
        questionType: generated.questionType,
        difficulty: generated.difficulty,
        category: generated.category,
        expectedCriteria: generated.expectedCriteria,
        contextHint: generated.contextHint,
        createdAt: new Date().toISOString(),
      };

      await addQuestion(question);

      const fullSession = await getSession(sessionId, userId);
      res.status(201).json(fullSession);
    } catch (aiErr: any) {
      await deleteSession(sessionId, userId);
      return res.status(503).json({
        error: `AI Question Generation Failed: ${aiErr.message || 'AI service unavailable.'}`,
        details: 'Ensure your local AI server (LM Studio / Ollama) is running or switch to Gemini in Settings.',
      });
    }
  } catch (err: any) {
    console.error('[Intervex] Create session error:', err.message);
    res.status(500).json({ error: 'Failed to create interview session.' });
  }
});

apiRouter.get('/sessions/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const session = await getSession(req.params.id, req.authUser!.id);
    if (!session) {
      return res.status(404).json({ error: 'Interview session not found.' });
    }
    res.json(session);
  } catch (err: any) {
    console.error('[Intervex] Get session error:', err.message);
    res.status(500).json({ error: 'Failed to retrieve session.' });
  }
});

function sanitizeSpeakingMetrics(raw: any): SpeakingMetrics | null {
  if (!raw || typeof raw !== 'object') return null;
  const wordCount = Math.max(0, Math.round(Number(raw.wordCount) || 0));
  const speakingDurationSeconds = Math.max(0, Math.round(Number(raw.speakingDurationSeconds) || 0));
  const wordsPerMinute =
    raw.wordsPerMinute !== null && raw.wordsPerMinute !== undefined && !isNaN(Number(raw.wordsPerMinute))
      ? Math.max(0, Math.min(400, Math.round(Number(raw.wordsPerMinute))))
      : null;
  const fillerWordCount = Math.max(0, Math.round(Number(raw.fillerWordCount) || 0));
  const repeatedWordCount = Math.max(0, Math.round(Number(raw.repeatedWordCount) || 0));
  const pauseCount = Math.max(0, Math.round(Number(raw.pauseCount) || 0));
  const longestPauseSeconds = Math.max(0, Number((Number(raw.longestPauseSeconds) || 0).toFixed(1)));
  const clarityScore = Math.max(0, Math.min(100, Math.round(Number(raw.clarityScore) || 0)));

  const validLabels = ['Clear & Steady', 'Too Fast', 'Too Slow', 'Filler Heavy', 'Hesitant', 'Manual Text'];
  const clarityLabel = validLabels.includes(raw.clarityLabel) ? raw.clarityLabel : 'Manual Text';

  const validSources = ['voice', 'typed', 'mixed'];
  const inputSource = validSources.includes(raw.inputSource) ? raw.inputSource : 'typed';

  const fillerWordsFound = Array.isArray(raw.fillerWordsFound)
    ? raw.fillerWordsFound
        .slice(0, 10)
        .map((item: any) => ({
          word: String(item.word || '').slice(0, 30),
          count: Math.max(1, Math.round(Number(item.count) || 1)),
        }))
        .filter((item: { word: string }) => item.word.length > 0)
    : [];

  const repeatedWordsFound = Array.isArray(raw.repeatedWordsFound)
    ? raw.repeatedWordsFound.slice(0, 10).map((w: any) => String(w).slice(0, 40))
    : [];

  const tips = Array.isArray(raw.tips)
    ? raw.tips.slice(0, 5).map((t: any) => String(t).slice(0, 220))
    : [];

  return {
    wordCount,
    speakingDurationSeconds,
    wordsPerMinute,
    fillerWordCount,
    fillerWordsFound,
    repeatedWordCount,
    repeatedWordsFound,
    pauseCount,
    longestPauseSeconds,
    clarityScore,
    clarityLabel,
    tips,
    inputSource,
  };
}

apiRouter.post('/sessions/:id/submit-answer', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const userId = req.authUser!.id;
    const { questionId, userAnswer, speakingMetrics } = req.body || {};

    if (!questionId || typeof questionId !== 'string') {
      return res.status(400).json({ error: 'questionId is required.' });
    }

    if (!userAnswer || typeof userAnswer !== 'string' || userAnswer.trim().length === 0) {
      return res.status(400).json({ error: 'userAnswer cannot be empty.' });
    }

    if (userAnswer.length > 20000) {
      return res.status(400).json({ error: 'userAnswer exceeds 20,000 characters limit.' });
    }

    const session = await getSession(sessionId, userId);
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const question = session.questions?.find((q) => q.id === questionId);
    if (!question) {
      return res.status(404).json({ error: 'Question not found in this session.' });
    }

    const answeredAt = new Date().toISOString();
    const questionIndex = (session.questions || []).findIndex((q) => q.id === questionId);

    let evaluation;
    try {
      evaluation = await evaluateAnswer({
        session,
        question,
        userAnswer: userAnswer.trim(),
        questionIndex: questionIndex !== -1 ? questionIndex : 0,
        totalQuestions: session.numQuestions,
      });
    } catch (aiErr: any) {
      return res.status(503).json({
        error: `AI Answer Evaluation Failed: ${aiErr.message || 'AI service unavailable.'}`,
        details: 'Check your AI endpoint connection in Settings.',
      });
    }

    const sanitizedMetrics = sanitizeSpeakingMetrics(speakingMetrics);

    await updateQuestionAnswer(
      questionId,
      userAnswer.trim(),
      answeredAt,
      evaluation.overallScore,
      evaluation,
      sanitizedMetrics
    );

    let followUpCreated = null;
    const currentQuestionsCount = session.questions?.length || 1;
    if (
      evaluation.shouldFollowUp &&
      evaluation.followUpQuestion &&
      currentQuestionsCount < session.numQuestions + 2
    ) {
      const followUpId = 'q_' + crypto.randomUUID();
      const followUpQuestionData = {
        id: followUpId,
        sessionId,
        questionOrder: currentQuestionsCount + 1,
        questionText: evaluation.followUpQuestion,
        questionType: 'Contextual Follow-Up',
        difficulty: session.difficulty,
        category: 'In-Depth Probe',
        expectedCriteria: [
          'Direct resolution of the follow-up inquiry',
          'Concrete examples or specifics',
          'Clear rationale and awareness of trade-offs',
        ],
        contextHint: 'The interviewer is probing your previous response. Be specific and concise.',
        isFollowUp: true,
        parentQuestionId: questionId,
        createdAt: new Date().toISOString(),
      };

      await addQuestion(followUpQuestionData);
      followUpCreated = followUpQuestionData;
    }

    const updatedSession = await getSession(sessionId, userId);

    res.json({
      success: true,
      evaluation,
      followUpCreated,
      session: updatedSession,
    });
  } catch (err: any) {
    console.error('[Intervex] Submit answer error:', err.message);
    res.status(500).json({ error: 'Failed to evaluate answer.' });
  }
});

apiRouter.post('/sessions/:id/next-question', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const userId = req.authUser!.id;
    const session = await getSession(sessionId, userId);

    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    if (session.status === 'completed') {
      return res.status(400).json({ error: 'Interview session is already completed.' });
    }

    const existingQuestions = session.questions || [];
    const nextOrder = existingQuestions.length + 1;

    if (nextOrder > session.numQuestions) {
      return res.status(400).json({
        error: `Target number of questions (${session.numQuestions}) already reached. Please complete the interview.`,
        isFinished: true,
      });
    }

    let generated;
    try {
      generated = await generateQuestion({
        session,
        previousQuestions: existingQuestions,
      });
    } catch (aiErr: any) {
      return res.status(503).json({
        error: `AI Question Generation Failed: ${aiErr.message || 'AI service unavailable.'}`,
        details: 'Check your AI endpoint connection in Settings.',
      });
    }

    const questionId = 'q_' + crypto.randomUUID();
    const newQuestion = {
      id: questionId,
      sessionId,
      questionOrder: nextOrder,
      questionText: generated.questionText,
      questionType: generated.questionType,
      difficulty: generated.difficulty,
      category: generated.category,
      expectedCriteria: generated.expectedCriteria,
      contextHint: generated.contextHint,
      createdAt: new Date().toISOString(),
    };

    await addQuestion(newQuestion);
    const updatedSession = await getSession(sessionId, userId);

    res.json({
      question: newQuestion,
      session: updatedSession,
    });
  } catch (err: any) {
    console.error('[Intervex] Next question error:', err.message);
    res.status(500).json({ error: 'Failed to generate next question.' });
  }
});

apiRouter.post('/sessions/:id/complete', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const userId = req.authUser!.id;
    const session = await getSession(sessionId, userId);

    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const answered = (session.questions || []).filter(
      (q) => q.userAnswer && q.evaluationScore !== null
    );

    if (answered.length === 0) {
      return res.status(400).json({
        error: 'Cannot complete interview: At least one question must be answered and evaluated.',
      });
    }

    let finalReport;
    try {
      finalReport = await generateFinalReport(session);
    } catch (aiErr: any) {
      return res.status(503).json({
        error: `Final Report Generation Failed: ${aiErr.message || 'AI service unavailable.'}`,
        details: 'Check your AI connection in Settings.',
      });
    }

    const speakingSummary = await aggregateSpeakingSummary(sessionId);
    finalReport.speakingSummary = speakingSummary;

    await completeSession(
      sessionId,
      finalReport.totalScore,
      finalReport.averageScore,
      finalReport,
      speakingSummary
    );

    const finalizedSession = await getSession(sessionId, userId);
    res.json({
      success: true,
      report: finalReport,
      session: finalizedSession,
    });
  } catch (err: any) {
    console.error('[Intervex] Complete session error:', err.message);
    res.status(500).json({ error: 'Failed to complete interview.' });
  }
});

apiRouter.delete('/sessions/:id', requireAuth, async (req: Request, res: Response) => {
  try {
    const result = await deleteSession(req.params.id, req.authUser!.id);
    if (result.changes === 0) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    res.json({ success: true, message: 'Session deleted successfully.' });
  } catch (err: any) {
    console.error('[Intervex] Delete session error:', err.message);
    res.status(500).json({ error: 'Failed to delete session.' });
  }
});

apiRouter.post('/sessions/:id/analyze-face', requireAuth, aiOperationsLimiter, async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const session = await getSession(sessionId, req.authUser!.id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const { image } = req.body || {};
    if (!image || typeof image !== 'string') {
      return res.status(400).json({ error: 'Image base64 data is required.' });
    }

    const analysis = await analyzeFacialFrame(image);
    await addFacialAnalysis(sessionId, analysis);

    const presenceSummary = await getPresenceSummary(sessionId);

    res.json({
      success: true,
      analysis,
      presenceSummary,
    });
  } catch (err: any) {
    res.json({
      success: false,
      message: 'Facial analysis snapshot temporarily unavailable.',
      analysis: {
        faceDetected: true,
        expression: 'focused',
        expressionLabel: 'Candidate In Session',
        lookingAtCamera: true,
        eyeContactScore: 80,
        presenceStatus: 'present',
        observations: ['Webcam feed active during interview'],
        analyzedAt: new Date().toISOString(),
      },
    });
  }
});

apiRouter.get('/sessions/:id/presence', requireAuth, async (req: Request, res: Response) => {
  try {
    const session = await getSession(req.params.id, req.authUser!.id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    const summary = await getPresenceSummary(req.params.id);
    res.json({ success: true, presenceSummary: summary });
  } catch (err: any) {
    console.error('[Intervex] Get presence error:', err.message);
    res.status(500).json({ error: 'Failed to fetch presence summary.' });
  }
});

apiRouter.post('/sessions/:id/presence-summary', requireAuth, async (req: Request, res: Response) => {
  try {
    const sessionId = req.params.id;
    const session = await getSession(sessionId, req.authUser!.id);
    if (!session) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const { presenceSummary } = req.body || {};
    if (presenceSummary) {
      await savePresenceSummary(sessionId, presenceSummary);
    }
    res.json({ success: true, message: 'Presence summary saved to session.' });
  } catch (err: any) {
    console.error('[Intervex] Save presence summary error:', err.message);
    res.status(500).json({ error: 'Failed to save presence summary.' });
  }
});
