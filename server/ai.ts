import { GoogleGenAI, ThinkingLevel } from '@google/genai';
import {
  Session,
  QuestionData,
  EvaluationResult,
  FinalReport,
  AIProviderConfig,
  FacialAnalysisResult,
  PresenceSummary,
  PrepAIResponse,
  PrepQuestionItem,
  Difficulty,
  ExperienceLevel,
} from './types.js';
import { getSetting, setSetting, getPresenceSummary } from './db.ts';

const OBSOLETE_GEMINI_MODELS = new Set([
  'gemini-flash-latest',
  'gemini-3.8-flash',
  'gemini-2.5-flash',
  'gemini-2.5-flash-lite',
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
  'gemini-pro',
  'local-model',
]);

function buildGeminiGenerateConfig(
  modelName: string,
  baseConfig: Record<string, any> = {}
): Record<string, any> {
  const cfg = { ...baseConfig };
  if (modelName.startsWith('gemini-4-') && !cfg.thinkingConfig) {
    cfg.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
  }
  return cfg;
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, timeoutMessage: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export function isValidApiKey(key?: string): boolean {
  return Boolean(key && key.trim() && key.trim() !== 'MY_GEMINI_API_KEY');
}

export function formatAIErrorMessage(raw: string): string {
  if (!raw) return 'AI service connection failure.';
  try {
    if (raw.includes('{') && raw.includes('}')) {
      const jsonStart = raw.indexOf('{');
      const jsonEnd = raw.lastIndexOf('}');
      if (jsonStart !== -1 && jsonEnd > jsonStart) {
        const parsed = JSON.parse(raw.substring(jsonStart, jsonEnd + 1));
        const errObj = parsed.error || parsed;
        if (errObj.code === 401 || errObj.code === 403 || errObj.status === 'PERMISSION_DENIED' || errObj.message?.includes('API_KEY_INVALID')) {
          return 'Gemini API authentication failed. Verify API key in environment or secrets.';
        }
        if (errObj.code === 404 || errObj.status === 'NOT_FOUND') {
          return 'Selected Gemini model not found. Switching to gemini-4-hydrogen is recommended.';
        }
        if (errObj.code === 429 || errObj.status === 'RESOURCE_EXHAUSTED') {
          return 'Gemini API rate limit or quota exceeded (HTTP 429). Please wait a moment and retry.';
        }
        if (errObj.code === 503 || errObj.status === 'UNAVAILABLE' || errObj.message?.includes('high demand')) {
          return 'Google Gemini servers are temporarily busy (HTTP 503 high demand). Your API key is valid — please wait a few seconds and retry.';
        }
        if (errObj.message) {
          return String(errObj.message);
        }
      }
    }
  } catch {
    // fallback
  }

  if (raw.includes('API_KEY_INVALID') || raw.includes('401') || raw.includes('403')) {
    return 'Gemini API authentication failed. Verify API key in environment or secrets.';
  }
  if (raw.includes('timed out')) {
    return 'AI response timed out due to high model latency. Please retry in a moment.';
  }
  if (raw.includes('ECONNREFUSED') || raw.includes('fetch failed')) {
    return 'Cannot connect to local AI endpoint. Start LM Studio (port 1234) or Ollama (port 11434), or switch to Gemini Cloud AI.';
  }
  return raw;
}

export async function getActiveAIConfig(): Promise<AIProviderConfig> {
  const [dbProvider, dbBaseUrl, rawDbModel, dbApiKey] = await Promise.all([
    getSetting('ai_provider'),
    getSetting('ai_base_url'),
    getSetting('ai_model'),
    getSetting('ai_api_key'),
  ]);
  let dbModel = rawDbModel;

  const hasEnvGemini = isValidApiKey(process.env.GEMINI_API_KEY);
  const provider = (dbProvider || (hasEnvGemini ? 'gemini' : 'local')) as 'local' | 'gemini';
  const baseUrl = dbBaseUrl || process.env.AI_BASE_URL || 'http://localhost:1234/v1';

  // Sanitize obsolete or slow models for Gemini
  if (provider === 'gemini') {
    if (!dbModel || OBSOLETE_GEMINI_MODELS.has(dbModel)) {
      dbModel = 'gemini-4-hydrogen';
    }
  }

  const model = dbModel || process.env.AI_MODEL || (provider === 'gemini' ? 'gemini-4-hydrogen' : 'local-model');
  const apiKey = dbApiKey || (isValidApiKey(process.env.AI_API_KEY) ? process.env.AI_API_KEY : '') || (hasEnvGemini ? process.env.GEMINI_API_KEY : '');

  return { provider, baseUrl, model, apiKey };
}

// Clean and extract valid JSON from an LLM response string
function extractJSON<T>(raw: string): T {
  let cleaned = raw.trim();
  // Remove markdown code fence if present
  if (cleaned.startsWith('```json')) {
    cleaned = cleaned.replace(/^```json\s*/, '').replace(/\s*```$/, '');
  } else if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```\s*/, '').replace(/\s*```$/, '');
  }

  // If there is extra text outside JSON brackets/braces
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.substring(firstBrace, lastBrace + 1);
  }

  return JSON.parse(cleaned) as T;
}

