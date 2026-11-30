import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  Building2,
  Briefcase,
  Search,
  ChevronDown,
  ChevronUp,
  Play,
  Trash2,
  AlertCircle,
  MessageSquare,
  Lightbulb,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';
import {
  AIHealthStatus,
  ExperienceLevel,
  InterviewType,
  PrepHistoryEntry,
  PrepQuestionItem,
  SessionConfig,
  User,
} from '../types';

interface PrepAssistantProps {
  user: User;
  aiHealth: AIHealthStatus | null;
  onOpenAISettings: () => void;
  onStartPractice: (preset: Partial<SessionConfig>) => void;
}

const POPULAR_COMPANIES = [
  'Google',
  'Amazon',
  'Microsoft',
  'TCS',
  'Infosys',
  'Flipkart',
  'Zoho',
  'Accenture',
];

const ROUND_FILTERS = ['All', 'Technical', 'Behavioral', 'HR', 'System Design'] as const;
const EXPERIENCE_LEVELS: ExperienceLevel[] = [
  'Student',
  'Fresher',
  'Entry Level',
  'Mid-Level',
  'Senior',
];

const STARTER_PROMPTS = [
  {
    title: 'Company Repeated Questions',
    prompt: 'What are the most repeated technical and behavioral interview questions asked at Amazon for freshers?',
    company: 'Amazon',
  },
  {
    title: 'Campus & Mass Recruiter Prep',
    prompt: 'What are the most frequently repeated TCS NQT technical and HR interview questions and how should I answer them?',
    company: 'TCS',
  },
  {
    title: 'High-Impact Intro Formula',
    prompt: 'How should I structure "Tell me about yourself" to stand out as a fresher with project experience?',
    company: '',
  },
  {
    title: 'Tough Behavioral & Gap Questions',
    prompt: 'How do I confidently answer questions about weaknesses, failures, or a gap in my resume?',
    company: '',
  },
];

function mapRoundToInterviewType(round: string): InterviewType {
  const lower = round.toLowerCase();
  if (lower.includes('hr')) return 'HR';
  if (lower.includes('behavioral') || lower.includes('star') || lower.includes('leadership')) {
    return 'Behavioral';
  }
  if (lower.includes('situational')) return 'Situational';
  if (lower.includes('domain') || lower.includes('aptitude')) return 'Domain-Specific';
  if (lower.includes('technical') || lower.includes('dsa') || lower.includes('coding') || lower.includes('design')) {
    return 'Technical';
  }
  return 'Mixed';
}

function normalizePrepEntries(items: unknown): PrepHistoryEntry[] {
  if (!Array.isArray(items)) return [];
  return items.filter((item): item is PrepHistoryEntry => {
    if (!item || typeof item !== 'object') return false;
    const candidate = item as Partial<PrepHistoryEntry>;
    return (
      (candidate.role === 'user' || candidate.role === 'assistant') &&
      typeof candidate.id === 'string'
    );
  });
}

