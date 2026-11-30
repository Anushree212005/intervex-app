export type ExperienceLevel = 'Student' | 'Fresher' | 'Entry Level' | 'Mid-Level' | 'Senior';

export type InterviewType = 'Technical' | 'HR' | 'Behavioral' | 'Situational' | 'Domain-Specific' | 'Mixed';

export type Difficulty = 'Easy' | 'Medium' | 'Hard';

export type SessionStatus = 'in_progress' | 'completed' | 'abandoned';

export type ThemeMode = 'dark' | 'light';

export interface UserPreferences {
  theme: ThemeMode;
  autoSpeak: boolean;
  ttsMuted: boolean;
  defaultCameraMode: boolean;
  defaultExperienceLevel?: ExperienceLevel;
}

export interface User {
  id: string;
  email: string;
  fullName: string;
  roleTitle?: string | null;
  experienceLevel?: ExperienceLevel | null;
  bio?: string | null;
  preferences: UserPreferences;
  authProvider?: 'google' | 'password';
  createdAt: string;
  updatedAt: string;
}

export interface FillerWordOccurrence {
  word: string;
  count: number;
}

export interface SpeakingMetrics {
  wordCount: number;
  speakingDurationSeconds: number;
  wordsPerMinute: number | null;
  fillerWordCount: number;
  fillerWordsFound: FillerWordOccurrence[];
  repeatedWordCount: number;
  repeatedWordsFound: string[];
  pauseCount: number;
  longestPauseSeconds: number;
  clarityScore: number;
  clarityLabel: 'Clear & Steady' | 'Too Fast' | 'Too Slow' | 'Filler Heavy' | 'Hesitant' | 'Manual Text';
  tips: string[];
  inputSource: 'voice' | 'typed' | 'mixed';
}

export interface SpeakingSummary {
  averageWpm: number | null;
  totalSpeakingSeconds: number;
  totalFillerWords: number;
  topFillerWords: FillerWordOccurrence[];
  totalRepeatedWords: number;
  totalLongPauses: number;
  averageClarityScore: number | null;
  voiceQuestionsCount: number;
  summaryNotes: string[];
}

export interface SessionConfig {
  jobTitle: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  difficulty: Difficulty;
  skills: string[];
  numQuestions: number;
  durationMinutes: number;
  jobDescription?: string;
  useResume?: boolean;
  resumeText?: string;
  cameraMode?: boolean;
}

export interface EvaluationResult {
  overallScore: number;
  relevanceScore: number;
  clarityScore: number;
  depthScore: number;
  relevanceAndCorrectness: string;
  clarityAndCommunication: string;
  depthOfExplanation: string;
  strengths: string[];
  weaknesses: string[];
  improvements: string[];
  modelAnswer: string;
  shortExplanation: string;
  shouldFollowUp?: boolean;
  followUpQuestion?: string;
}

export interface QuestionData {
  id: string;
  sessionId: string;
  questionOrder: number;
  questionText: string;
  questionType: string;
  difficulty: Difficulty;
  category: string;
  expectedCriteria: string[];
  contextHint?: string;
  isFollowUp?: boolean;
  parentQuestionId?: string | null;
  userAnswer?: string | null;
  answeredAt?: string | null;
  evaluationScore?: number | null;
  evaluationData?: EvaluationResult | null;
  speakingMetrics?: SpeakingMetrics | null;
  createdAt: string;
}

export interface SkillPerformance {
  skill: string;
  score: number;
  feedback: string;
}

export interface DetectedCameraObject {
  label: string;
  score: number;
}