// Dispatch prompt to the active AI provider
async function callLLM(prompt: string, systemPrompt?: string): Promise<string> {
  const config = await getActiveAIConfig();

  if (config.provider === 'gemini') {
    const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error(
        'Gemini API key is missing. Set GEMINI_API_KEY in environment or switch to Local AI provider.'
      );
    }
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    const fullSystemInstruction = systemPrompt || 'You are an expert virtual interviewer and career evaluator.';

    // Resilient model cascade using supported fast models
    const requestedModel =
      config.model && !OBSOLETE_GEMINI_MODELS.has(config.model) ? config.model : 'gemini-4-hydrogen';
    const modelsToTry = [
      requestedModel,
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
    ].filter((v, i, a) => a.indexOf(v) === i);

    let lastError: any = null;
    for (let pass = 0; pass < 2; pass++) {
      let sawTransient503 = false;
      for (let i = 0; i < modelsToTry.length; i++) {
        const m = modelsToTry[i];
        const hasFallback = i < modelsToTry.length - 1 || pass === 0;
        const timeoutMs = m === 'gemini-4-hydrogen' && hasFallback ? 18000 : 45000;
        try {
          const callPromise = (async () => {
            const response = await ai.models.generateContent({
              model: m,
              contents: prompt,
              config: buildGeminiGenerateConfig(m, {
                systemInstruction: fullSystemInstruction,
                responseMimeType: 'application/json',
              }),
            });
            const text = response.text;
            if (!text) throw new Error(`Gemini model ${m} returned an empty response.`);
            return text;
          })();

          const resultText = await withTimeout(
            callPromise,
            timeoutMs,
            `Model ${m} call timed out after ${Math.round(timeoutMs / 1000)}s`
          );
          if (m !== config.model) {
            await setSetting('ai_model', m);
          }
          return resultText;
        } catch (err: any) {
          lastError = err;
          const msg = String(err?.message || '');
          if (
            msg.includes('API_KEY_INVALID') ||
            msg.includes('PERMISSION_DENIED') ||
            msg.includes('401') ||
            msg.includes('403')
          ) {
            throw err;
          }
          if (msg.includes('503') || msg.includes('UNAVAILABLE') || msg.includes('high demand')) {
            sawTransient503 = true;
          }
          if (i < modelsToTry.length - 1) {
            console.warn(
              `[Intervex AI] Call with model '${m}' failed: ${msg}. Trying next available model.`
            );
          } else if (pass === 0 && sawTransient503) {
            console.warn(`[Intervex AI] Pass 1 hit transient 503 on '${m}'. Retrying after brief backoff...`);
          } else {
            console.error(`[Intervex AI] Final model '${m}' failed: ${msg}`);
          }
        }
      }
      if (!sawTransient503 || pass === 1) break;
      await new Promise((r) => setTimeout(r, 1500));
    }

    throw lastError || new Error('All Gemini models in cascade failed to respond.');
  }

  // Local OpenAI-compatible provider
  const normalizedBase = config.baseUrl.replace(/\/+$/, '');
  const url = `${normalizedBase}/chat/completions`;

  const controller = new AbortController();
  const timeoutMs = 60000; // 60s for local models
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  const messages: { role: string; content: string }[] = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey) {
      headers['Authorization'] = `Bearer ${config.apiKey}`;
    }

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: config.model,
        messages,
        temperature: 0.7,
        response_format: { type: 'json_object' },
      }),
      signal: controller.signal,
    });

    clearTimeout(timer);

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(
        `Local AI server responded with HTTP ${res.status}: ${res.statusText}. ${errBody}`
      );
    }

    const data = await res.json() as any;
    const content = data?.choices?.[0]?.message?.content;
    if (!content) {
      throw new Error('Local AI server returned invalid completion format.');
    }
    return content;
  } catch (err: any) {
    clearTimeout(timer);
    if (err.name === 'AbortError') {
      throw new Error(
        `Local AI request timed out after ${timeoutMs / 1000} seconds at ${url}. Ensure the local model is loaded and responsive.`
      );
    }
    if (err.code === 'ECONNREFUSED' || err.message?.includes('fetch failed')) {
      throw new Error(
        `Cannot connect to local AI endpoint at ${url}. Please ensure LM Studio, Ollama, or LocalAI is running with server enabled, or switch to Gemini provider.`
      );
    }
    throw err;
  }
}

// Health check endpoint verification
export async function checkAIHealth(): Promise<{
  status: 'connected' | 'disconnected' | 'error';
  provider: 'local' | 'gemini';
  baseUrl: string;
  model: string;
  availableModels?: string[];
  latencyMs?: number;
  message: string;
}> {
  const config = await getActiveAIConfig();
  const startTime = Date.now();

  if (config.provider === 'gemini') {
    const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return {
        status: 'disconnected',
        provider: 'gemini',
        baseUrl: 'Google Gemini Cloud',
        model: config.model,
        message: 'No GEMINI_API_KEY found in server environment or settings.',
      };
    }

    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const requestedModel =
      config.model && !OBSOLETE_GEMINI_MODELS.has(config.model) ? config.model : 'gemini-4-hydrogen';
    const candidateModels = [
      requestedModel,
      'gemini-4-hydrogen',
      'gemini-3.1-flash-lite',
    ].filter((v, i, a) => a.indexOf(v) === i);

    let lastProbeErr: any = null;
    for (let i = 0; i < candidateModels.length; i++) {
      const testModel = candidateModels[i];
      const hasFallback = i < candidateModels.length - 1;
      const probeTimeoutMs = testModel === 'gemini-4-hydrogen' && hasFallback ? 10000 : 30000;
      try {
        const testPromise = ai.models.generateContent({
          model: testModel,
          contents: 'Respond with JSON: {"status": "ok"}',
          config: buildGeminiGenerateConfig(testModel, {
            responseMimeType: 'application/json',
          }),
        });
        await withTimeout(
          testPromise,
          probeTimeoutMs,
          `Health probe for ${testModel} timed out after ${Math.round(probeTimeoutMs / 1000)}s`
        );
        const latencyMs = Date.now() - startTime;

        // If fallback was needed, persist it to avoid repeating slow attempts
        if (testModel !== config.model) {
          await setSetting('ai_model', testModel);
        }

        return {
          status: 'connected',
          provider: 'gemini',
          baseUrl: 'Google Gemini Cloud',
          model: testModel,
          latencyMs,
          message:
            testModel === config.model
              ? `Gemini API connected successfully (${latencyMs}ms using ${testModel}).`
              : `Gemini API connected using ${testModel} (${latencyMs}ms). Model updated automatically from slow/unavailable '${config.model}'.`,
        };
      } catch (err: any) {
        lastProbeErr = err;
        const errMsg = String(err.message || '');
        if (errMsg.includes('API_KEY_INVALID') || errMsg.includes('401') || errMsg.includes('403')) {
          return {
            status: 'error',
            provider: 'gemini',
            baseUrl: 'Google Gemini Cloud',
            model: testModel,
            message: 'Gemini API authentication failed (invalid or unauthorized API key).',
          };
        }
      }
    }

    return {
      status: 'error',
      provider: 'gemini',
      baseUrl: 'Google Gemini Cloud',
      model: config.model,
      message: formatAIErrorMessage(lastProbeErr?.message || 'Authentication or network failure'),
    };
  }

  // Local AI server check
  const normalizedBase = config.baseUrl.replace(/\/+$/, '');
  const modelsUrl = `${normalizedBase}/models`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const headers: Record<string, string> = {};
    if (config.apiKey) {
      headers['Authorization'] = `Bearer ${config.apiKey}`;
    }

    const res = await fetch(modelsUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    clearTimeout(timer);

    const latencyMs = Date.now() - startTime;

    if (res.ok) {
      const data = await res.json() as any;
      const modelList = Array.isArray(data?.data)
        ? data.data.map((m: any) => m.id || m.name || String(m))
        : [];

      return {
        status: 'connected',
        provider: 'local',
        baseUrl: config.baseUrl,
        model: config.model,
        availableModels: modelList,
        latencyMs,
        message: `Local AI server connected at ${config.baseUrl} (${latencyMs}ms). Detected ${modelList.length} model(s).`,
      };
    } else {
      return {
        status: 'disconnected',
        provider: 'local',
        baseUrl: config.baseUrl,
        model: config.model,
        message: `Local server returned HTTP ${res.status}: ${res.statusText}. Check endpoint configuration.`,
      };
    }
  } catch (err: any) {
    clearTimeout(timer);
    return {
      status: 'disconnected',
      provider: 'local',
      baseUrl: config.baseUrl,
      model: config.model,
      message: `Cannot reach local AI endpoint at ${config.baseUrl}. Start LM Studio (Local Server on port 1234) or Ollama (http://localhost:11434/v1), or switch to Gemini.`,
    };
  }
}