export const PrepAssistant: React.FC<PrepAssistantProps> = ({
  user,
  aiHealth,
  onOpenAISettings,
  onStartPractice,
}) => {
  const [messages, setMessages] = useState<PrepHistoryEntry[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(true);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  const [company, setCompany] = useState('');
  const [targetRole, setTargetRole] = useState(user?.roleTitle || '');
  const [experienceLevel, setExperienceLevel] = useState<ExperienceLevel>(
    user?.experienceLevel || 'Fresher'
  );
  const [roundType, setRoundType] = useState<string>('All');
  const [questionInput, setQuestionInput] = useState('');
  const [expandedQuestionKeys, setExpandedQuestionKeys] = useState<Record<string, boolean>>({});

  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const isAIConnected = aiHealth?.status === 'connected';

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        setLoadingHistory(true);
        const res = await api.getPrepHistory();
        if (active) {
          setMessages(normalizePrepEntries(res?.messages));
        }
      } catch (err: any) {
        if (active) {
          setError(err.message || 'Could not load saved Prep AI history.');
        }
      } finally {
        if (active) setLoadingHistory(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (messages.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [messages.length, asking]);

  const toggleExpand = (key: string) => {
    setExpandedQuestionKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const submitQuestion = async (
    overridePrompt?: string,
    overrideCompany?: string
  ) => {
    const promptText = (overridePrompt ?? questionInput).trim();
    const companyName = (overrideCompany ?? company).trim();
    if (!promptText || asking) return;

    setError(null);
    setConfirmClear(false);
    if (!overridePrompt) {
      setQuestionInput('');
    }
    if (overrideCompany !== undefined) {
      setCompany(overrideCompany);
    }

    try {
      setAsking(true);
      const res = await api.askPrepAI({
        question: promptText,
        company: companyName || undefined,
        targetRole: targetRole.trim() || undefined,
        roundType,
        experienceLevel,
      });

      const incoming = normalizePrepEntries([res?.userEntry, res?.assistantEntry]);
      if (incoming.length === 2) {
        setMessages((prev) => [...normalizePrepEntries(prev), ...incoming]);
      } else {
        const synced = await api.getPrepHistory();
        setMessages(normalizePrepEntries(synced?.messages));
      }
    } catch (err: any) {
      if (!overridePrompt) {
        setQuestionInput(promptText);
      }
      setError(err.message || 'Unable to get an answer right now.');
    } finally {
      setAsking(false);
    }
  };

  const handleFetchCompanyQuestions = (selectedCompany?: string) => {
    const targetCompany = (selectedCompany ?? company).trim();
    if (!targetCompany) {
      setError('Enter or select a company name first to explore its most repeated questions.');
      return;
    }
    const roleClause = targetRole.trim() ? ` for a ${targetRole.trim()} role` : '';
    const roundClause = roundType !== 'All' ? ` focusing on ${roundType} rounds` : '';
    const prompt = `What are the most frequently repeated interview questions asked at ${targetCompany}${roleClause}${roundClause} (${experienceLevel} level), and how should I answer them?`;
    submitQuestion(prompt, targetCompany);
  };

  const handleClearHistory = async () => {
    try {
      setError(null);
      await api.clearPrepHistory();
      setMessages([]);
      setConfirmClear(false);
    } catch (err: any) {
      setError(err.message || 'Failed to clear history.');
    }
  };

  const handlePracticeQuestion = (
    item: PrepQuestionItem,
    companyContext?: string | null,
    roleContext?: string | null
  ) => {
    const resolvedRole = roleContext?.trim() || targetRole.trim() || 'Software Engineer';
    const companyText = companyContext?.trim()
      ? `Target Company: ${companyContext.trim()}. `
      : '';
    onStartPractice({
      jobTitle: resolvedRole,
      experienceLevel,
      difficulty: item.difficulty,
      interviewType: mapRoundToInterviewType(item.round),
      jobDescription: `${companyText}Focus heavily on this recurring interview question and related follow-ups: "${item.question}"`,
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitQuestion();
    }
  };

  return (
    <div className="max-w-5xl mx-auto pb-16 space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Interview Prep AI &amp; Company Question Explorer
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            Ask about the most repeated questions of any company, winning answer frameworks, HR traps, or technical interview topics.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {messages.length > 0 && !confirmClear && (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-800 bg-slate-900/70 text-xs font-medium text-slate-300 hover:text-rose-400 hover:border-rose-500/30 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
          {confirmClear && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleClearHistory}
                className="min-h-[38px] px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Confirm Clear
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[38px] px-3 py-2 rounded-xl border border-slate-700 text-xs font-medium text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>

      {/* AI Connection Notice when disconnected */}
      {aiHealth && !isAIConnected && (
        <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-200">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              AI provider is currently disconnected ({aiHealth.message}). Configure Gemini or a Local AI server to ask Prep AI questions.
            </span>
          </div>
          <button
            type="button"
            onClick={onOpenAISettings}
            className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 text-xs font-semibold hover:bg-amber-500/30 transition-colors shrink-0"
          >
            Open AI Settings
          </button>
        </div>
      )}

      {/* Company & Role Targeting Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/70 border border-slate-800 space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <div className="md:col-span-4">
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Company (Optional)
            </label>
            <div className="relative">
              <Building2 className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="e.g. Google, TCS, Amazon, Zoho"
                className="w-full min-h-[42px] bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Target Role (Optional)
            </label>
            <div className="relative">
              <Briefcase className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g. Software Engineer"
                className="w-full min-h-[42px] bg-slate-950 border border-slate-700/80 rounded-xl pl-9 pr-3 py-2 text-xs sm:text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="md:col-span-2">
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              Level
            </label>
            <select
              value={experienceLevel}
              onChange={(e) => setExperienceLevel(e.target.value as ExperienceLevel)}
              className="w-full min-h-[42px] bg-slate-950 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-indigo-500"
            >
              {EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </div>

          <div className="md:col-span-3 flex items-end">
            <button
              type="button"
              disabled={asking}
              onClick={() => handleFetchCompanyQuestions()}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 whitespace-nowrap"
            >
              <Search className="w-3.5 h-3.5" />
              Find Repeated Questions
            </button>
          </div>
        </div>

        {/* Popular Companies & Round Filter Row */}
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pt-2 border-t border-slate-800/80">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-slate-400 mr-1">Quick Companies:</span>
            {POPULAR_COMPANIES.map((comp) => (
              <button
                key={comp}
                type="button"
                disabled={asking}
                onClick={() => handleFetchCompanyQuestions(comp)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  company.trim().toLowerCase() === comp.toLowerCase()
                    ? 'bg-indigo-600/20 border-indigo-500/40 text-indigo-300'
                    : 'bg-slate-950 border-slate-800 text-slate-300 hover:border-slate-700 hover:text-white'
                }`}
              >
                {comp}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-950 border border-slate-800 overflow-x-auto">
            {ROUND_FILTERS.map((round) => (
              <button
                key={round}
                type="button"
                onClick={() => setRoundType(round)}
                className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  roundType === round
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {round}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{error}</span>
          </div>
          {!isAIConnected && (
            <button
              type="button"
              onClick={onOpenAISettings}
              className="px-3 py-1 rounded-lg bg-rose-500/20 text-rose-200 font-semibold hover:bg-rose-500/30 shrink-0"
            >
              AI Setup
            </button>
          )}
        </div>
      )}

      {/* Conversation Thread */}
      <div className="space-y-5">
        {loadingHistory ? (
          <div className="p-8 rounded-2xl bg-slate-900/40 border border-slate-800 flex items-center justify-center gap-3 text-xs text-slate-400">
            <RefreshCw className="w-4 h-4 animate-spin text-indigo-400" />
            Loading your saved interview Q&amp;A history...
          </div>
        ) : messages.length === 0 ? (
          <div className="p-6 sm:p-8 rounded-2xl bg-slate-900/50 border border-slate-800 space-y-5">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-indigo-400 text-xs font-semibold">
                <MessageSquare className="w-4 h-4" />
                Ask Anything About Interviews
              </div>
              <h2 className="text-lg font-bold text-white">
                Explore repeated company questions or ask any prep question
              </h2>
              <p className="text-xs sm:text-sm text-slate-400 max-w-2xl">
                Pick a starter below, click any company above, or type your own question at the bottom. Your Q&amp;A history stays saved to your account.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {STARTER_PROMPTS.map((starter) => (
                <button
                  key={starter.title}
                  type="button"
                  disabled={asking}
                  onClick={() => submitQuestion(starter.prompt, starter.company)}
                  className="text-left p-4 rounded-xl bg-slate-950/80 border border-slate-800 hover:border-indigo-500/40 transition-colors space-y-1.5 group"
                >
                  <div className="flex items-center justify-between text-xs font-semibold text-indigo-300">
                    <span>{starter.title}</span>
                    <ArrowRight className="w-3.5 h-3.5 opacity-60 group-hover:translate-x-0.5 transition-transform" />
                  </div>
                  <p className="text-xs text-slate-400 leading-relaxed">{starter.prompt}</p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            {messages.map((entry, entryIdx) => {
              if (!entry || typeof entry !== 'object' || (entry.role !== 'user' && entry.role !== 'assistant')) {
                return null;
              }
              const entryKey = entry.id || `prep_entry_${entryIdx}`;

              if (entry.role === 'user') {
                return (
                  <div key={entryKey} className="flex justify-end">
                    <div className="max-w-3xl rounded-2xl bg-indigo-600/20 border border-indigo-500/30 px-4 py-3 space-y-1">
                      {(entry.company || entry.targetRole) && (
                        <div className="flex items-center gap-2 text-[11px] text-indigo-300">
                          {entry.company && <span>{entry.company}</span>}
                          {entry.company && entry.targetRole && <span aria-hidden="true">·</span>}
                          {entry.targetRole && <span>{entry.targetRole}</span>}
                        </div>
                      )}
                      <p className="text-sm text-slate-100 leading-relaxed whitespace-pre-wrap">
                        {entry.promptText}
                      </p>
                    </div>
                  </div>
                );
              }

              const resp = entry.response;
              const repeated = Array.isArray(resp?.repeatedQuestions)
                ? resp.repeatedQuestions.filter(
                    (q): q is PrepQuestionItem => Boolean(q && typeof q === 'object' && q.question)
                  )
                : [];
              const tips = Array.isArray(resp?.prepTips)
                ? resp.prepTips.filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
                : [];
              const followUps = Array.isArray(resp?.followUpPrompts)
                ? resp.followUpPrompts.filter(
                    (p): p is string => typeof p === 'string' && p.trim().length > 0
                  )
                : [];
              const formattedTime =
                entry.createdAt && !Number.isNaN(Date.parse(entry.createdAt))
                  ? new Date(entry.createdAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })
                  : '';

              return (
                <div
                  key={entryKey}
                  className="rounded-2xl bg-slate-900/75 border border-slate-800 p-5 sm:p-6 space-y-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-800/80">
                    <div className="flex items-center gap-2 text-xs font-semibold text-indigo-300">
                      <span>Intervex Prep AI</span>
                      {(resp?.companyFocus || entry.company) && (
                        <>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                          <span className="text-slate-300">
                            {resp?.companyFocus || entry.company}
                          </span>
                        </>
                      )}
                    </div>
                    {formattedTime && (
                      <span className="text-[11px] text-slate-500 tabular-nums">
                        {formattedTime}
                      </span>
                    )}
                  </div>

                  {/* Direct Answer */}
                  <div className="text-sm text-slate-200 leading-relaxed whitespace-pre-wrap">
                    {resp?.answer || entry.promptText}
                  </div>

                  {/* Repeated Questions List */}
                  {repeated.length > 0 && (
                    <div className="space-y-3 pt-1">
                      <div className="flex items-center justify-between">
                        <h3 className="text-sm font-bold text-white">
                          Most Repeated Questions ({repeated.length})
                        </h3>
                      </div>

                      <div className="divide-y divide-slate-800/80 rounded-xl border border-slate-800 bg-slate-950/60">
                        {repeated.map((qItem, idx) => {
                          const expandKey = `${entryKey}_${idx}`;
                          const isExpanded = Boolean(expandedQuestionKeys[expandKey]);

                          return (
                            <div key={expandKey} className="p-4 space-y-2.5">
                              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                                <div className="space-y-1.5 flex-1">
                                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
                                    <span className="font-mono tabular-nums text-slate-500">
                                      0{idx + 1}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-indigo-300 font-medium">{qItem.round}</span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        qItem.frequency === 'Very High'
                                          ? 'text-emerald-400 font-medium'
                                          : 'text-slate-300'
                                      }
                                    >
                                      {qItem.frequency} Frequency
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span
                                      className={
                                        qItem.difficulty === 'Hard'
                                          ? 'text-rose-400'
                                          : qItem.difficulty === 'Medium'
                                          ? 'text-amber-400'
                                          : 'text-emerald-400'
                                      }
                                    >
                                      {qItem.difficulty}
                                    </span>
                                  </div>

                                  <p className="text-sm font-semibold text-slate-100 leading-snug">
                                    {qItem.question}
                                  </p>
                                </div>

                                <div className="flex items-center gap-2 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => toggleExpand(expandKey)}
                                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-700 text-xs font-medium text-slate-300 hover:text-white hover:border-slate-600 transition-colors whitespace-nowrap"
                                  >
                                    {isExpanded ? (
                                      <>
                                        Hide Guide <ChevronUp className="w-3.5 h-3.5" />
                                      </>
                                    ) : (
                                      <>
                                        Answer Guide <ChevronDown className="w-3.5 h-3.5" />
                                      </>
                                    )}
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() =>
                                      handlePracticeQuestion(
                                        qItem,
                                        resp?.companyFocus || entry.company,
                                        entry.targetRole
                                      )
                                    }
                                    className="min-h-[34px] inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-600/20 border border-indigo-500/30 text-indigo-300 hover:bg-indigo-600/30 text-xs font-semibold transition-colors whitespace-nowrap"
                                  >
                                    <Play className="w-3 h-3" />
                                    Practice
                                  </button>
                                </div>
                              </div>

                              {isExpanded && (
                                <div className="pt-2 border-t border-slate-800/70 space-y-2 text-xs leading-relaxed">
                                  <p className="text-slate-300">
                                    <span className="font-semibold text-slate-100">Why it is asked: </span>
                                    {qItem.whyAsked}
                                  </p>
                                  <p className="text-slate-300">
                                    <span className="font-semibold text-emerald-300">How to answer: </span>
                                    {qItem.howToAnswer}
                                  </p>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Prep Tips */}
                  {tips.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/70 space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                        <Lightbulb className="w-3.5 h-3.5" />
                        Key Preparation Tips
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-300 list-disc pl-5">
                        {tips.map((tip, i) => (
                          <li key={i} className="leading-relaxed">
                            {tip}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Quick Follow-Up Prompts */}
                  {followUps.length > 0 && (
                    <div className="pt-2 border-t border-slate-800/70 space-y-2">
                      <span className="text-xs font-medium text-slate-400 block">
                        Ask a follow-up:
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {followUps.map((fPrompt, i) => (
                          <button
                            key={i}
                            type="button"
                            disabled={asking}
                            onClick={() =>
                              submitQuestion(fPrompt, resp?.companyFocus || entry.company || undefined)
                            }
                            className="text-left px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-indigo-500/40 text-xs text-slate-300 hover:text-white transition-colors"
                          >
                            {fPrompt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            {asking && (
              <div className="rounded-2xl bg-slate-900/60 border border-slate-800 p-5 flex items-center gap-3 text-xs sm:text-sm text-slate-300">
                <RefreshCw className="w-4 h-4 animate-spin text-indigo-400 shrink-0" />
                <span>Researching repeated company questions &amp; crafting your interview guide...</span>
              </div>
            )}
            <div ref={threadEndRef} />
          </div>
        )}
      </div>

      {/* Bottom Ask Input Form */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitQuestion();
        }}
        className="rounded-2xl bg-slate-900/85 border border-slate-800 p-3 sm:p-4 space-y-2 shadow-xl"
      >
        <div className="flex items-end gap-3">
          <textarea
            rows={2}
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about any company's most repeated questions (e.g. 'Top repeated Google SDE questions') or any interview doubt..."
            className="flex-1 bg-slate-950 border border-slate-700/80 rounded-xl px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 resize-none"
          />
          <button
            type="submit"
            disabled={asking || questionInput.trim().length < 2}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors disabled:opacity-50 shrink-0 whitespace-nowrap"
          >
            <Send className="w-4 h-4" />
            <span>{asking ? 'Thinking...' : 'Ask AI'}</span>
          </button>
        </div>
        <div className="flex items-center justify-between text-[11px] text-slate-500 px-1">
          <span>Press Enter to ask, Shift + Enter for a new line</span>
          <span className="tabular-nums">{questionInput.length}/2000</span>
        </div>
      </form>
    </div>
  );
};
