import crypto from 'crypto';
import dns from 'dns/promises';
import nodemailer from 'nodemailer';
import { promisify } from 'util';
import { Request, Response, NextFunction } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import {
  getAuthSessionUser,
  deleteAuthSessionByTokenHash,
  getOrCreateFirebaseUser,
} from './db.ts';
import { User } from './types.ts';

const scryptAsync = promisify(crypto.scrypt);

export const SESSION_COOKIE_NAME = 'introx_session';
export const SESSION_TTL_DAYS = 7;
export const SESSION_TTL_MS = SESSION_TTL_DAYS * 24 * 60 * 60 * 1000;
export const PASSWORD_RESET_TTL_MS = 15 * 60 * 1000;
export const EMAIL_VERIFICATION_TTL_MS = 10 * 60 * 1000;

declare global {
  namespace Express {
    interface Request {
      authUser?: User;
      firebaseUser?: DecodedIdToken;
      sessionTokenHash?: string;
    }
  }
}

// ==========================================
// Password Hashing (scrypt + random salt)
// ==========================================

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
  return `${salt}:${derivedKey.toString('hex')}`;
}

export async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;

  try {
    const derivedKey = (await scryptAsync(password, salt, 64)) as Buffer;
    const storedKey = Buffer.from(keyHex, 'hex');
    if (derivedKey.length !== storedKey.length) return false;
    return crypto.timingSafeEqual(derivedKey, storedKey);
  } catch {
    return false;
  }
}

// ==========================================
// Input Validation Helpers
// ==========================================

const EMAIL_REGEX = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i;

const DOMAIN_TYPO_SUGGESTIONS: Record<string, string> = {
  'gmail.con': 'gmail.com',
  'gmai.com': 'gmail.com',
  'gmial.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gnail.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'gmail.cm': 'gmail.com',
  'gmail.om': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahoo.con': 'yahoo.com',
  'yhoo.com': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'outlook.con': 'outlook.com',
  'hotmai.com': 'hotmail.com',
  'hotmail.con': 'hotmail.com',
  'icloud.con': 'icloud.com',
  'protonmail.con': 'protonmail.com',
};

const RESERVED_OR_FAKE_DOMAINS = new Set([
  'example.com',
  'example.org',
  'example.net',
  'test.com',
  'fake.com',
  'domain.com',
  'email.com',
  'mail.com',
  'localhost',
  'localhost.localdomain',
]);

const RESERVED_TLDS = new Set(['invalid', 'local', 'localhost', 'arpa', 'example', 'internal']);

const DISPOSABLE_EMAIL_DOMAINS = new Set([
  'mailinator.com',
  'tempmail.com',
  'temp-mail.org',
  '10minutemail.com',
  'guerrillamail.com',
  'guerrillamail.info',
  'yopmail.com',
  'trashmail.com',
  'fakeinbox.com',
  'getnada.com',
  'maildrop.cc',
  'dispostable.com',
  'sharklasers.com',
  'throwawaymail.com',
  'mintemail.com',
  'mohmal.com',
  'tempail.com',
  'tempr.email',
  'mailnesia.com',
]);

const FREE_WEBMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'outlook.com',
  'hotmail.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'proton.me',
  'protonmail.com',
]);

const DUMMY_LOCAL_PARTS = new Set([
  'abc',
  'abcd',
  'abcde',
  'abcdef',
  'abcdefg',
  'qwerty',
  'qwertyuiop',
  'asdf',
  'asdfgh',
  'zxcvbn',
  'test',
  'testing',
  'test123',
  'testuser',
  'fake',
  'fakeuser',
  'fakeemail',
  'fakemail',
  'example',
  'sample',
  'demo',
  'dummy',
  'nobody',
  'noreply',
  'no-reply',
  'admin',
  'user',
  'username',
  'email',
  'mail',
  '123456',
  '1234567',
  '12345678',
  '123456789',
  'xyz',
  'xyz123',
  'aaa',
  'aaaa',
  'aaaaa',
  'aaaaaa',
  'bbbbbb',
  'none',
  'null',
]);

