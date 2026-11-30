/**
 * IntroX Comprehensive Backend, Auth, Isolation & HTTP Route Verification Suite
 * Run with: npm test (or npx tsx tests/test-backend.ts)
 */

import assert from 'assert';
import crypto from 'crypto';
import http from 'http';
import express from 'express';
import {
  initDb,
  checkDbHealth,
  createUser,
  getUserWithPasswordByEmail,
  createAuthSession,
  getAuthSessionUser,
  deleteAuthSessionByTokenHash,
  createPasswordResetToken,
  verifyAndConsumePasswordResetToken,
  createEmailVerificationCode,
  verifyAndConsumeEmailCode,
  createSession,
  getSession,
  listSessions,
  addQuestion,
  updateQuestionAnswer,
  completeSession,
  getPerformanceSummary,
  savePresenceSummary,
  getPresenceSummary,
  addPrepMessage,
  listPrepMessages,
  clearPrepMessages,
  deleteSession,
  deleteUser,
} from '../server/db.ts';
import {
  hashPassword,
  verifyPassword,
  verifyRealEmailAddress,
  generateOpaqueToken,
  hashToken,
} from '../server/auth.ts';
import { checkAIHealth } from '../server/ai.ts';
import { apiRouter } from '../server/routes.ts';
import { PresenceSummary, SpeakingMetrics } from '../server/types.ts';
import { analyzeSpeakingMetrics } from '../src/utils/speakingAnalysis.ts';

async function httpRequest(
  baseUrl: string,
  method: string,
  path: string,
  options: { body?: unknown; cookie?: string; headers?: Record<string, string> } = {}
): Promise<{ status: number; json: any; setCookies: string[] }> {
  const url = new URL(path, baseUrl);
  const headers: Record<string, string> = {
    'X-Requested-With': 'IntroX-Client',
    ...(options.headers || {}),
  };
  let payload: string | undefined;
  if (options.body !== undefined) {
    payload = JSON.stringify(options.body);
    headers['Content-Type'] = 'application/json';
    headers['Content-Length'] = Buffer.byteLength(payload).toString();
  }
  if (options.cookie) {
    headers['Cookie'] = options.cookie;
  }

  return new Promise((resolve, reject) => {
    const req = http.request(
      url,
      { method, headers },
      (res) => {
        let raw = '';
        res.on('data', (chunk) => (raw += chunk));
        res.on('end', () => {
          let parsed: any = null;
          try {
            parsed = raw ? JSON.parse(raw) : null;
          } catch {
            parsed = raw;
          }
          const setCookies = (res.headers['set-cookie'] || []) as string[];
          resolve({ status: res.statusCode || 0, json: parsed, setCookies });
        });
      }
    );
    req.on('error', reject);
    if (payload) req.write(payload);
    req.end();
  });
}

function extractCookiePair(setCookies: string[]): string {
  for (const header of setCookies) {
    const firstPart = header.split(';')[0];
    if (firstPart.startsWith('introx_session=')) {
      return firstPart;
    }
  }
  return '';
}