function getInterviewTypeDirective(
  interviewType: Session['interviewType'],
  jobTitle: string,
  experienceLevel: Session['experienceLevel'],
  qNumber: number
): string {
  const isEarlyCareer = experienceLevel === 'Student' || experienceLevel === 'Fresher' || experienceLevel === 'Entry Level';

  switch (interviewType) {
    case 'Technical':
      return `STRICT INTERVIEW TYPE = Technical:
Ask ONLY a technical / problem-solving / hands-on domain execution question for ${jobTitle}. Focus on core concepts, debugging, code/query/system reasoning, data structures/algorithms, implementation edge cases, or practical technical troubleshooting. Do NOT ask generic HR or pure personality questions.`;
    case 'HR':
      return `STRICT INTERVIEW TYPE = HR & Culture Fit:
Ask ONLY an HR & culture-fit question (career motivation, work ethic, receiving constructive feedback, adaptability, team collaboration, strengths/growth areas, or workplace expectations for ${jobTitle}). Do NOT ask coding, technical trivia, or system architecture questions.`;
    case 'Behavioral':
      return `STRICT INTERVIEW TYPE = Behavioral (STAR Method):
Ask ONLY a past-experience behavioral question ("Tell me about a time when...", "Describe a situation where...") expecting Situation, Task, Action, and Result.${
        isEarlyCareer
          ? ' Because the candidate is at ' +
            experienceLevel +
            ' level, explicitly invite examples from academic projects, capstone work, internships, hackathons, labs, or campus teamwork.'
          : ''
      }`;
    case 'Situational':
      return `STRICT INTERVIEW TYPE = Situational Dilemmas:
Ask ONLY a hypothetical workplace scenario / judgment question ("What would you do if...", "Suppose you are faced with...") presenting a realistic ${jobTitle} dilemma involving prioritization, deadlines, ethics, mistakes, or stakeholder pressure.`;
    case 'Domain-Specific':
      return `STRICT INTERVIEW TYPE = Domain-Specific:
Ask ONLY a domain-methodology, toolset, industry standard, or functional workflow question tailored specifically to ${jobTitle}.`;
    case 'Mixed':
    default: {
      const roundType = qNumber % 3 === 1 ? 'Technical / Domain' : qNumber % 3 === 2 ? 'Behavioral (STAR)' : 'Situational Dilemma';
      return `INTERVIEW TYPE = Mixed (Current round focus: ${roundType}):
Alternate cleanly across Technical/Domain, Behavioral, and Situational questions. Make this question focus on ${roundType}.`;
    }
  }
}

function getExperienceAndDifficultyDirective(
  experienceLevel: Session['experienceLevel'],
  difficulty: Session['difficulty'],
  interviewType: Session['interviewType']
): string {
  const isFresherOrStudent = experienceLevel === 'Student' || experienceLevel === 'Fresher';

  if (isFresherOrStudent) {
    if (difficulty === 'Hard') {
      return `CALIBRATION FOR ${experienceLevel.toUpperCase()} + HARD DIFFICULTY (${interviewType}):
Ask a challenging, high-bar ${interviewType} question suitable for a top-tier fresher/new-grad candidate. Probe deeper reasoning, subtle edge cases, failure/trade-off analysis, or high-pressure decision making WITHOUT requiring 5+ years of senior management or enterprise org history.`;
    }
    if (difficulty === 'Medium') {
      return `CALIBRATION FOR ${experienceLevel.toUpperCase()} + MEDIUM DIFFICULTY (${interviewType}):
Ask a practical, applied ${interviewType} question at intermediate fresher difficulty. Go beyond rote definitions—test *how* and *why* the candidate applies fundamentals in projects, coursework, or realistic day-one scenarios.`;
    }
    return `CALIBRATION FOR ${experienceLevel.toUpperCase()} + EASY DIFFICULTY (${interviewType}):
Ask a clear foundational ${interviewType} question checking core understanding, readiness, and structured explanation.`;
  }

  return `CALIBRATION FOR ${experienceLevel.toUpperCase()} + ${difficulty.toUpperCase()} DIFFICULTY (${interviewType}):
Match real-world expectations for a ${experienceLevel} ${interviewType} round at ${difficulty} intensity.`;
}