export interface FacialAnalysisResult {
  faceDetected: boolean;
  faceCount?: number;
  multipleFaces?: boolean;
  positionStatus?: 'centered' | 'left' | 'right' | 'high' | 'low' | 'too_close' | 'too_far' | 'out_of_frame';
  positionLabel?: string;
  expression: 'neutral' | 'happy' | 'focused' | 'surprised' | 'thoughtful' | 'not_detected';
  expressionLabel: string;
  lookingAtCamera: boolean;
  gazeDirection?: 'center' | 'left' | 'right' | 'down' | 'up' | 'away';
  eyeContactScore: number;
  presenceStatus: 'present' | 'distracted' | 'away';
  detectedObjects?: DetectedCameraObject[];
  prohibitedObjectsDetected?: string[];
  multipleObjectsWarning?: boolean;
  detectionEngine?: 'mediapipe' | 'native' | 'fallback';
  observations: string[];
  analyzedAt: string;
}

export interface PresenceSummary {
  totalFramesAnalyzed: number;
  faceDetectedRatio: number;
  cameraEyeContactRatio: number;
  centeringScore?: number;
  dominantExpression: string;
  expressionCounts: Record<string, number>;
  engagementScore: number;
  absenceCount?: number;
  outOfFrameCount?: number;
  multipleFacesCount?: number;
  objectAlertCount?: number;
  detectedProhibitedObjects?: string[];
  feedbackNotes: string[];
}

export interface FinalReport {
  sessionId: string;
  totalScore: number;
  averageScore: number;
  verdict: 'Exceptional' | 'Strong Pass' | 'Pass with Reservations' | 'Needs Practice' | 'Not Ready';
  executiveSummary: string;
  strengths: string[];
  areasToImprove: string[];
  skillWisePerformance: SkillPerformance[];
  suggestedPracticeTopics: string[];
  weeklyImprovementPlan: {
    week: number;
    focus: string;
    actionItems: string[];
  }[];
  presenceSummary?: PresenceSummary | null;
  speakingSummary?: SpeakingSummary | null;
  generatedAt: string;
}

export interface Session {
  id: string;
  userId?: string | null;
  jobTitle: string;
  experienceLevel: ExperienceLevel;
  interviewType: InterviewType;
  difficulty: Difficulty;
  skills: string[];
  numQuestions: number;
  durationMinutes: number;
  jobDescription?: string;
  useResume?: boolean;
  resumeText?: string;
  cameraMode?: boolean;
  status: SessionStatus;
  totalScore?: number | null;
  averageScore?: number | null;
  finalReport?: FinalReport | null;
  speakingSummary?: SpeakingSummary | null;
  recentFacialAnalysis?: FacialAnalysisResult | null;
  createdAt: string;
  completedAt?: string | null;
  questions?: QuestionData[];
}

export interface AIHealthStatus {
  status: 'connected' | 'disconnected' | 'error';
  provider: 'local' | 'gemini';
  baseUrl: string;
  model: string;
  availableModels?: string[];
  latencyMs?: number;
  message: string;
}

export interface AIConfigData {
  provider: 'local' | 'gemini';
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  hasGeminiKey: boolean;
}

export interface PerformanceSummary {
  totalInterviews: number;
  avgOverallScore: number;
  highestScore: number;
  totalQuestionsAnswered: number;
  totalMinutesPracticed: number;
  scoreTrend: {
    id: string;
    date: string;
    role: string;
    score: number;
    type: string;
  }[];
  roleDistribution: {
    role: string;
    count: number;
  }[];
}

export interface PrepQuestionItem {
  question: string;
  round: string;
  frequency: 'Very High' | 'High' | 'Medium';
  difficulty: Difficulty;
  whyAsked: string;
  howToAnswer: string;
}

export interface PrepAIResponse {
  answer: string;
  companyFocus?: string | null;
  repeatedQuestions: PrepQuestionItem[];
  prepTips: string[];
  followUpPrompts: string[];
}

export interface PrepHistoryEntry {
  id: string;
  userId: string;
  role: 'user' | 'assistant';
  promptText: string;
  company?: string | null;
  targetRole?: string | null;
  response?: PrepAIResponse | null;
  createdAt: string;
}