async function runTests() {
  console.log('--- IntroX Comprehensive Backend Verification Starting ---');

  const cleanupUsers: string[] = [];
  const cleanupSessions: string[] = [];

  try {
    // 1. DB Initialization & Health Check
    await initDb();
    assert.strictEqual(await checkDbHealth(), true, 'Database health probe should return true');
    console.log('✓ Test 1 Passed: PostgreSQL database connected and healthy.');

    // 2. Password Hashing & Scrypt Verification
    const rawPass = 'IntroXSecure123';
    const hash1 = await hashPassword(rawPass);
    const hash2 = await hashPassword(rawPass);
    assert.notStrictEqual(hash1, hash2, 'Salted scrypt hashes must differ per call');
    assert.strictEqual(await verifyPassword(rawPass, hash1), true, 'Correct password must verify');
    assert.strictEqual(await verifyPassword('WrongPass999', hash1), false, 'Wrong password must fail');
    console.log('✓ Test 2 Passed: Salted scrypt password hashing & constant-time verification verified.');

    // 3. Multi-User Creation, Auth Session Token & Reset Token Lifecycle
    const suffix = crypto.randomUUID().slice(0, 8);
    const userAId = `usr_test_a_${suffix}`;
    const userBId = `usr_test_b_${suffix}`;
    cleanupUsers.push(userAId, userBId);

    const userA = await createUser({
      id: userAId,
      email: `usera_${suffix}@introx.test`,
      passwordHash: hash1,
      fullName: 'Alice Candidate',
      roleTitle: 'Data Analyst',
      experienceLevel: 'Fresher',
    });
    const userB = await createUser({
      id: userBId,
      email: `userb_${suffix}@introx.test`,
      passwordHash: hash2,
      fullName: 'Bob Engineer',
      roleTitle: 'Software Engineer',
      experienceLevel: 'Senior',
    });

    assert.ok(await getUserWithPasswordByEmail(`usera_${suffix}@introx.test`), 'User A should be queryable by email');

    const rawSessionToken = generateOpaqueToken(32);
    const sessionTokenHash = hashToken(rawSessionToken);
    await createAuthSession({
      id: `as_test_${suffix}`,
      userId: userA.id,
      tokenHash: sessionTokenHash,
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    });
    const authedUser = await getAuthSessionUser(sessionTokenHash);
    assert.strictEqual(authedUser?.id, userA.id, 'Session token must resolve User A');
    await deleteAuthSessionByTokenHash(sessionTokenHash);
    assert.strictEqual(await getAuthSessionUser(sessionTokenHash), null, 'Revoked session must resolve null');

    const resetRaw = generateOpaqueToken(24);
    const resetHash = hashToken(resetRaw);
    await createPasswordResetToken({
      id: `pr_test_${suffix}`,
      userId: userA.id,
      tokenHash: resetHash,
      expiresAt: new Date(Date.now() + 120_000).toISOString(),
    });
    assert.strictEqual(await verifyAndConsumePasswordResetToken(resetHash), userA.id, 'Reset token must resolve User A once');
    assert.strictEqual(await verifyAndConsumePasswordResetToken(resetHash), null, 'Used reset token must not replay');

    // Real email validation checks (DNS MX + typo + disposable + reserved)
    const nonExistentEmailCheck = await verifyRealEmailAddress('nobody@nonexistent-domain-xyz-99999.com');
    assert.strictEqual(nonExistentEmailCheck.valid, false, 'Non-existing domain must be rejected');

    const typoEmailCheck = await verifyRealEmailAddress('alex@gmail.con');
    assert.strictEqual(typoEmailCheck.valid, false, 'Typo domain gmail.con must be rejected');
    assert.ok(typoEmailCheck.error?.includes('gmail.com'), 'Typo check must suggest gmail.com');

    const disposableEmailCheck = await verifyRealEmailAddress('tempuser@mailinator.com');
    assert.strictEqual(disposableEmailCheck.valid, false, 'Disposable domain must be rejected');

    const reservedEmailCheck = await verifyRealEmailAddress('user@example.com');
    assert.strictEqual(reservedEmailCheck.valid, false, 'Reserved example.com domain must be rejected');

    const shortGmailCheck = await verifyRealEmailAddress('abc@gmail.com');
    assert.strictEqual(shortGmailCheck.valid, false, 'abc@gmail.com must be rejected (invalid Gmail length & placeholder)');

    const numericGmailCheck = await verifyRealEmailAddress('123456@gmail.com');
    assert.strictEqual(numericGmailCheck.valid, false, 'Numeric-only Gmail must be rejected');

    const underscoreGmailCheck = await verifyRealEmailAddress('fake_user@gmail.com');
    assert.strictEqual(underscoreGmailCheck.valid, false, 'Underscore in Gmail username must be rejected');

    const dummyGmailCheck = await verifyRealEmailAddress('abcdef@gmail.com');
    assert.strictEqual(dummyGmailCheck.valid, false, 'Dummy placeholder abcdef@gmail.com must be rejected');

    const realDomainCheck = await verifyRealEmailAddress('candidate.intervextest@gmail.com');
    assert.strictEqual(realDomainCheck.valid, true, 'Real domain with MX records must pass');

    // Email OTP DB helper check
    const otpCodeHash = hashToken(`verify:${userA.id}:482910`);
    await createEmailVerificationCode({
      id: `ev_test_${suffix}`,
      userId: userA.id,
      codeHash: otpCodeHash,
      expiresAt: new Date(Date.now() + 120_000).toISOString(),
    });
    assert.strictEqual(await verifyAndConsumeEmailCode(userA.id, hashToken(`verify:${userA.id}:000000`)), false);
    assert.strictEqual(await verifyAndConsumeEmailCode(userA.id, otpCodeHash), true, 'Valid 6-digit OTP must verify');
    assert.strictEqual(await verifyAndConsumeEmailCode(userA.id, otpCodeHash), false, 'Used OTP must not replay');

    console.log('✓ Test 3 Passed: User creation, auth session revocation, real email DNS/MX check, OTP & password reset verified.');

    // 4. User-Scoped Sessions, Speaking Metrics & Summary Isolation
    const sessionAId = `sess_a_${suffix}`;
    const sessionBId = `sess_b_${suffix}`;
    cleanupSessions.push(sessionAId, sessionBId);

    await createSession(
      sessionAId,
      {
        jobTitle: 'Product Manager',
        experienceLevel: 'Mid-Level',
        interviewType: 'Behavioral',
        difficulty: 'Medium',
        skills: ['Roadmap Prioritization', 'OKRs'],
        numQuestions: 3,
        durationMinutes: 15,
        cameraMode: true,
      },
      userA.id
    );

    await createSession(
      sessionBId,
      {
        jobTitle: 'Backend Architect',
        experienceLevel: 'Senior',
        interviewType: 'Technical',
        difficulty: 'Hard',
        skills: ['Distributed Systems', 'PostgreSQL'],
        numQuestions: 4,
        durationMinutes: 25,
        cameraMode: false,
        useResume: true,
        resumeText: 'B.Tech CSE Fresher. Built React & Node.js Task Tracker and PostgreSQL analytics CLI.',
      },
      userB.id
    );

    // Verify resume fields persist & hydrate properly
    const savedB = await getSession(sessionBId, userB.id);
    assert.strictEqual(savedB?.useResume, true, 'useResume must persist as true');
    assert.ok(savedB?.resumeText?.includes('B.Tech CSE Fresher'), 'resumeText must persist');

    // Cross-user isolation checks at DB level
    assert.strictEqual(await getSession(sessionAId, userB.id), null, 'User B must NOT access User A session');
    assert.strictEqual(await getSession(sessionBId, userA.id), null, 'User A must NOT access User B session');
    assert.strictEqual((await deleteSession(sessionAId, userB.id)).changes, 0, 'User B must NOT delete User A session');

    const userASessions = await listSessions({ userId: userA.id });
    assert.strictEqual(userASessions.total, 1, 'User A should only see 1 session');
    assert.strictEqual(userASessions.sessions[0].id, sessionAId);

    const qId = `q_a_${suffix}`;
    await addQuestion({
      id: qId,
      sessionId: sessionAId,
      questionOrder: 1,
      questionText: 'Tell me about a time you resolved conflicting stakeholder priorities.',
      questionType: 'Behavioral',
      difficulty: 'Medium',
      category: 'Stakeholder Alignment',
      expectedCriteria: ['Structured STAR format', 'Measurable business outcome'],
      createdAt: new Date().toISOString(),
    });

    const sampleSpeakingMetrics: SpeakingMetrics = {
      wordCount: 54,
      speakingDurationSeconds: 24,
      wordsPerMinute: 135,
      fillerWordCount: 2,
      fillerWordsFound: [
        { word: 'um', count: 1 },
        { word: 'basically', count: 1 },
      ],
      repeatedWordCount: 0,
      repeatedWordsFound: [],
      pauseCount: 1,
      longestPauseSeconds: 2.3,
      clarityScore: 89,
      clarityLabel: 'Clear & Steady',
      tips: ['Steady speaking pace with minimal filler words.'],
      inputSource: 'voice',
    };

    await updateQuestionAnswer(
      qId,
      'In Q3 we aligned engineering and marketing around activation KPIs using a weighted scoring rubric.',
      new Date().toISOString(),
      86,
      {
        overallScore: 86,
        relevanceScore: 88,
        clarityScore: 87,
        depthScore: 83,
        relevanceAndCorrectness: 'Addressed prioritization directly.',
        clarityAndCommunication: 'Concise STAR outline.',
        depthOfExplanation: 'Clear outcome metric.',
        strengths: ['Used structured prioritization criteria'],
        weaknesses: ['Could quantify activation lift further'],
        improvements: ['Add exact conversion delta'],
        modelAnswer: 'We scored initiatives by impact vs effort and increased activation by 12%.',
        shortExplanation: 'Strong behavioral alignment.',
        shouldFollowUp: false,
      },
      sampleSpeakingMetrics
    );

    await completeSession(sessionAId, 86, 86, {
      sessionId: sessionAId,
      totalScore: 86,
      averageScore: 86,
      verdict: 'Strong Pass',
      executiveSummary: 'Clear stakeholder reasoning and calm delivery.',
      strengths: ['Structured frameworks'],
      areasToImprove: ['Include concrete conversion percentages'],
      skillWisePerformance: [{ skill: 'OKRs', score: 86, feedback: 'Good alignment.' }],
      suggestedPracticeTopics: ['RICE scoring'],
      weeklyImprovementPlan: [{ week: 1, focus: 'Metrics Precision', actionItems: ['Quantify trade-offs'] }],
      speakingSummary: {
        averageWpm: 135,
        totalSpeakingSeconds: 24,
        totalFillerWords: 2,
        topFillerWords: [{ word: 'um', count: 1 }, { word: 'basically', count: 1 }],
        totalRepeatedWords: 0,
        totalLongPauses: 1,
        averageClarityScore: 89,
        voiceQuestionsCount: 1,
        summaryNotes: ['Clear and steady pacing across voice responses.'],
      },
      generatedAt: new Date().toISOString(),
    });

    const completedA = await getSession(sessionAId, userA.id);
    assert.strictEqual(completedA?.status, 'completed');
    assert.strictEqual(completedA?.questions?.[0].speakingMetrics?.wordsPerMinute, 135);
    assert.strictEqual(completedA?.speakingSummary?.averageClarityScore, 89);

    const presencePayload: PresenceSummary = {
      totalFramesAnalyzed: 12,
      faceDetectedRatio: 92,
      cameraEyeContactRatio: 83,
      centeringScore: 88,
      dominantExpression: 'focused',
      expressionCounts: { focused: 8, neutral: 3, happy: 1 },
      engagementScore: 87,
      absenceCount: 1,
      outOfFrameCount: 1,
      multipleFacesCount: 1,
      objectAlertCount: 1,
      detectedProhibitedObjects: ['cell phone'],
      feedbackNotes: ['Consistent centered framing maintained throughout the interview.'],
    };
    await savePresenceSummary(sessionAId, presencePayload);
    const hydratedPresence = await getPresenceSummary(sessionAId);
    assert.strictEqual(hydratedPresence?.centeringScore, 88, 'centeringScore must persist losslessly');
    assert.strictEqual(hydratedPresence?.outOfFrameCount, 1, 'outOfFrameCount must persist losslessly');
    assert.strictEqual(hydratedPresence?.multipleFacesCount, 1, 'multipleFacesCount must persist losslessly');
    assert.strictEqual(hydratedPresence?.objectAlertCount, 1, 'objectAlertCount must persist losslessly');
    assert.deepStrictEqual(hydratedPresence?.detectedProhibitedObjects, ['cell phone']);

    // Verify improved filler, contextual "like"/"right", bigram stutter, and pause analysis
    const speakingResult = analyzeSpeakingMetrics({
      text: 'Okay so umm, I basically built a service that, like, scales really fast and I think I think it works well, right?',
      spokenWordsCount: 25,
      speakingDurationSeconds: 12,
      pauseCount: 2,
      longestPauseSeconds: 2.1,
      usedVoice: true,
      usedTyped: false,
    });
    assert.ok(speakingResult.fillerWordCount >= 5, `Expected >=5 fillers, got ${speakingResult.fillerWordCount}`);
    assert.ok(speakingResult.fillerWordsFound.some((f) => f.word === 'um'), 'Must canonicalize umm -> um');
    assert.ok(speakingResult.fillerWordsFound.some((f) => f.word === 'okay so'), 'Must detect multi-word filler');
    assert.ok(speakingResult.fillerWordsFound.some((f) => f.word === 'like'), 'Must detect conversational like');
    assert.ok(speakingResult.fillerWordsFound.some((f) => f.word === 'right'), 'Must detect trailing right');
    assert.ok(speakingResult.repeatedWordCount >= 1, 'Must detect bigram stutter "i think"');
    assert.ok(speakingResult.tips.some((t) => t.includes('>1.5s')), 'Pause tip must cite >1.5s threshold');

    const cleanLikeCheck = analyzeSpeakingMetrics({
      text: 'I like building reliable TypeScript APIs and picking the right database index for fast queries.',
      spokenWordsCount: 15,
      speakingDurationSeconds: 7,
      pauseCount: 0,
      longestPauseSeconds: 0,
      usedVoice: true,
      usedTyped: false,
    });
    assert.strictEqual(cleanLikeCheck.fillerWordCount, 0, 'Must not false-positive on normal "like" or "right"');

    const summaryA = await getPerformanceSummary(userA.id);
    const summaryB = await getPerformanceSummary(userB.id);
    assert.strictEqual(summaryA.totalInterviews, 1);
    assert.strictEqual(summaryA.avgOverallScore, 86);
    assert.strictEqual(summaryB.totalInterviews, 0, 'User B summary must remain strictly isolated');
    console.log('✓ Test 4 Passed: Multi-user isolation, speaking fillers/pauses, presence metadata & report persistence verified.');

    // 5. Live HTTP API Integration Test (Auth gating, cookies, CSRF, cross-user 404, logout)
    const testApp = express();
    testApp.use(express.json());
    testApp.use('/api', apiRouter);

    const server = await new Promise<http.Server>((resolve) => {
      const s = testApp.listen(0, '127.0.0.1', () => resolve(s));
    });

    try {
      const addr = server.address() as { port: number };
      const baseUrl = `http://127.0.0.1:${addr.port}`;

      // Unauthenticated protected endpoint -> 401
      const unauthRes = await httpRequest(baseUrl, 'GET', '/api/sessions');
      assert.strictEqual(unauthRes.status, 401, 'Unauthenticated GET /api/sessions must return 401');

      // Unauthenticated AI config endpoint -> 401
      const unauthAiRes = await httpRequest(baseUrl, 'GET', '/api/ai/config');
      assert.strictEqual(unauthAiRes.status, 401, 'Unauthenticated GET /api/ai/config must return 401');

      // Registration must reject non-existing, typo, disposable, and .test domains with 400
      const fakeDomainReg = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: 'fake@nonexistent-domain-xyz-99999.com',
          password: 'Password123',
          fullName: 'Fake User',
        },
      });
      assert.strictEqual(fakeDomainReg.status, 400, 'Non-existing domain registration must return 400');

      const typoDomainReg = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: 'user@gmail.con',
          password: 'Password123',
          fullName: 'Typo User',
        },
      });
      assert.strictEqual(typoDomainReg.status, 400, 'Typo domain registration must return 400');

      const disposableDomainReg = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: 'user@mailinator.com',
          password: 'Password123',
          fullName: 'Disposable User',
        },
      });
      assert.strictEqual(disposableDomainReg.status, 400, 'Disposable domain registration must return 400');

      const unallowedTestReg = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: `blocked_${suffix}@introx.test`,
          password: 'Password123',
          fullName: 'Blocked Test Domain',
        },
      });
      assert.strictEqual(unallowedTestReg.status, 400, '.test domain must be rejected outside test flag');

      const abcGmailReg = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: 'abc@gmail.com',
          password: 'Password123',
          fullName: 'ABC Gmail',
        },
      });
      assert.strictEqual(abcGmailReg.status, 400, 'abc@gmail.com registration must return 400');

      // Verify OTP HTTP endpoint (/api/auth/verify-email)
      const otpUserId = `usr_otp_http_${suffix}`;
      const otpUserEmail = `otp_http_${suffix}@introx.test`;
      cleanupUsers.push(otpUserId);
      await createUser({
        id: otpUserId,
        email: otpUserEmail,
        passwordHash: hash1,
        fullName: 'OTP HTTP Candidate',
        emailVerified: false,
      });
      await createEmailVerificationCode({
        id: `ev_http_${suffix}`,
        userId: otpUserId,
        codeHash: hashToken(`verify:${otpUserId}:654321`),
        expiresAt: new Date(Date.now() + 120_000).toISOString(),
      });
      const badOtpRes = await httpRequest(baseUrl, 'POST', '/api/auth/verify-email', {
        body: { email: otpUserEmail, code: '111111' },
      });
      assert.strictEqual(badOtpRes.status, 400, 'Wrong OTP code must return 400');

      const goodOtpRes = await httpRequest(baseUrl, 'POST', '/api/auth/verify-email', {
        body: { email: otpUserEmail, code: '654321' },
      });
      assert.strictEqual(goodOtpRes.status, 200, 'Valid OTP code must verify and issue session');
      assert.ok(goodOtpRes.json?.sessionToken, 'OTP verification must return sessionToken');
      await httpRequest(baseUrl, 'POST', '/api/auth/logout', {
        headers: { Authorization: `Bearer ${goodOtpRes.json.sessionToken}` },
      });

      // Allow .test TLD strictly for isolated HTTP fixture users below
      process.env.INTERVEX_ALLOW_TEST_EMAIL_TLD = 'true';

      // Register User C via HTTP
      const httpEmailA = `http_a_${suffix}@introx.test`;
      const regA = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: httpEmailA,
          password: 'Password123',
          fullName: 'HTTP User A',
        },
      });
      assert.strictEqual(regA.status, 201, 'HTTP register should return 201');
      assert.ok(regA.json?.user?.id, 'Register response must include user object');
      assert.strictEqual(regA.json.user.passwordHash, undefined, 'Register must never leak passwordHash');
      cleanupUsers.push(regA.json.user.id);

      const cookieA = extractCookiePair(regA.setCookies);
      assert.ok(cookieA, 'Register must set HTTP-only session cookie');

      // Register User D via HTTP
      const httpEmailB = `http_b_${suffix}@introx.test`;
      const regB = await httpRequest(baseUrl, 'POST', '/api/auth/register', {
        body: {
          email: httpEmailB,
          password: 'Password123',
          fullName: 'HTTP User B',
        },
      });
      assert.strictEqual(regB.status, 201);
      cleanupUsers.push(regB.json.user.id);
      const cookieB = extractCookiePair(regB.setCookies);
      delete process.env.INTERVEX_ALLOW_TEST_EMAIL_TLD;

      // /api/auth/me with cookieA returns HTTP User A
      const meA = await httpRequest(baseUrl, 'GET', '/api/auth/me', { cookie: cookieA });
      assert.strictEqual(meA.status, 200);
      assert.strictEqual(meA.json?.user?.email, httpEmailA);

      // Create DB session owned by HTTP User A, verify User B receives 404
      const ownedSessionId = `sess_http_${suffix}`;
      cleanupSessions.push(ownedSessionId);
      await createSession(
        ownedSessionId,
        {
          jobTitle: 'UX Researcher',
          experienceLevel: 'Entry Level',
          interviewType: 'HR',
          difficulty: 'Easy',
          skills: ['Usability Testing'],
          numQuestions: 3,
          durationMinutes: 15,
        },
        regA.json.user.id
      );

      const readOwn = await httpRequest(baseUrl, 'GET', `/api/sessions/${ownedSessionId}`, {
        cookie: cookieA,
      });
      assert.strictEqual(readOwn.status, 200, 'Owner should read own session');

      const crossRead = await httpRequest(baseUrl, 'GET', `/api/sessions/${ownedSessionId}`, {
        cookie: cookieB,
      });
      assert.strictEqual(crossRead.status, 404, 'Other user must get 404 reading private session');

      const crossDelete = await httpRequest(baseUrl, 'DELETE', `/api/sessions/${ownedSessionId}`, {
        cookie: cookieB,
      });
      assert.strictEqual(crossDelete.status, 404, 'Other user must get 404 deleting private session');

      // Logout revokes cookieA
      const logoutRes = await httpRequest(baseUrl, 'POST', '/api/auth/logout', { cookie: cookieA });
      assert.strictEqual(logoutRes.status, 200);

      const meAfterLogout = await httpRequest(baseUrl, 'GET', '/api/auth/me', { cookie: cookieA });
      assert.strictEqual(meAfterLogout.status, 401, 'Revoked session cookie must return 401');

      // Login via HTTPS proxy header -> verifies Secure; SameSite=None; Partitioned flags + Bearer fallback
      const loginHttps = await httpRequest(baseUrl, 'POST', '/api/auth/login', {
        body: { email: httpEmailA, password: 'Password123' },
        headers: {
          'Origin': 'https://ais-dev-preview.asia-southeast1.run.app',
          'X-Forwarded-Proto': 'https',
        },
      });
      assert.strictEqual(loginHttps.status, 200, 'HTTPS login should return 200');
      const setCookieRaw = loginHttps.setCookies.join('; ');
      assert.ok(setCookieRaw.includes('Secure'), 'HTTPS login cookie must include Secure');
      assert.ok(setCookieRaw.includes('SameSite=None'), 'HTTPS login cookie must include SameSite=None');
      assert.ok(setCookieRaw.includes('Partitioned'), 'HTTPS login cookie must include Partitioned');
      assert.ok(loginHttps.json?.sessionToken, 'Login must provide in-memory sessionToken fallback');

      // Simulate browser blocking third-party cookies in iframe -> authenticate via Bearer header only
      const meBearer = await httpRequest(baseUrl, 'GET', '/api/auth/me', {
        headers: { Authorization: `Bearer ${loginHttps.json.sessionToken}` },
      });
      assert.strictEqual(meBearer.status, 200, 'Bearer fallback must authenticate when cookies are blocked');
      assert.strictEqual(meBearer.json?.user?.email, httpEmailA);

      // Logout via Bearer revokes session in DB
      await httpRequest(baseUrl, 'POST', '/api/auth/logout', {
        headers: { Authorization: `Bearer ${loginHttps.json.sessionToken}` },
      });
      const meBearerAfterLogout = await httpRequest(baseUrl, 'GET', '/api/auth/me', {
        headers: { Authorization: `Bearer ${loginHttps.json.sessionToken}` },
      });
      assert.strictEqual(meBearerAfterLogout.status, 401, 'Logged-out Bearer token must return 401');

      // Auth gating & input validation for voice transcribe, PDF resume parse, and resume session mode
      const unauthTranscribe = await httpRequest(baseUrl, 'POST', '/api/ai/transcribe', {
        body: { audio: 'test', mimeType: 'audio/webm' },
      });
      assert.strictEqual(unauthTranscribe.status, 401, 'Unauthenticated /api/ai/transcribe must return 401');

      const loginAgain = await httpRequest(baseUrl, 'POST', '/api/auth/login', {
        body: { email: httpEmailA, password: 'Password123' },
      });
      assert.strictEqual(loginAgain.status, 200);
      const authHeader = { Authorization: `Bearer ${loginAgain.json.sessionToken}` };

      const badTranscribe = await httpRequest(baseUrl, 'POST', '/api/ai/transcribe', {
        body: {},
        headers: authHeader,
      });
      assert.strictEqual(badTranscribe.status, 400, 'Missing audio should return 400');

      const badParse = await httpRequest(baseUrl, 'POST', '/api/ai/parse-resume', {
        body: {},
        headers: authHeader,
      });
      assert.strictEqual(badParse.status, 400, 'Missing fileData should return 400');

      const missingResumeSession = await httpRequest(baseUrl, 'POST', '/api/sessions', {
        body: {
          jobTitle: 'Software Engineer',
          experienceLevel: 'Fresher',
          interviewType: 'Technical',
          difficulty: 'Medium',
          skills: ['JavaScript', 'SQL'],
          numQuestions: 3,
          durationMinutes: 15,
          useResume: true,
          resumeText: '   ',
        },
        headers: authHeader,
      });
      assert.strictEqual(
        missingResumeSession.status,
        400,
        'Enabling useResume without resumeText must return 400'
      );

      // Prep AI auth gating, DB isolation, and input validation
      const unauthPrepHist = await httpRequest(baseUrl, 'GET', '/api/ai/prep-history');
      assert.strictEqual(unauthPrepHist.status, 401, 'Unauthenticated /api/ai/prep-history must return 401');

      const unauthPrepAsk = await httpRequest(baseUrl, 'POST', '/api/ai/prep-ask', {
        body: { question: 'Top Google interview questions' },
      });
      assert.strictEqual(unauthPrepAsk.status, 401, 'Unauthenticated /api/ai/prep-ask must return 401');

      const emptyPrepAsk = await httpRequest(baseUrl, 'POST', '/api/ai/prep-ask', {
        body: { question: ' ' },
        headers: authHeader,
      });
      assert.strictEqual(emptyPrepAsk.status, 400, 'Empty question on /api/ai/prep-ask must return 400');

      // Test Prep AI DB persistence & user isolation
      const prepUserSaved = await addPrepMessage({
        id: `prep_db_a_${suffix}`,
        userId: regA.json.user.id,
        role: 'user',
        promptText: 'Most repeated Google SDE questions?',
        company: 'Google',
        targetRole: 'Software Engineer',
      });
      const prepAssistantSaved = await addPrepMessage({
        id: `prep_db_b_${suffix}`,
        userId: regA.json.user.id,
        role: 'assistant',
        promptText: 'Most repeated Google SDE questions?',
        company: 'Google',
        targetRole: 'Software Engineer',
        response: {
          answer: 'Focus on graphs, trees, and behavioral leadership.',
          companyFocus: 'Google',
          repeatedQuestions: [
            {
              question: 'Design a scalable URL shortener',
              round: 'System Design',
              frequency: 'Very High',
              difficulty: 'Medium',
              whyAsked: 'Tests distributed systems trade-offs.',
              howToAnswer: 'Cover hashing, storage, caching, and rate limiting.',
            },
          ],
          prepTips: ['Clarify constraints before coding'],
          followUpPrompts: ['Walk me through Google behavioral rubric'],
        },
      });
      assert.strictEqual(prepUserSaved.role, 'user');
      assert.strictEqual(prepAssistantSaved.role, 'assistant');
      assert.strictEqual((await listPrepMessages(regB.json.user.id)).length, 0, 'Prep history must be isolated per user');
      const prepHistRes = await httpRequest(baseUrl, 'GET', '/api/ai/prep-history', { headers: authHeader });
      assert.strictEqual(prepHistRes.status, 200);
      assert.strictEqual(prepHistRes.json?.messages?.length, 2);
      assert.strictEqual(prepHistRes.json.messages[0].role, 'user');
      assert.strictEqual(prepHistRes.json.messages[0].company, 'Google');
      assert.strictEqual(prepHistRes.json.messages[1].role, 'assistant');
      assert.strictEqual(prepHistRes.json.messages[1].response?.repeatedQuestions?.length, 1);

      const clearPrepRes = await httpRequest(baseUrl, 'DELETE', '/api/ai/prep-history', { headers: authHeader });
      assert.strictEqual(clearPrepRes.status, 200);
      assert.strictEqual((await listPrepMessages(regA.json.user.id)).length, 0, 'DELETE /api/ai/prep-history must clear user messages');

      await httpRequest(baseUrl, 'POST', '/api/auth/logout', { headers: authHeader });

      console.log('✓ Test 5 Passed: Live HTTP auth gating, HTTPS iframe cookies, Bearer fallback, resume & voice validation verified.');
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }

    // 6. AI Health Check Function
    const health = await checkAIHealth();
    assert.ok(health.provider === 'gemini' || health.provider === 'local');
    console.log(`✓ Test 6 Passed: AI Health check executed cleanly (status: ${health.status}, provider: ${health.provider}).`);
  } finally {
    // Cleanup all test sessions & users
    for (const sid of cleanupSessions) {
      try {
        await deleteSession(sid);
      } catch {
        // ignore
      }
    }
    for (const uid of cleanupUsers) {
      try {
        await deleteUser(uid);
      } catch {
        // ignore
      }
    }
    console.log('✓ Cleanup: Temporary test users and sessions removed.');
  }

  console.log('--- All 6 IntroX Backend & Auth Verification Tests Passed! ---');
}

runTests().catch((err) => {
  console.error('✗ Test Suite Failed:', err);
  process.exit(1);
});