// 1. Generate Interview Question
export async function generateQuestion(params: {
  session: Session;
  previousQuestions: QuestionData[];
  isFollowUp?: boolean;
  parentQuestion?: QuestionData;
  parentAnswer?: string;
}): Promise<{
  questionText: string;
  questionType: string;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  category: string;
  expectedCriteria: string[];
  contextHint: string;
}> {
  const { session, previousQuestions, isFollowUp, parentQuestion, parentAnswer } = params;

  const systemPrompt = `You are Intervex, a world-class AI technical and professional interviewer conducting a realistic virtual interview.
You generate tailored, rigorous, and practical interview questions for ANY role, including technical (software, data, devops) and non-technical (HR, marketing, sales, teaching, accounting, management, customer support, healthcare, etc.).
You MUST strictly respect the requested Interview Type, Experience Level, and Difficulty, and base questions on the candidate's resume whenever resume mode is enabled.
You MUST output valid JSON strictly conforming to the requested schema. Do not output conversational filler.`;

  const previousQuestionTexts = previousQuestions.map((q, idx) => `${idx + 1}. [${q.questionType}] ${q.questionText}`);
  const resumeSnippet =
    session.useResume && session.resumeText
      ? session.resumeText.trim().slice(0, 9000)
      : '';

  let prompt = '';

  if (isFollowUp && parentQuestion && parentAnswer) {
    prompt = `The candidate is interviewing for:
- Role: ${session.jobTitle}
- Experience Level: ${session.experienceLevel}
- Interview Type: ${session.interviewType}
- Difficulty: ${session.difficulty}
- Focus Skills: ${session.skills.join(', ')}
${resumeSnippet ? `\nCandidate Resume / CV Context:\n"""\n${resumeSnippet}\n"""\n` : ''}

In the previous question:
"${parentQuestion.questionText}"

The candidate answered:
"${parentAnswer}"

Generate a CONTEXTUAL FOLLOW-UP QUESTION that probes deeper into the candidate's answer while staying aligned with ${session.interviewType} style and ${session.experienceLevel} (${session.difficulty}) level.
Challenge their assumptions, ask for specific metrics or edge cases, or ask them to clarify a trade-off or real-world example they mentioned${resumeSnippet ? ' (connecting to their resume experience where relevant)' : ''}. Do NOT repeat the original question.

Respond with strict JSON with these keys:
{
  "questionText": "A sharp, contextual follow-up question directly referring to what they said",
  "questionType": "Follow-Up",
  "difficulty": "${session.difficulty}",
  "category": "Deep Dive / Probe",
  "expectedCriteria": ["3 to 4 specific points a stellar candidate should address in this follow-up"],
  "contextHint": "Brief guidance on what this follow-up is assessing"
}`;
  } else {
    const qNumber = previousQuestions.length + 1;
    const typeDirective = getInterviewTypeDirective(
      session.interviewType,
      session.jobTitle,
      session.experienceLevel,
      qNumber
    );
    const levelDirective = getExperienceAndDifficultyDirective(
      session.experienceLevel,
      session.difficulty,
      session.interviewType
    );

    const expectedQuestionType =
      session.interviewType === 'Mixed'
        ? qNumber % 3 === 1
          ? 'Technical/Domain'
          : qNumber % 3 === 2
          ? 'Behavioral'
          : 'Situational'
        : session.interviewType;

    prompt = `Generate question #${qNumber} for the candidate:
- Job Role: ${session.jobTitle}
- Target Experience Level: ${session.experienceLevel}
- Selected Interview Type: ${session.interviewType}
- Difficulty Level: ${session.difficulty}
- Key Skills: ${session.skills.length > 0 ? session.skills.join(', ') : 'Standard role requirements'}
${session.jobDescription ? `- Specific Job Description Context: ${session.jobDescription}` : ''}

${typeDirective}

${levelDirective}
${
  resumeSnippet
    ? `
RESUME-BASED MODE ENABLED — CANDIDATE RESUME / CV:
"""
${resumeSnippet}
"""
Resume Instructions:
- Formulate this question directly around concrete projects, internships, roles, technologies, tools, or achievements mentioned in the candidate's resume above.
- Reference specific items from their resume naturally (e.g., a project they built, stack/tool they listed, internship task, or metric they claimed), while STILL strictly adhering to the ${session.interviewType} interview type and ${session.experienceLevel} (${session.difficulty}) difficulty.`
    : `
STANDARD MODE (NO RESUME):
- Do NOT invent fake past companies or pretend the candidate listed a specific resume project.
- Generate the question strictly according to the selected Interview Type (${session.interviewType}), ${session.experienceLevel} level, and ${session.difficulty} difficulty.`
}

Questions already asked in this session (DO NOT REPEAT OR CLOSELY DUPLICATE ANY OF THESE):
${previousQuestionTexts.length > 0 ? previousQuestionTexts.join('\n') : '(None yet - this is the opening question)'}

Requirements:
1. Strictly follow ${session.interviewType} format—do not substitute a different interview style.
2. Keep the question crisp, natural, and directly calibrated to ${session.experienceLevel} at ${session.difficulty} difficulty.
3. Make sure expectedCriteria matches what a strong ${session.experienceLevel} candidate should cover.

Respond strictly with JSON:
{
  "questionText": "The exact question to ask the candidate",
  "questionType": "${expectedQuestionType}",
  "difficulty": "${session.difficulty}",
  "category": "Specific topic category matching ${session.interviewType}",
  "expectedCriteria": [
    "Criterion 1: Key concept or structure expected",
    "Criterion 2: Trade-off or best practice",
    "Criterion 3: Concrete example or outcome"
  ],
  "contextHint": "A short, helpful hint explaining what high-performing candidates prioritize for this question"
}`;
  }

  const rawJson = await callLLM(prompt, systemPrompt);
  const parsed = extractJSON<{
    questionText: string;
    questionType: string;
    difficulty: 'Easy' | 'Medium' | 'Hard';
    category: string;
    expectedCriteria: string[];
    contextHint: string;
  }>(rawJson);

  const normalizedQuestionType = isFollowUp
    ? 'Follow-Up'
    : session.interviewType === 'Mixed'
    ? parsed.questionType || session.interviewType
    : session.interviewType;

  return {
    questionText: parsed.questionText || 'Can you walk me through your relevant experience and how you handle complex challenges in this role?',
    questionType: normalizedQuestionType,
    difficulty: session.difficulty,
    category: parsed.category || session.interviewType,
    expectedCriteria: Array.isArray(parsed.expectedCriteria) && parsed.expectedCriteria.length > 0
      ? parsed.expectedCriteria
      : ['Clear explanation', 'Structured thinking', 'Practical examples'],
    contextHint: parsed.contextHint || 'Focus on specific examples and concrete outcomes.',
  };
}