function validateProviderLocalPart(localPart: string, domain: string): string | null {
  const baseBeforePlus = localPart.split('+')[0];
  const canonical = baseBeforePlus.replace(/\./g, '');

  if (FREE_WEBMAIL_DOMAINS.has(domain)) {
    if (DUMMY_LOCAL_PARTS.has(baseBeforePlus) || DUMMY_LOCAL_PARTS.has(canonical)) {
      return `Please enter your real email address ("${localPart}@${domain}" appears to be a placeholder).`;
    }
  }

  if (domain === 'gmail.com' || domain === 'googlemail.com') {
    if (!/^[a-z0-9.]+$/.test(baseBeforePlus)) {
      return `Gmail addresses may only contain letters, numbers, and dots (e.g., alex.morgan@gmail.com).`;
    }
    if (canonical.length < 6 || canonical.length > 30 || !/[a-z]/.test(canonical)) {
      return `Gmail addresses require 6–30 characters including at least one letter. "${localPart}@${domain}" is not a valid Gmail address.`;
    }
  } else if (domain === 'yahoo.com' || domain === 'ymail.com') {
    const yahooBase = baseBeforePlus.split('-')[0];
    if (!/^[a-z][a-z0-9._]{3,31}$/.test(yahooBase)) {
      return `"${localPart}@${domain}" does not match Yahoo Mail username requirements.`;
    }
  } else if (
    domain === 'outlook.com' ||
    domain === 'hotmail.com' ||
    domain === 'live.com' ||
    domain === 'msn.com'
  ) {
    if (!/^[a-z0-9][a-z0-9._-]{2,63}$/.test(baseBeforePlus)) {
      return `"${localPart}@${domain}" does not match Microsoft email username requirements.`;
    }
  } else if (domain === 'icloud.com' || domain === 'me.com' || domain === 'mac.com') {
    if (!/^[a-z0-9][a-z0-9._]{2,19}$/.test(baseBeforePlus)) {
      return `"${localPart}@${domain}" does not match iCloud Mail username requirements.`;
    }
  }

  return null;
}

export function validateEmail(email: unknown): string | null {
  if (typeof email !== 'string') return 'Email address is required.';
  const trimmed = email.trim().toLowerCase();
  if (!trimmed || trimmed.length > 254 || !EMAIL_REGEX.test(trimmed)) {
    return 'Please enter a valid email address.';
  }
  const [localPart, domain] = trimmed.split('@');
  if (
    !localPart ||
    !domain ||
    localPart.length > 64 ||
    localPart.startsWith('.') ||
    localPart.endsWith('.') ||
    localPart.includes('..') ||
    domain.includes('..')
  ) {
    return 'Please enter a valid email address.';
  }
  return null;
}

export async function verifyRealEmailAddress(rawEmail: unknown): Promise<{
  valid: boolean;
  normalizedEmail?: string;
  error?: string;
}> {
  const syntaxErr = validateEmail(rawEmail);
  if (syntaxErr) {
    return { valid: false, error: syntaxErr };
  }

  const normalizedEmail = String(rawEmail).trim().toLowerCase();
  const [localPart, domain] = normalizedEmail.split('@');
  const labels = domain.split('.');
  const tld = labels[labels.length - 1] || '';

  if (
    labels.length < 2 ||
    !/^[a-z]{2,24}$/.test(tld) ||
    labels.some((lbl) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(lbl))
  ) {
    return {
      valid: false,
      error: 'Please enter an email address with a valid domain name.',
    };
  }

  if (DOMAIN_TYPO_SUGGESTIONS[domain]) {
    const suggested = `${localPart}@${DOMAIN_TYPO_SUGGESTIONS[domain]}`;
    return {
      valid: false,
      error: `That email domain looks like a typo. Did you mean ${suggested}?`,
    };
  }

  const allowTestTld = process.env.INTERVEX_ALLOW_TEST_EMAIL_TLD === 'true';
  if (
    RESERVED_OR_FAKE_DOMAINS.has(domain) ||
    RESERVED_TLDS.has(tld) ||
    (tld === 'test' && !allowTestTld)
  ) {
    return {
      valid: false,
      error: 'Please use a real, active email address (example/test domains are not allowed).',
    };
  }

  if (DISPOSABLE_EMAIL_DOMAINS.has(domain)) {
    return {
      valid: false,
      error: 'Disposable or temporary email addresses are not allowed. Please use a permanent email.',
    };
  }

  const providerErr = validateProviderLocalPart(localPart, domain);
  if (providerErr) {
    return {
      valid: false,
      error: providerErr,
    };
  }

  if (allowTestTld && tld === 'test') {
    return { valid: true, normalizedEmail };
  }

  try {
    const mxRecords = await Promise.race([
      dns.resolveMx(domain),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(Object.assign(new Error('DNS_TIMEOUT'), { code: 'ETIMEOUT' })), 3500)
      ),
    ]);

    const hasValidMx =
      Array.isArray(mxRecords) &&
      mxRecords.length > 0 &&
      mxRecords.some((rec) => rec && typeof rec.exchange === 'string' && rec.exchange.trim().length > 0);

    if (!hasValidMx) {
      return {
        valid: false,
        error: `The email domain "@${domain}" cannot receive mail. Please enter a real email address.`,
      };
    }
  } catch (err: any) {
    const code = err?.code || '';
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'NXDOMAIN' || code === 'NOTFOUND') {
      return {
        valid: false,
        error: `The email domain "@${domain}" does not exist or has no mail server. Please check for typos.`,
      };
    }
    // Transient offline/network timeout fallback so local offline usage doesn't hang
    console.warn(`[Intervex Auth] DNS MX check skipped for ${domain} (${code || err?.message}).`);
  }

  return { valid: true, normalizedEmail };
}

