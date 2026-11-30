# Intervex — AI-Powered Virtual Interview Preparation System

Intervex is a production-ready full-stack virtual interview preparation platform for students, freshers, and experienced professionals across technical and non-technical disciplines.

It provides private user accounts with HTTP-only session cookies, dynamic AI question generation (Gemini Cloud AI or local OpenAI-compatible models), speech-to-text & text-to-speech voice support, real-time speaking pace/filler/clarity coaching, optional local-first camera presence feedback, structured 0–100 evaluations, contextual follow-ups, and persistent multi-user SQLite analytics.

---

## Key Features

1. **Multi-User Authentication & Account Isolation**
   - Registration, sign-in, logout, profile management, password change, and time-limited password reset flow.
   - Passwords hashed with Node `crypto.scrypt` + per-user random salt and constant-time verification.
   - HTTP-only session cookies (`SameSite=None; Secure; Partitioned` over HTTPS proxies, `SameSite=Lax` on HTTP localhost).
   - Strict `WHERE user_id = ?` database ownership checks on all sessions, reports, and performance analytics.
2. **Universal Job Role, Difficulty & Optional Resume Configuration**
   - Supports Software Engineer, Data Analyst, HR Manager, Marketing Executive, Sales Representative, Business Analyst, Teacher, Accountant, Customer Support, Product Manager, or any custom job role.
   - Configurable experience level, strict interview type alignment (including Medium/Hard Fresher calibration), difficulty, target skills, optional Resume/CV upload (`.pdf`, `.txt`, `.md`) or paste, duration, job description, and optional Camera Studio mode.
3. **Dual Voice Capture, Text & Live Speaking Coaching**
   - Dual voice engines: **Mic Recorder (AI)** (`useAudioRecorder` -> `/api/ai/transcribe` for reliable mobile/Android/Safari/iframe voice capture) and **Live Speech** (`useSpeechRecognition`) + browser text-to-speech (`useTextToSpeech`) and keyboard typing fallback.
   - Measured live speaking metrics: active speaking duration, spoken words-per-minute (WPM), filler words (`um`, `uh`, `like`, `you know`, etc.), repeated phrases, pause detection (>= 1.5s), deterministic clarity score, and coaching tips.
4. **Local-First Camera Presence Privacy**
   - Webcam frames stay inside browser memory for real-time framing & approximate eye-contact cues (`useFaceAnalysis`). Explicit privacy notice informs candidates whenever camera mode is active.
   - Media tracks (`getUserMedia`) are requested only when activated and stopped automatically when ending or leaving an interview.
5. **Dual Theme & Responsive UI**
   - Persistent Dark and Light modes synced across browser `localStorage` and user account preferences.
   - Responsive mobile navigation drawer and touch-friendly layout from `375px` mobile viewports to desktop.
6. **Flexible Server-Side AI Integration**
   - Supports **Gemini Cloud AI** (`GEMINI_API_KEY` via `@google/genai`) and **Local OpenAI-compatible servers** (`http://localhost:1234/v1` LM Studio or `http://localhost:11434/v1` Ollama).

---

## Architecture & Persistence

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4.
  - Non-sensitive `localStorage` (`introx_theme`, user-scoped `introx_prefs_<userId>`, `introx_config_draft_<userId>`, `introx_answer_draft_<userId>_<questionId>`) — zero passwords, tokens, or API keys are ever stored client-side, and user-scoped drafts are cleared on logout.
- **Backend**: Express + TypeScript (`server.ts`, `server/auth.ts`, `server/routes.ts`, `server/ai.ts`, `server/db.ts`).
  - CSRF header/origin validation, sliding-window rate limiting on auth & AI routes, origin-validated CORS with credentials, `/healthz` database probe, and sanitized error responses.
- **Database**: SQLite via `better-sqlite3` (`WAL` mode + foreign keys) storing `users`, `auth_sessions`, `password_resets`, `sessions`, `questions`, `facial_analyses`, `presence_summaries`, and `settings`.

---

## Environment Variables

Copy `.env.example` to `.env` and configure values appropriate for your environment:

| Variable | Description | Default |
|---|---|---|
| `GEMINI_API_KEY` | Server-side Google Gemini API key | `""` |
| `APP_URL` | Public origin URL (CORS & password reset links) | `http://localhost:3000` |
| `PORT` | HTTP server listen port | `3000` |
| `DATABASE_PATH` | SQLite database file path | `./data/introx.db` |
| `AI_PROVIDER` | Default AI provider (`gemini` or `local`) | `gemini` |
| `AI_BASE_URL` | Base URL for local OpenAI-compatible server | `http://localhost:1234/v1` |
| `AI_MODEL` | Active model ID | `gemini-3.1-flash-lite` |
| `SESSION_SECRET` | Optional server pepper for session/reset token hashing | `""` |
| `RESEND_API_KEY` | Optional Resend API key for outbound reset emails | `""` |
| `EMAIL_FROM` | Sender address when `RESEND_API_KEY` is set | `""` |
| `EMAIL_WEBHOOK_URL` | Optional webhook URL for outbound reset emails | `""` |

---

## Local Development

```bash
npm install
cp .env.example .env
npm run dev
```

Open **http://localhost:3000** in your browser.

---

## Verification & Quality Checks

```bash
# TypeScript static typecheck
npm run lint

# Production frontend bundle build
npm run build

# Automated backend unit, auth, multi-user isolation & HTTP route tests
npm test
```

---

## Public Production Deployment Guide

1. **Build the Frontend Bundle**:
   ```bash
   npm install
   npm run build
   ```
   This compiles the React SPA into `./dist`.
2. **Set Production Environment Variables**:
   - Set `NODE_ENV=production`
   - Set `PORT=3000` (or platform-assigned port)
   - Set `APP_URL=https://your-public-domain.com`
   - Set `SESSION_SECRET` to a random 32+ byte hex secret
   - Set `GEMINI_API_KEY` (if using Gemini Cloud AI)
   - Optional: configure `RESEND_API_KEY` + `EMAIL_FROM` (or `EMAIL_WEBHOOK_URL`) so users can receive password reset links via email
   - Set `DATABASE_PATH=/var/data/introx.db` (pointing to a persistent volume)
3. **Mount Persistent Disk & Run Single Instance (SQLite Concurrency)**:
   - SQLite is an embedded file database (`WAL` mode enabled). In production deployments (Docker, Cloud Run, Fly.io, Render, or VPS), **mount a persistent volume** at the `DATABASE_PATH` directory and **keep replica count / max instances set to `1`** so concurrent instances do not write to separate local disks or contend on file locks.
4. **Start the Production Server**:
   ```bash
   NODE_ENV=production npm start
   ```
   Verify health at `GET /healthz` (`{"status":"healthy","database":"connected"}`).