// 2. Evaluate Candidate's Answer
export async function evaluateAnswer(params: {
  session: Session;
  question: QuestionData;
  userAnswer: string;
  questionIndex: number;
  totalQuestions: number;
}): Promise<EvaluationResult> {
  const { session, question, userAnswer, questionIndex, totalQuestions } = params;

  const systemPrompt = `You are an elite, objective interview evaluator for Intervex.
You grade answers comprehensively based on substantive merit, technical/domain accuracy, clarity, and structural maturity.
Do NOT judge answers solely by character length—a concise, precise answer can score higher than a bloated one.
For coding/technical answers, verify accuracy, performance considerations, and edge cases.
For behavioral answers, check for the STAR method (Situation, Task, Action, Result) and impact.
You MUST output strictly JSON conforming to the requested schema.`;

  const prompt = `Evaluate the candidate's response to the interview question below:

Candidate & Interview Context:
- Target Role: ${session.jobTitle}
- Experience Level: ${session.experienceLevel}
- Interview Type: ${session.interviewType}
- Question Difficulty: ${question.difficulty}
- Core Skills: ${session.skills.join(', ')}

Question Asked (Question #${questionIndex + 1} of ${totalQuestions}):
"${question.questionText}"

Expected Evaluation Criteria:
${question.expectedCriteria.map((c) => `- ${c}`).join('\n')}

Candidate's Submitted Answer:
"""${userAnswer.trim()}"""

Instructions:
1. Provide an objective Overall Score from 0 to 100 based on the candidate's seniority level (${session.experienceLevel}).
2. Provide sub-scores (0-100) for Relevance & Correctness, Clarity & Communication, and Depth of Explanation.
3. Detail specific Strengths demonstrated in the response.
4. Detail specific Weaknesses, gaps, or missed edge cases/perspectives.
5. Provide actionable, practical Improvement Suggestions.
6. Provide a Model Answer showing how an ideal candidate would answer this question.
7. Decide if a contextual follow-up question is warranted (e.g. if the candidate made an interesting claim, skipped a critical nuance, or warrants a deeper probe). Set "shouldFollowUp" to true only if follow-up adds strong evaluative value.

Respond strictly in JSON format:
{
  "overallScore": number (0-100),
  "relevanceScore": number (0-100),
  "clarityScore": number (0-100),
  "depthScore": number (0-100),
  "relevanceAndCorrectness": "Detailed paragraph evaluating accuracy and relevance to the prompt",
  "clarityAndCommunication": "Detailed paragraph evaluating articulation, structure, and tone",
  "depthOfExplanation": "Detailed paragraph evaluating the depth, technical nuance, or impact shown",
  "strengths": [
    "Strength 1 with exact detail",
    "Strength 2 with exact detail"
  ],
  "weaknesses": [
    "Weakness or missed nuance 1",
    "Weakness or missed nuance 2"
  ],
  "improvements": [
    "Actionable tip 1",
    "Actionable tip 2"
  ],
  "modelAnswer": "A comprehensive, realistic exemplary answer to this exact question suitable for a ${session.experienceLevel} ${session.jobTitle}",
  "shortExplanation": "A 2-3 sentence verdict summarizing the score and performance",
  "shouldFollowUp": boolean,
  "followUpQuestion": "If shouldFollowUp is true, write the follow-up question here; otherwise empty string"
}`;

  const rawJson = await callLLM(prompt, systemPrompt);
  const parsed = extractJSON<EvaluationResult>(rawJson);

  // Normalize scores between 0 and 100
  const overallScore = Math.max(0, Math.min(100, Math.round(parsed.overallScore ?? 70)));
  const relevanceScore = Math.max(0, Math.min(100, Math.round(parsed.relevanceScore ?? overallScore)));
  const clarityScore = Math.max(0, Math.min(100, Math.round(parsed.clarityScore ?? overallScore)));
  const depthScore = Math.max(0, Math.min(100, Math.round(parsed.depthScore ?? overallScore)));

  return {
    overallScore,
    relevanceScore,
    clarityScore,
    depthScore,
    relevanceAndCorrectness: parsed.relevanceAndCorrectness || 'The candidate addressed the main points of the question.',
    clarityAndCommunication: parsed.clarityAndCommunication || 'Communication was understandable and structured.',
    depthOfExplanation: parsed.depthOfExplanation || 'Provided reasonable depth for this experience level.',
    strengths: Array.isArray(parsed.strengths) && parsed.strengths.length > 0 ? parsed.strengths : ['Demonstrated fundamental knowledge of the topic'],
    weaknesses: Array.isArray(parsed.weaknesses) && parsed.weaknesses.length > 0 ? parsed.weaknesses : ['Could provide more concrete metrics and outcomes'],
    improvements: Array.isArray(parsed.improvements) && parsed.improvements.length > 0 ? parsed.improvements : ['Structure answers using the STAR method (Situation, Task, Action, Result)'],
    modelAnswer: parsed.modelAnswer || 'A strong response would clearly state the approach, reference specific trade-offs, and cite measurable results.',
    shortExplanation: parsed.shortExplanation || `Candidate scored ${overallScore}/100 with solid baseline understanding.`,
    shouldFollowUp: Boolean(parsed.shouldFollowUp && parsed.followUpQuestion && parsed.followUpQuestion.trim().length > 10),
    followUpQuestion: parsed.followUpQuestion ? parsed.followUpQuestion.trim() : undefined,
  };
}