export function validatePasswordStrength(password: unknown): string | null {
  if (typeof password !== 'string') return 'Password is required.';
  if (password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  if (!/[A-Za-z]/.test(password) || !/[0-9]/.test(password)) {
    return 'Password must include at least one letter and one number.';
  }
  return null;
}

export function validateFullName(fullName: unknown): string | null {
  if (typeof fullName !== 'string') return 'Full name is required.';
  const trimmed = fullName.trim();
  if (trimmed.length < 2) {
    return 'Full name must be at least 2 characters.';
  }
  if (trimmed.length > 100) {
    return 'Full name cannot exceed 100 characters.';
  }
  return null;
}

// ==========================================
// Token & Cookie Utilities
// ==========================================

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('hex');
}

export function hashToken(token: string): string {
  const serverPepper = process.env.SESSION_SECRET || '';
  return crypto
    .createHash('sha256')
    .update(`${serverPepper}:${token}`)
    .digest('hex');
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const parsed: Record<string, string> = {};
  if (!cookieHeader) return parsed;

  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        parsed[key] = decodeURIComponent(val);
      } catch {
        parsed[key] = val;
      }
    }
  }
  return parsed;
}

export function isHttpsRequest(req: Request): boolean {
  const forwardedProto = req.get('x-forwarded-proto');
  if (forwardedProto && forwardedProto.split(',')[0].trim().toLowerCase() === 'https') {
    return true;
  }
  if (req.secure) return true;

  const origin = req.get('origin') || '';
  const referer = req.get('referer') || '';
  if (origin.startsWith('https://') || referer.startsWith('https://')) {
    return true;
  }

  const host = (req.get('host') || '').toLowerCase();
  if (host.endsWith('.run.app')) {
    return true;
  }

  const isLocalHost = host.startsWith('localhost') || host.startsWith('127.0.0.1');
  if (!isLocalHost && process.env.APP_URL && process.env.APP_URL.startsWith('https://')) {
    return true;
  }

  return false;
}

export function setSessionCookie(res: Response, req: Request, rawToken: string, maxAgeMs = SESSION_TTL_MS): void {
  const maxAgeSeconds = Math.floor(maxAgeMs / 1000);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
    `Max-Age=${maxAgeSeconds}`,
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function clearSessionCookie(res: Response, req: Request): void {
  const parts = [
    `${SESSION_COOKIE_NAME}=`,
    'Path=/',
    'HttpOnly',
    'Max-Age=0',
    'Expires=Thu, 01 Jan 1970 00:00:00 GMT',
  ];

  if (isHttpsRequest(req)) {
    parts.push('Secure', 'SameSite=None', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }

  res.append('Set-Cookie', parts.join('; '));
}

export function extractSessionToken(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }

  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }

  return null;
}

// ==========================================
// Authentication & CSRF Middleware
// ==========================================

function extractBearerToken(req: Request): string | null {
  const authHeader = req.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  return null;
}

function looksLikeJwt(token: string): boolean {
  const parts = token.split('.');
  return parts.length === 3 && parts.every((p) => p.length > 0);
}