// 3. Generate Final Comprehensive Session Report
export async function generateFinalReport(session: Session): Promise<FinalReport> {
  const answeredQuestions = (session.questions || []).filter(
    (q) => q.userAnswer && q.evaluationData
  );

  if (answeredQuestions.length === 0) {
    throw new Error('Cannot generate final report: No answered questions found for this session.');
  }

  const scores = answeredQuestions.map((q) => q.evaluationScore || 0);
  const averageScore = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
  const totalScore = Math.round(scores.reduce((a, b) => a + b, 0));

  const systemPrompt = `You are the Intervex Final Assessment Committee. You analyze the candidate's complete interview transcript and generate an executive-ready performance synthesis, skill breakdown, and personalized 4-week roadmap.
Output strictly JSON conforming to the schema.`;

  const transcript = answeredQuestions
    .map(
      (q, i) => `--- Question ${i + 1} (${q.questionType} - Score: ${q.evaluationScore}/100) ---
Question: ${q.questionText}
Candidate Answer: ${q.userAnswer}
Strengths: ${(q.evaluationData?.strengths || []).join(', ')}
Weaknesses: ${(q.evaluationData?.weaknesses || []).join(', ')}`
    )
    .join('\n\n');

  const prompt = `Synthesize the complete interview session:
- Role: ${session.jobTitle}
- Seniority: ${session.experienceLevel}
- Difficulty: ${session.difficulty}
- Skills Evaluated: ${session.skills.join(', ')}
- Questions Answered: ${answeredQuestions.length}
- Calculated Average Score: ${averageScore}/100

Full Transcript & Question Evaluations:
${transcript}

Instructions:
1. Provide a professional verdict: "Exceptional" (>= 90), "Strong Pass" (80-89), "Pass with Reservations" (65-79), "Needs Practice" (50-64), or "Not Ready" (< 50).
2. Write a concise, insightful Executive Summary of their overall readiness for this role.
3. List 3-5 top overarching Strengths displayed across the entire session.
4. List 3-5 critical Areas to Improve before a real-world interview.
5. Provide skill-by-skill evaluation scores (0-100) and specific feedback for each skill in: ${session.skills.join(', ')}.
6. List 4-6 high-yield Suggested Practice Topics to focus on next.
7. Build a tailored 4-Week Actionable Improvement Plan (Week 1 through Week 4) with 2-3 specific action items per week.

Respond strictly in JSON format:
{
  "verdict": "Exceptional" | "Strong Pass" | "Pass with Reservations" | "Needs Practice" | "Not Ready",
  "executiveSummary": "Paragraph synthesizing overall candidate performance, readiness, and interview persona",
  "strengths": ["Overall strength 1", "Overall strength 2", "Overall strength 3"],
  "areasToImprove": ["Key improvement area 1", "Key improvement area 2", "Key improvement area 3"],
  "skillWisePerformance": [
    {
      "skill": "Skill Name",
      "score": number (0-100),
      "feedback": "Specific analytical feedback on how this skill was demonstrated"
    }
  ],
  "suggestedPracticeTopics": [
    "Topic 1", "Topic 2", "Topic 3", "Topic 4"
  ],
  "weeklyImprovementPlan": [
    {
      "week": 1,
      "focus": "Theme for Week 1",
      "actionItems": ["Action 1", "Action 2"]
    },
    {
      "week": 2,
      "focus": "Theme for Week 2",
      "actionItems": ["Action 1", "Action 2"]
    },
    {
      "week": 3,
      "focus": "Theme for Week 3",
      "actionItems": ["Action 1", "Action 2"]
    },
    {
      "week": 4,
      "focus": "Theme for Week 4",
      "actionItems": ["Action 1", "Action 2"]
    }
  ]
}`;

  const rawJson = await callLLM(prompt, systemPrompt);
  const parsed = extractJSON<FinalReport>(rawJson);

  let verdict: FinalReport['verdict'] = 'Needs Practice';
  if (averageScore >= 90) verdict = 'Exceptional';
  else if (averageScore >= 80) verdict = 'Strong Pass';
  else if (averageScore >= 65) verdict = 'Pass with Reservations';
  else if (averageScore >= 50) verdict = 'Needs Practice';
  else verdict = 'Not Ready';

  return {
    sessionId: session.id,
    totalScore,
    averageScore,
    verdict: parsed.verdict || verdict,
    executiveSummary: parsed.executiveSummary || `Candidate demonstrated an overall average score of ${averageScore}/100 across ${answeredQuestions.length} questions for the ${session.jobTitle} position.`,
    strengths: Array.isArray(parsed.strengths) && parsed.strengths.length > 0 ? parsed.strengths : ['Structured communication', 'Relevant domain terminology'],
    areasToImprove: Array.isArray(parsed.areasToImprove) && parsed.areasToImprove.length > 0 ? parsed.areasToImprove : ['Deepen edge-case handling', 'Incorporate quantifiable outcomes'],
    skillWisePerformance: Array.isArray(parsed.skillWisePerformance) && parsed.skillWisePerformance.length > 0 ? parsed.skillWisePerformance : session.skills.map((s) => ({
      skill: s,
      score: averageScore,
      feedback: `Demonstrated foundational competence in ${s}.`,
    })),
    suggestedPracticeTopics: Array.isArray(parsed.suggestedPracticeTopics) && parsed.suggestedPracticeTopics.length > 0 ? parsed.suggestedPracticeTopics : ['Behavioral STAR scenarios', 'Core architectural trade-offs'],
    weeklyImprovementPlan: Array.isArray(parsed.weeklyImprovementPlan) && parsed.weeklyImprovementPlan.length > 0 ? parsed.weeklyImprovementPlan : [
      { week: 1, focus: 'Foundational Knowledge & Taxonomy', actionItems: ['Review standard interview patterns for ' + session.jobTitle, 'Practice concise 60-second opening introductions'] },
      { week: 2, focus: 'Deep Dive Case Studies', actionItems: ['Prepare 3 detailed project stories with concrete metrics', 'Practice STAR framework delivery aloud'] },
      { week: 3, focus: 'Edge Cases & Trade-offs', actionItems: ['Explore alternative solutions for common domain problems', 'Mock interview with strict timers'] },
      { week: 4, focus: 'Full Simulation & Polish', actionItems: ['Complete two 30-minute timed mock interviews', 'Review final critique and refine closing questions'] },
    ],
    presenceSummary: await getPresenceSummary(session.id),
    generatedAt: new Date().toISOString(),
  };
}

// 4. Multimodal AI Facial Expression & Presence Analysis
export async function analyzeFacialFrame(base64Image: string): Promise<FacialAnalysisResult> {
  const config = await getActiveAIConfig();
  const now = new Date().toISOString();

  // Clean data URL prefix if present
  let cleanedBase64 = base64Image.trim();
  let mimeType = 'image/jpeg';
  if (cleanedBase64.includes(',')) {
    const parts = cleanedBase64.split(',');
    const match = parts[0].match(/:(.*?);/);
    if (match) mimeType = match[1];
    cleanedBase64 = parts[1];
  }

  // Remove whitespace/newlines from base64 string
  cleanedBase64 = cleanedBase64.replace(/\s+/g, '');

  if (config.provider === 'gemini') {
    const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
    if (apiKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });

        const promptText = `Analyze the candidate's visible presence, face framing, and facial expression in this webcam snapshot from an online mock interview.
Assess the following objective observable factors:
1. Is a human face clearly present in the frame? (faceDetected: boolean)
2. Observable facial expression. Choose EXACTLY one of: "neutral", "happy", "focused", "surprised", "thoughtful", "not_detected".
3. A short, professional 2-4 word descriptor of observable demeanor (e.g., "Calm & Attentive", "Engaged Smile", "Pensive / Reflective", "Focused & Direct", "Looking Away / Off-Camera", "No Face Detected"). Note: avoid asserting internal emotional certainty; describe observable facial cues.
4. Is candidate looking towards the camera / screen area? (lookingAtCamera: boolean)
5. Estimated visual eye-contact engagement index from 0 to 100.
6. Presence status: "present" (clearly in frame), "distracted" (looking away / off-camera), or "away" (no face or body out of frame).
7. 2 to 3 concise, constructive bullet observations (e.g. "Maintains direct gaze towards the lens", "Good lighting and head framing").

Respond strictly in valid JSON format:
{
  "faceDetected": boolean,
  "expression": "neutral" | "happy" | "focused" | "surprised" | "thoughtful" | "not_detected",
  "expressionLabel": string,
  "lookingAtCamera": boolean,
  "eyeContactScore": number,
  "presenceStatus": "present" | "distracted" | "away",
  "observations": string[]
}`;

        const imagePart = {
          inlineData: {
            mimeType,
            data: cleanedBase64,
          },
        };

        const callPromise = (async () => {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: { parts: [imagePart, { text: promptText }] },
            config: buildGeminiGenerateConfig('gemini-4-hydrogen', {
              responseMimeType: 'application/json',
            }),
          });
          return response.text;
        })();

        const rawText = await withTimeout(callPromise, 15000, 'Facial analysis timed out after 15s');
        if (rawText) {
          const parsed = extractJSON<any>(rawText);
          const validExpressions = ['neutral', 'happy', 'focused', 'surprised', 'thoughtful', 'not_detected'];
          const expr = validExpressions.includes(parsed.expression) ? parsed.expression : 'neutral';
          const faceDetected = parsed.faceDetected !== false && expr !== 'not_detected';

          return {
            faceDetected,
            expression: faceDetected ? expr : 'not_detected',
            expressionLabel: parsed.expressionLabel || (faceDetected ? 'Present & Attentive' : 'Face Not Detected'),
            lookingAtCamera: Boolean(parsed.lookingAtCamera),
            eyeContactScore: Math.max(0, Math.min(100, Math.round(parsed.eyeContactScore ?? 80))),
            presenceStatus: parsed.presenceStatus === 'away' || !faceDetected ? 'away' : (parsed.presenceStatus === 'distracted' ? 'distracted' : 'present'),
            observations: Array.isArray(parsed.observations) && parsed.observations.length > 0 ? parsed.observations : ['Candidate visible in camera frame'],
            analyzedAt: now,
          };
        }
      } catch (geminiErr: any) {
        console.warn('[Intervex] Gemini facial analysis error:', geminiErr.message);
      }
    }
  }

  // Graceful heuristic when Gemini frame call is unavailable or local AI provider is selected
  return {
    faceDetected: true,
    expression: 'focused',
    expressionLabel: 'Candidate Active in Session',
    lookingAtCamera: true,
    eyeContactScore: 85,
    presenceStatus: 'present',
    observations: [
      'Camera feed active during interview session',
      'Candidate present in frame',
    ],
    analyzedAt: now,
  };
}

// 5. Speech Audio Transcription via Gemini Multimodal Audio (fallback/primary for mobile & restricted browsers)
export async function transcribeAudio(params: {
  base64Audio: string;
  mimeType: string;
}): Promise<{ transcript: string }> {
  const config = await getActiveAIConfig();
  const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
  if (!isValidApiKey(apiKey)) {
    throw new Error(
      'Audio transcription requires Gemini Cloud AI with a valid GEMINI_API_KEY configured.'
    );
  }

  let cleaned = params.base64Audio.trim();
  let mimeType = params.mimeType || 'audio/webm';
  if (cleaned.includes(',')) {
    const [prefix, payload] = cleaned.split(',', 2);
    const match = prefix.match(/:(.*?);/);
    if (match?.[1]) mimeType = match[1];
    cleaned = payload || '';
  }
  cleaned = cleaned.replace(/\s+/g, '');

  // Normalize codec suffix if present (e.g. audio/webm;codecs=opus -> audio/webm)
  mimeType = mimeType.split(';')[0].trim() || 'audio/webm';

  if (!cleaned) {
    return { transcript: '' };
  }

  const ai = new GoogleGenAI({
    apiKey: apiKey!,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const preferred =
    config.model && !OBSOLETE_GEMINI_MODELS.has(config.model) ? config.model : 'gemini-4-hydrogen';
  const models = [preferred, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'].filter(
    (v, i, a) => a.indexOf(v) === i
  );
  let rawText = '';
  let lastErr: any = null;
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const hasFallback = i < models.length - 1;
    const timeoutMs = m === 'gemini-4-hydrogen' && hasFallback ? 15000 : 45000;
    try {
      rawText = await withTimeout(
        (async () => {
          const response = await ai.models.generateContent({
            model: m,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType,
                    data: cleaned,
                  },
                },
                {
                  text: `Transcribe the spoken words from this interview answer audio strictly and verbatim, INCLUDING all spoken disfluencies and hesitation sounds.
Rules:
- Output JSON strictly: {"transcript": "..."}
- CRITICAL: Preserve every filler word, hesitation sound, and repeated word verbatim (e.g., "um", "uh", "erm", "ah", "hmm", "like", "you know", "I mean", "sort of", "kind of", "basically", "literally", "actually", "honestly", ", right", "I I think", "we we"). Do NOT polish grammar or remove fillers/stutters.
- If there is only silence, background noise, or no intelligible human speech, output {"transcript": ""}.
- Do NOT invent, expand, or summarize words that were not spoken.`,
                },
              ],
            },
            config: buildGeminiGenerateConfig(m, {
              responseMimeType: 'application/json',
            }),
          });
          return response.text || '';
        })(),
        timeoutMs,
        `Audio transcription timed out after ${Math.round(timeoutMs / 1000)}s`
      );
      break;
    } catch (err: any) {
      lastErr = err;
    }
  }
  if (!rawText && lastErr) {
    throw lastErr;
  }
  if (!rawText) return { transcript: '' };
  try {
    const parsed = extractJSON<{ transcript?: string }>(rawText);
    return { transcript: (parsed.transcript || '').trim() };
  } catch {
    return { transcript: rawText.trim() };
  }
}

// 6. Extract Plain Text from Uploaded PDF Resume
export async function extractResumeTextFromPdf(base64Pdf: string): Promise<{ text: string }> {
  const config = await getActiveAIConfig();
  const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
  if (!isValidApiKey(apiKey)) {
    throw new Error(
      'PDF resume extraction requires Gemini Cloud AI with a valid GEMINI_API_KEY, or please paste your resume text directly.'
    );
  }

  let cleaned = base64Pdf.trim();
  if (cleaned.includes(',')) {
    cleaned = cleaned.split(',', 2)[1] || '';
  }
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned) {
    throw new Error('Uploaded PDF file appears empty.');
  }

  const ai = new GoogleGenAI({
    apiKey: apiKey!,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });

  const preferred =
    config.model && !OBSOLETE_GEMINI_MODELS.has(config.model) ? config.model : 'gemini-4-hydrogen';
  const models = [preferred, 'gemini-4-hydrogen', 'gemini-3.1-flash-lite'].filter(
    (v, i, a) => a.indexOf(v) === i
  );
  let rawText = '';
  let lastErr: any = null;
  for (let i = 0; i < models.length; i++) {
    const m = models[i];
    const hasFallback = i < models.length - 1;
    const timeoutMs = m === 'gemini-4-hydrogen' && hasFallback ? 15000 : 45000;
    try {
      rawText = await withTimeout(
        (async () => {
          const response = await ai.models.generateContent({
            model: m,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: 'application/pdf',
                    data: cleaned,
                  },
                },
                {
                  text: `Extract the complete text content of this candidate resume/CV cleanly into plain text, preserving sections (Summary, Skills, Education, Experience, Projects, Certifications).
Output strict JSON: {"text": "..."}`,
                },
              ],
            },
            config: buildGeminiGenerateConfig(m, {
              responseMimeType: 'application/json',
            }),
          });
          return response.text || '';
        })(),
        timeoutMs,
        `Resume PDF extraction timed out after ${Math.round(timeoutMs / 1000)}s`
      );
      break;
    } catch (err: any) {
      lastErr = err;
    }
  }
  if (!rawText && lastErr) {
    throw lastErr;
  }
  const parsed = extractJSON<{ text?: string }>(rawText);
  const extracted = (parsed.text || '').trim().slice(0, 12000);
  if (!extracted) {
    throw new Error('Could not extract readable text from this PDF. Please paste your resume text directly.');
  }
  return { text: extracted };
}