async function resolveAuthenticatedUser(
  req: Request
): Promise<{ user: User; firebaseUser?: DecodedIdToken; sessionTokenHash?: string } | null> {
  const bearerToken = extractBearerToken(req);

  // 1. Firebase Auth ID Token verification (JWT Bearer token)
  if (bearerToken && looksLikeJwt(bearerToken)) {
    try {
      const decoded = await adminAuth.verifyIdToken(bearerToken);
      const email = decoded.email || `${decoded.uid}@firebase.user`;
      const user = await getOrCreateFirebaseUser(decoded.uid, email, decoded.name);
      return { user, firebaseUser: decoded };
    } catch {
      // Invalid or expired Firebase token — fall through to check session cookie if present
    }
  }

  // 2. PostgreSQL-backed session token (cookie or opaque Bearer token)
  const rawToken = extractSessionToken(req);
  if (rawToken && !looksLikeJwt(rawToken)) {
    const tokenHash = hashToken(rawToken);
    const user = await getAuthSessionUser(tokenHash);
    if (user) {
      return { user, sessionTokenHash: tokenHash };
    }
  }

  return null;
}

export async function requireAuth(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const resolved = await resolveAuthenticatedUser(req);
    if (!resolved) {
      if (parseCookies(req.headers.cookie)[SESSION_COOKIE_NAME]) {
        clearSessionCookie(res, req);
      }
      res.status(401).json({
        error: 'Authentication required. Please sign in to continue.',
      });
      return;
    }

    req.authUser = resolved.user;
    req.firebaseUser = resolved.firebaseUser;
    req.sessionTokenHash = resolved.sessionTokenHash;
    next();
  } catch (error) {
    console.error('[Intervex Auth] Middleware error:', error);
    res.status(500).json({ error: 'Unable to verify authentication right now.' });
  }
}

export async function optionalAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const resolved = await resolveAuthenticatedUser(req);
    if (resolved) {
      req.authUser = resolved.user;
      req.firebaseUser = resolved.firebaseUser;
      req.sessionTokenHash = resolved.sessionTokenHash;
    }
  } catch {
    // Non-blocking for optional auth
  }
  next();
}

export async function revokeRequestSession(req: Request, res: Response): Promise<void> {
  const rawToken = extractSessionToken(req);
  if (rawToken && !looksLikeJwt(rawToken)) {
    await deleteAuthSessionByTokenHash(hashToken(rawToken));
  }
  clearSessionCookie(res, req);
}

/**
 * CSRF safeguard for cookie-authenticated state-changing requests.
 * Accepts requests with our custom SPA header or matching same-origin / allowed host.
 */
export function verifyCsrfRequest(req: Request, res: Response, next: NextFunction): void {
  const method = req.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') {
    next();
    return;
  }

  const xRequestedWith = req.get('x-requested-with');
  if (xRequestedWith === 'IntroX-Client') {
    next();
    return;
  }

  const origin = req.get('origin');
  const host = req.get('host');
  if (origin && host) {
    try {
      const originHost = new URL(origin).host;
      if (originHost === host) {
        next();
        return;
      }
      if (process.env.APP_URL) {
        const appHost = new URL(process.env.APP_URL).host;
        if (originHost === appHost) {
          next();
          return;
        }
      }
    } catch {
      // invalid URL header
    }
  }

  // Allow direct non-browser API tools / tests when no Origin is sent and no cross-site cookie CSRF risk exists
  if (!origin) {
    next();
    return;
  }

  res.status(403).json({ error: 'Cross-site request rejected.' });
}

// ==========================================
// In-Memory Sliding Window Rate Limiter
// ==========================================

interface RateLimitBucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
  message?: string;
}) {
  const buckets = new Map<string, RateLimitBucket>();

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${options.keyPrefix}:${clientIp}`;

    // Periodic cleanup when map grows
    if (buckets.size > 2000) {
      for (const [k, bucket] of buckets.entries()) {
        if (bucket.timestamps.every((ts) => now - ts >= options.windowMs)) {
          buckets.delete(k);
        }
      }
    }

    const bucket = buckets.get(key) || { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((ts) => now - ts < options.windowMs);

    if (bucket.timestamps.length >= options.maxRequests) {
      const oldest = bucket.timestamps[0];
      const retryAfterSec = Math.max(1, Math.ceil((options.windowMs - (now - oldest)) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error:
          options.message ||
          `Too many requests. Please wait ${retryAfterSec} seconds before trying again.`,
      });
      return;
    }

    bucket.timestamps.push(now);
    buckets.set(key, bucket);
    next();
  };
}

// ==========================================
// Outbound Email Dispatch (SMTP / Resend / Webhook)
// ==========================================

export function isEmailDeliveryConfigured(): boolean {
  const hasSmtp = Boolean(process.env.SMTP_USER && process.env.SMTP_PASS);
  const hasResend = Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
  const hasWebhook = Boolean(process.env.EMAIL_WEBHOOK_URL);
  return hasSmtp || hasResend || hasWebhook;
}

async function dispatchEmail(params: {
  toEmail: string;
  subject: string;
  text: string;
  html?: string;
  webhookPayload?: Record<string, unknown>;
}): Promise<{ delivered: boolean; provider: 'smtp' | 'resend' | 'webhook' | 'unconfigured' }> {
  const { toEmail, subject, text, html, webhookPayload } = params;

  // 1. Standard SMTP / Gmail App Password via Nodemailer
  if (process.env.SMTP_USER && process.env.SMTP_PASS) {
    try {
      const host = process.env.SMTP_HOST || 'smtp.gmail.com';
      const port = Number(process.env.SMTP_PORT || 465);
      const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;

      const transporter = nodemailer.createTransport({
        host,
        port,
        secure,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.EMAIL_FROM || `Intervex <${process.env.SMTP_USER}>`,
        to: toEmail,
        subject,
        text,
        ...(html ? { html } : {}),
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      console.error('[Intervex Auth] SMTP email dispatch failed:', (err as Error).message);
    }
  }

  // 2. Optional Resend HTTPS API integration if configured
  if (process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM,
          to: [toEmail],
          subject,
          text,
          ...(html ? { html } : {}),
        }),
      });
      if (response.ok) {
        return { delivered: true, provider: 'resend' };
      }
    } catch (err) {
      console.error('[Intervex Auth] Resend email dispatch failed:', (err as Error).message);
    }
  }

  // 3. Optional generic email webhook if configured
  if (process.env.EMAIL_WEBHOOK_URL) {
    try {
      const response = await fetch(process.env.EMAIL_WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          to: toEmail,
          subject,
          text,
          ...(webhookPayload || {}),
        }),
      });
      if (response.ok) {
        return { delivered: true, provider: 'webhook' };
      }
    } catch (err) {
      console.error('[Intervex Auth] Email webhook dispatch failed:', (err as Error).message);
    }
  }

  return { delivered: false, provider: 'unconfigured' };
}

export async function sendEmailVerificationCode(params: {
  toEmail: string;
  fullName: string;
  code: string;
}): Promise<{ delivered: boolean; provider: 'smtp' | 'resend' | 'webhook' | 'unconfigured' }> {
  const { toEmail, fullName, code } = params;
  const escapedName = fullName
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
  const result = await dispatchEmail({
    toEmail,
    subject: 'Verify your Intervex account email',
    text: `Hi ${fullName},\n\nYour Intervex email verification code is: ${code}\n\nThis code expires in 10 minutes. Enter it on the sign-up screen to activate your account.\n\nIf you did not create an Intervex account, you can safely ignore this email.`,
    html: `<div style="font-family: sans-serif; line-height: 1.5; color: #0f172a;">
      <h2>Verify your Intervex email</h2>
      <p>Hi ${escapedName},</p>
      <p>Enter this 6-digit verification code to activate your Intervex account:</p>
      <div style="font-size: 28px; font-weight: 800; letter-spacing: 6px; padding: 14px 20px; background: #f1f5f9; border-radius: 10px; display: inline-block; margin: 12px 0;">${code}</div>
      <p style="color: #64748b; font-size: 13px;">This code expires in 10 minutes.</p>
    </div>`,
    webhookPayload: { type: 'email_verification', fullName, code },
  });

  if (!result.delivered) {
    console.info(
      `[Intervex Auth] Verification email could not be sent to ${toEmail}. Configure SMTP_USER + SMTP_PASS or RESEND_API_KEY + EMAIL_FROM.`
    );
  }
  return result;
}

export async function sendPasswordResetEmail(params: {
  toEmail: string;
  fullName: string;
  resetUrl: string;
}): Promise<{ delivered: boolean; provider: 'smtp' | 'resend' | 'webhook' | 'unconfigured' }> {
  const { toEmail, fullName, resetUrl } = params;
  const result = await dispatchEmail({
    toEmail,
    subject: 'Reset your Intervex password',
    text: `Hi ${fullName},\n\nUse this link to reset your Intervex password (valid for 15 minutes):\n${resetUrl}\n\nIf you did not request this, you can safely ignore this email.`,
    webhookPayload: { type: 'password_reset', fullName, resetUrl },
  });

  if (!result.delivered) {
    console.info(
      `[Intervex Auth] Password reset requested for ${toEmail}. Configure SMTP_USER + SMTP_PASS or RESEND_API_KEY + EMAIL_FROM to send outbound reset emails.`
    );
  }
  return result;
}