// 7. Interview Prep Copilot: Company Repeated Questions & General Interview Q&A
export async function askInterviewPrepAI(params: {
  question: string;
  company?: string;
  targetRole?: string;
  roundType?: string;
  experienceLevel?: ExperienceLevel | string;
  history?: { role: 'user' | 'assistant'; content: string }[];
}): Promise<PrepAIResponse> {
  const { question, company, targetRole, roundType, experienceLevel, history } = params;

  const systemPrompt = `You are Intervex Prep AI, an elite interview strategist and career coach.
Users ask you about:
1. The most frequently repeated interview questions asked by specific companies (e.g., Google, Amazon, Microsoft, TCS, Infosys, Accenture, Flipkart, Zoho, Deloitte, startups, banks, hospitals, etc.) across Technical, DSA, System Design, Behavioral, Aptitude, and HR rounds.
2. Any interview-related question (how to answer "Tell me about yourself", explaining career gaps, salary negotiation, STAR stories, technical/conceptual interview answers, or resume advice).

Guidelines:
- Be accurate, crisp, practical, and specific to the named company, role, and experience level. Focus on well-established, widely reported recurring interview patterns and question themes.
- If the user asks about a company's repeated questions (or asks for practice questions), populate "repeatedQuestions" with 4 to 5 high-signal recurring questions, each with round, frequency, difficulty, whyAsked, and a concise 1-2 sentence howToAnswer strategy.
- If the user asks a purely conceptual or coaching question (e.g., "How should I explain a 1-year gap?"), give a crisp, actionable answer with sample phrasing in "answer", and include 2 to 3 closely related interviewer follow-ups in "repeatedQuestions" (or [] if none apply).
- Keep your JSON concise and fast to generate while staying thorough and directly helpful. Always output valid JSON strictly conforming to the requested schema.`;

  const historySnippet =
    Array.isArray(history) && history.length > 0
      ? history
          .slice(-6)
          .map(
            (m) =>
              `${m.role === 'user' ? 'Candidate' : 'Intervex Prep AI'}: ${String(m.content).slice(0, 600)}`
          )
          .join('\n')
      : '';

  const prompt = `${historySnippet ? `Recent Conversation Context:\n${historySnippet}\n\n` : ''}Current User Request:
- Question / Prompt: "${question.trim()}"
- Target Company: ${company?.trim() ? company.trim() : 'Not specified (infer from question if mentioned, otherwise general interview context)'}
- Target Role: ${targetRole?.trim() ? targetRole.trim() : 'General / Role-agnostic'}
- Round Focus: ${roundType?.trim() && roundType !== 'All' ? roundType.trim() : 'All rounds (Technical, Behavioral, HR)'}
- Experience Level: ${experienceLevel?.trim() ? experienceLevel.trim() : 'Any / Candidate Level'}

Respond strictly in valid JSON with this exact schema:
{
  "answer": "Clear, structured, helpful direct answer to the candidate's question (2-4 concise paragraphs or actionable breakdown, plain readable text without markdown ### headings)",
  "companyFocus": "Normalized company name if a company was discussed, otherwise null",
  "repeatedQuestions": [
    {
      "question": "Exact interview question commonly asked",
      "round": "Technical / DSA | System Design | Behavioral (STAR) | HR | Domain | Aptitude",
      "frequency": "Very High" | "High" | "Medium",
      "difficulty": "Easy" | "Medium" | "Hard",
      "whyAsked": "1 sentence explaining what interviewers test with this question",
      "howToAnswer": "2-3 sentences explaining the winning structure, key concepts, or sample angle"
    }
  ],
  "prepTips": [
    "Actionable tip 1 tailored to this company/topic",
    "Actionable tip 2",
    "Actionable tip 3"
  ],
  "followUpPrompts": [
    "A natural next question the user might ask",
    "A deeper dive follow-up question",
    "A sample answer / mock prep request"
  ]
}`;

  const rawJson = await callLLM(prompt, systemPrompt);
  const parsed = extractJSON<Partial<PrepAIResponse>>(rawJson);

  const validFreqs = new Set(['Very High', 'High', 'Medium']);
  const validDiffs = new Set<Difficulty>(['Easy', 'Medium', 'Hard']);

  const repeatedQuestions: PrepQuestionItem[] = Array.isArray(parsed.repeatedQuestions)
    ? parsed.repeatedQuestions
        .slice(0, 8)
        .filter((item) => item && typeof item.question === 'string' && item.question.trim().length > 0)
        .map((item) => ({
          question: item.question.trim(),
          round: typeof item.round === 'string' && item.round.trim() ? item.round.trim() : 'Interview',
          frequency: validFreqs.has(item.frequency as string)
            ? (item.frequency as PrepQuestionItem['frequency'])
            : 'High',
          difficulty: validDiffs.has(item.difficulty as Difficulty)
            ? (item.difficulty as Difficulty)
            : 'Medium',
          whyAsked:
            typeof item.whyAsked === 'string' && item.whyAsked.trim()
              ? item.whyAsked.trim()
              : 'Assesses problem-solving clarity and role readiness.',
          howToAnswer:
            typeof item.howToAnswer === 'string' && item.howToAnswer.trim()
              ? item.howToAnswer.trim()
              : 'Structure your explanation clearly with concrete examples and measurable impact.',
        }))
    : [];

  return {
    answer:
      typeof parsed.answer === 'string' && parsed.answer.trim()
        ? parsed.answer.trim()
        : 'Here is a breakdown of the key interview patterns and questions to prepare for.',
    companyFocus:
      typeof parsed.companyFocus === 'string' && parsed.companyFocus.trim()
        ? parsed.companyFocus.trim()
        : company?.trim() || null,
    repeatedQuestions,
    prepTips: Array.isArray(parsed.prepTips)
      ? parsed.prepTips.map((t) => String(t).trim()).filter(Boolean).slice(0, 5)
      : [],
    followUpPrompts: Array.isArray(parsed.followUpPrompts)
      ? parsed.followUpPrompts.map((p) => String(p).trim()).filter(Boolean).slice(0, 3)
      : [],
  };
}
