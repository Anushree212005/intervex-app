import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  Mic,
  MicOff,
  Send,
  Clock,
  ArrowRight,
  HelpCircle,
  CheckCircle2,
  AlertTriangle,
  Lightbulb,
  Award,
  Sparkles,
  ChevronRight,
  ChevronDown,
  Info,
  CornerDownRight,
  BookOpen,
  Volume2,
  VolumeX,
  Play,
  Pause,
  RotateCcw,
  Video,
  VideoOff,
  Camera,
  Monitor,
  Trash2,
  RefreshCw,
  XCircle,
  Radio,
  SlidersHorizontal,
  Eye,
  Smile,
  Square,
  ShieldCheck,
  Activity,
  Gauge,
  FileText,
  Loader2,
} from 'lucide-react';
import {
  Session,
  QuestionData,
  EvaluationResult,
} from '../types';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { useAudioRecorder } from '../hooks/useAudioRecorder';
import { useTextToSpeech } from '../hooks/useTextToSpeech';
import { useCamera } from '../hooks/useCamera';
import { useFaceAnalysis } from '../hooks/useFaceAnalysis';
import { api } from '../services/api';
import { storage } from '../utils/storage';
import { analyzeSpeakingMetrics } from '../utils/speakingAnalysis';

interface InterviewSessionProps {
  userId: string;
  session: Session;
  onSessionUpdated: (session: Session) => void;
  onFinishSession: () => void;
  onOpenAISettings: () => void;
}

export const InterviewSession: React.FC<InterviewSessionProps> = ({
  userId,
  session,
  onSessionUpdated,
  onFinishSession,
  onOpenAISettings,
}) => {
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState<number>(0);
  const [userAnswer, setUserAnswer] = useState<string>('');
  const [usedTyped, setUsedTyped] = useState<boolean>(false);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [submittingNext, setSubmittingNext] = useState<boolean>(false);
  const [showEvaluationModal, setShowEvaluationModal] = useState<boolean>(false);
  const [currentEvaluation, setCurrentEvaluation] = useState<EvaluationResult | null>(null);
  const [showCriteriaHint, setShowCriteriaHint] = useState<boolean>(false);
  const [showModelAnswer, setShowModelAnswer] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Camera Studio View Mode (defaults to session configuration, or user can toggle anytime)
  const [cameraModeActive, setCameraModeActive] = useState<boolean>(
    session.cameraMode !== undefined ? Boolean(session.cameraMode) : true
  );
  const autoCameraAttemptedRef = React.useRef<boolean>(false);

  // Timers
  const [totalSecondsLeft, setTotalSecondsLeft] = useState<number>(session.durationMinutes * 60);
  const [questionElapsedSeconds, setQuestionElapsedSeconds] = useState<number>(0);

  // 1. Text-to-Speech Hook
  const {
    isSupported: isTtsSupported,
    isSpeaking: isTtsSpeaking,
    isPaused: isTtsPaused,
    isMuted: isTtsMuted,
    autoSpeak,
    speak,
    pause: pauseTts,
    resume: resumeTts,
    stop: stopTts,
    replay: replayTts,
    toggleMute: toggleTtsMute,
    toggleAutoSpeak,
  } = useTextToSpeech();

  // 2. Camera Hook (independent video feed, zero audio coupling)
  const {
    isSupported: isCameraSupported,
    isActive: isCameraActive,
    isVideoOff,
    isPermissionChecked: isCameraPermissionChecked,
    permissionStatus: cameraPermissionStatus,
    error: cameraError,
    videoRef,
    startCamera,
    stopCamera,
    toggleVideo,
  } = useCamera();

  // 3. Speech Recognition Hook (independent audio stream & real-time non-destructive transcription)
  const handleFinalChunk = useCallback((chunk: string) => {
    setUserAnswer((prev) => {
      const trimmed = prev.trim();
      return trimmed ? `${trimmed} ${chunk}` : chunk;
    });
  }, []);

  const {
    isSupported: isSpeechSupported,
    isListening: isSpeechListening,
    isPaused: isSpeechPaused,
    permissionStatus: speechPermissionStatus,
    interimTranscript,
    volumeLevel: speechVolumeLevel,
    error: liveSpeechError,
    telemetry: speechEngineTelemetry,
    startListening: startSpeechEngine,
    pauseListening: pauseSpeechEngine,
    resumeListening: resumeSpeechEngine,
    stopListening: stopSpeechEngine,
    resetTelemetry: resetSpeechTelemetry,
    clearError: clearLiveSpeechError,
  } = useSpeechRecognition({
    onFinalChunk: handleFinalChunk,
  });

  // 3b. Single-Stream Mic Recorder + Server AI Audio Transcription (reliable on Android/mobile & iframes)
  const {
    isSupported: isRecorderSupported,
    isRecording: isAudioRecording,
    isPaused: isAudioPaused,
    isTranscribing,
    permissionStatus: recorderPermissionStatus,
    volumeLevel: recorderVolumeLevel,
    error: recorderError,
    telemetry: recorderTelemetry,
    startRecording: startRecorderEngine,
    pauseRecording: pauseRecorderEngine,
    resumeRecording: resumeRecorderEngine,
    stopAndTranscribe: stopAndTranscribeRecorder,
    cancelRecording: cancelRecorderEngine,
    resetTelemetry: resetRecorderTelemetry,
    clearError: clearRecorderError,
  } = useAudioRecorder({
    onTranscript: handleFinalChunk,
  });

  // Auto-select Mic Recorder (AI) on mobile devices or when Web Speech is unavailable
  const [voiceEngine, setVoiceEngine] = useState<'recorder' | 'speech'>(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'recorder';
    const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
    const hasSpeech = Boolean(
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    );
    return isMobile || !hasSpeech ? 'recorder' : 'speech';
  });

  const isListening = voiceEngine === 'recorder' ? isAudioRecording : isSpeechListening;
  const isMicPaused = voiceEngine === 'recorder' ? isAudioPaused : isSpeechPaused;
  const micVolumeLevel = voiceEngine === 'recorder' ? recorderVolumeLevel : speechVolumeLevel;
  const speechError = voiceEngine === 'recorder' ? recorderError : liveSpeechError;
  const micPermissionDenied =
    voiceEngine === 'recorder'
      ? recorderPermissionStatus === 'denied'
      : speechPermissionStatus === 'denied';

  const speechTelemetry = useMemo(
    () => ({
      speakingDurationSeconds:
        speechEngineTelemetry.speakingDurationSeconds + recorderTelemetry.speakingDurationSeconds,
      spokenWordsCount:
        speechEngineTelemetry.spokenWordsCount + recorderTelemetry.spokenWordsCount,
      pauseCount: Math.max(speechEngineTelemetry.pauseCount, recorderTelemetry.pauseCount),
      longestPauseSeconds: Math.max(
        speechEngineTelemetry.longestPauseSeconds,
        recorderTelemetry.longestPauseSeconds
      ),
      usedVoice: speechEngineTelemetry.usedVoice || recorderTelemetry.usedVoice,
    }),
    [speechEngineTelemetry, recorderTelemetry]
  );

  const resetTelemetry = useCallback(() => {
    resetSpeechTelemetry();
    resetRecorderTelemetry();
  }, [resetSpeechTelemetry, resetRecorderTelemetry]);

  const clearSpeechError = useCallback(() => {
    clearLiveSpeechError();
    clearRecorderError();
  }, [clearLiveSpeechError, clearRecorderError]);

  const startListening = useCallback(async () => {
    if (voiceEngine === 'recorder') {
      return startRecorderEngine();
    }
    return startSpeechEngine();
  }, [voiceEngine, startRecorderEngine, startSpeechEngine]);

  const pauseListening = useCallback(() => {
    if (voiceEngine === 'recorder') {
      pauseRecorderEngine();
    } else {
      pauseSpeechEngine();
    }
  }, [voiceEngine, pauseRecorderEngine, pauseSpeechEngine]);

  const resumeListening = useCallback(() => {
    if (voiceEngine === 'recorder') {
      resumeRecorderEngine();
    } else {
      resumeSpeechEngine();
    }
  }, [voiceEngine, resumeRecorderEngine, resumeSpeechEngine]);

  const stopListening = useCallback(async () => {
    if (voiceEngine === 'recorder') {
      return await stopAndTranscribeRecorder();
    }
    stopSpeechEngine();
    return '';
  }, [voiceEngine, stopAndTranscribeRecorder, stopSpeechEngine]);

  const handleSwitchVoiceEngine = useCallback(
    (nextEngine: 'recorder' | 'speech') => {
      if (nextEngine === voiceEngine) return;
      if (isSpeechListening) stopSpeechEngine();
      if (isAudioRecording) cancelRecorderEngine();
      clearSpeechError();
      setVoiceEngine(nextEngine);
    },
    [
      voiceEngine,
      isSpeechListening,
      isAudioRecording,
      stopSpeechEngine,
      cancelRecorderEngine,
      clearSpeechError,
    ]
  );

  // 4. Client-Side Facial Presence and Demeanor Analysis (processed locally in browser)
  const {
    currentAnalysis: recentAnalysis,
    presenceSummary,
    isAnalyzing: isAnalyzingFrame,
    enabled: enableAutoPresence,
    setEnabled: setEnableAutoPresence,
    runAnalysisNow: captureAndAnalyzeFrame,
    getCalculatedSummary,
  } = useFaceAnalysis({
    videoRef,
    isCameraActive,
    isVideoOff,
    enabled: true,
    analysisIntervalMs: 1800,
  });

  const cameraPermissionDenied = cameraPermissionStatus === 'denied';
  const prolongedAbsenceCount = presenceSummary?.absenceCount || 0;

  const questions = session.questions || [];
  const currentQuestion: QuestionData | undefined = questions[currentQuestionIndex];
  const isLastQuestion = currentQuestionIndex >= session.numQuestions - 1;

  // Session timer countdown with auto-finish when time expires
  useEffect(() => {
    const timer = setInterval(() => {
      setTotalSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          setTimeout(() => {
            handleFinishEarly();
          }, 100);
          return 0;
        }
        return prev - 1;
      });
      setQuestionElapsedSeconds((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(timer);
  }, []);

  // Manage Camera on/off based on cameraModeActive (auto-attempt once after permission check)
  useEffect(() => {
    if (!cameraModeActive) {
      autoCameraAttemptedRef.current = false;
      if (isCameraActive) {
        stopCamera();
      }
      return;
    }

    if (
      isCameraPermissionChecked &&
      !isCameraActive &&
      !autoCameraAttemptedRef.current &&
      (cameraPermissionStatus === 'granted' || cameraPermissionStatus === 'prompt')
    ) {
      autoCameraAttemptedRef.current = true;
      startCamera();
    }
  }, [
    cameraModeActive,
    isCameraPermissionChecked,
    isCameraActive,
    cameraPermissionStatus,
    startCamera,
    stopCamera,
  ]);

  // Clean up media streams and speech on unmount
  useEffect(() => {
    return () => {
      stopCamera();
      stopTts();
      stopSpeechEngine();
      cancelRecorderEngine();
    };
  }, [stopCamera, stopTts, stopSpeechEngine, cancelRecorderEngine]);

  // When switching questions, restore draft if unanswered & automatically read question aloud
  useEffect(() => {
    if (currentQuestion) {
      const savedDraft = !currentQuestion.userAnswer
        ? storage.getAnswerDraft(userId, currentQuestion.id)
        : '';
      setUserAnswer(currentQuestion.userAnswer || savedDraft || '');
      setUsedTyped(Boolean(savedDraft));
      setQuestionElapsedSeconds(0);
      setShowCriteriaHint(false);
      setShowModelAnswer(false);
      clearSpeechError();
      resetTelemetry();

      if (currentQuestion.evaluationData) {
        setCurrentEvaluation(currentQuestion.evaluationData);
        setShowEvaluationModal(true);
      } else {
        setCurrentEvaluation(null);
        setShowEvaluationModal(false);

        if (autoSpeak && !isTtsMuted && currentQuestion.questionText) {
          const introPrefix = currentQuestion.isFollowUp
            ? 'Follow-up question: '
            : `Question ${currentQuestionIndex + 1}: `;
          speak(`${introPrefix}${currentQuestion.questionText}`);
        }
      }
    }
  }, [currentQuestionIndex, currentQuestion?.id, autoSpeak, isTtsMuted, speak, userId]);

  // Persist user-scoped temporary answer draft in localStorage
  useEffect(() => {
    if (currentQuestion && !currentQuestion.userAnswer) {
      storage.setAnswerDraft(userId, currentQuestion.id, userAnswer);
    }
  }, [userId, currentQuestion, userAnswer]);

  // Live deterministic speaking analysis metrics
  const liveSpeakingMetrics = useMemo(
    () =>
      analyzeSpeakingMetrics({
        text: userAnswer,
        spokenWordsCount: speechTelemetry.spokenWordsCount,
        speakingDurationSeconds: speechTelemetry.speakingDurationSeconds,
        pauseCount: speechTelemetry.pauseCount,
        longestPauseSeconds: speechTelemetry.longestPauseSeconds,
        usedVoice: speechTelemetry.usedVoice,
        usedTyped,
      }),
    [userAnswer, speechTelemetry, usedTyped]
  );

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const persistPresenceIfAvailable = async () => {
    const summary = getCalculatedSummary();
    if (summary.totalFramesAnalyzed > 0) {
      await api.savePresenceSummary(session.id, summary).catch(() => {});
    }
  };

  const handleSubmitAnswer = async () => {
    if (!currentQuestion) return;

    let finalAnswerText = userAnswer.trim();
    if (voiceEngine === 'recorder' && isAudioRecording) {
      const recordedTranscript = await stopAndTranscribeRecorder();
      if (recordedTranscript) {
        finalAnswerText = finalAnswerText
          ? `${finalAnswerText} ${recordedTranscript}`
          : recordedTranscript;
        setUserAnswer(finalAnswerText);
      }
    } else if (voiceEngine === 'speech' && isSpeechListening) {
      if (interimTranscript.trim()) {
        finalAnswerText = finalAnswerText
          ? `${finalAnswerText} ${interimTranscript.trim()}`
          : interimTranscript.trim();
        setUserAnswer(finalAnswerText);
      }
      stopSpeechEngine();
    }

    if (!finalAnswerText) {
      setErrorMsg('Please enter or speak your answer before submitting.');
      return;
    }

    stopTts();

    try {
      setSubmitting(true);
      setErrorMsg(null);

      const finalMetrics = analyzeSpeakingMetrics({
        text: finalAnswerText,
        spokenWordsCount: speechTelemetry.spokenWordsCount,
        speakingDurationSeconds: speechTelemetry.speakingDurationSeconds,
        pauseCount: speechTelemetry.pauseCount,
        longestPauseSeconds: speechTelemetry.longestPauseSeconds,
        usedVoice: speechTelemetry.usedVoice,
        usedTyped,
      });

      const result = await api.submitAnswer(
        session.id,
        currentQuestion.id,
        finalAnswerText,
        finalMetrics
      );

      storage.clearAnswerDraft(userId, currentQuestion.id);
      setCurrentEvaluation(result.evaluation);
      setShowEvaluationModal(true);
      onSessionUpdated(result.session);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to submit answer. Check AI connection.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleProceedToNext = async () => {
    setShowEvaluationModal(false);
    setErrorMsg(null);
    stopTts();

    if (currentQuestionIndex + 1 < questions.length) {
      setCurrentQuestionIndex(currentQuestionIndex + 1);
      return;
    }

    // Strict check: if we have reached or exceeded session.numQuestions, finish the interview
    if (currentQuestionIndex + 1 >= session.numQuestions || questions.length >= session.numQuestions) {
      await persistPresenceIfAvailable();
      stopCamera();
      onFinishSession();
      return;
    }

    try {
      setSubmittingNext(true);
      const res = await api.nextQuestion(session.id);
      onSessionUpdated(res.session);
      setCurrentQuestionIndex(res.session.questions!.length - 1);
    } catch (err: any) {
      setErrorMsg(err.message || 'Failed to generate next question from AI.');
    } finally {
      setSubmittingNext(false);
    }
  };

  const handleFinishEarly = async () => {
    await persistPresenceIfAvailable();
    stopCamera();
    stopTts();
    stopSpeechEngine();
    cancelRecorderEngine();
    onFinishSession();
  };

  const wordCount = userAnswer.trim() ? userAnswer.trim().split(/\s+/).length : 0;
  const charCount = userAnswer.length;

  if (!currentQuestion) {
    return (
      <div className="p-8 text-center bg-slate-900 border border-slate-800 rounded-3xl space-y-4">
        <div className="w-10 h-10 border-2 border-indigo-500 border-t-transparent rounded-full animate-spin mx-auto" />
        <h3 className="font-semibold text-slate-200 text-sm">Preparing Your Interview Session...</h3>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto space-y-6 pb-20 animate-in fade-in duration-200">
      {/* Top Header & Session Bar */}
      <div className="p-4 sm:p-5 rounded-2xl bg-slate-900/80 border border-slate-800/80 backdrop-blur-md flex flex-wrap items-center justify-between gap-4">
        {/* Left: Role, Seniority & Question Progress */}
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-bold text-white text-base tracking-tight">
              {session.jobTitle}
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-500/10 text-indigo-300 border border-indigo-500/20">
              {session.experienceLevel}
            </span>
            <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-slate-800 text-slate-400">
              {session.interviewType}
            </span>
            {session.useResume && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                <FileText className="w-3 h-3" />
                Resume-Tailored
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <span>
              Question <strong className="text-white">{currentQuestionIndex + 1}</strong> of{' '}
              <strong className="text-slate-300">{session.numQuestions}</strong>
            </span>
            <span>•</span>
            <span className="text-slate-400">
              {questions.filter((q) => q.userAnswer).length} Answered
            </span>
          </div>
        </div>

        {/* Right: Studio Mode Toggle, Timers & Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {/* Mode Switcher Toggle: Camera Studio vs Standard */}
          <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800">
            <button
              type="button"
              onClick={() => setCameraModeActive(true)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                cameraModeActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Switch to Live Camera Studio view"
            >
              <Video className="w-3.5 h-3.5" />
              <span>Camera View</span>
            </button>
            <button
              type="button"
              onClick={() => setCameraModeActive(false)}
              className={`flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-semibold transition-all ${
                !cameraModeActive
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
              title="Switch to Standard Focus Workstation view"
            >
              <Monitor className="w-3.5 h-3.5" />
              <span>Standard</span>
            </button>
          </div>

          {/* Question Elapsed Timer */}
          <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-800 text-xs text-slate-300 font-mono">
            <Clock className="w-3.5 h-3.5 text-cyan-400" />
            <span>{formatTime(questionElapsedSeconds)}</span>
          </div>

          {/* Session Countdown Timer */}
          <div
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-mono ${
              totalSecondsLeft < 300
                ? 'bg-rose-950/40 border-rose-500/40 text-rose-300 animate-pulse'
                : 'bg-slate-950/80 border-slate-800 text-slate-300'
            }`}
          >
            <span className="text-[10px] uppercase font-sans text-slate-400">Timer:</span>
            <span>{formatTime(totalSecondsLeft)}</span>
          </div>

          {/* Finish & Report CTA */}
          <button
            onClick={handleFinishEarly}
            className="text-xs px-3 py-1.5 rounded-xl border border-slate-700/80 hover:bg-slate-800 text-slate-300 hover:text-white transition-all"
          >
            Finish & Report
          </button>
        </div>
      </div>

      {/* Progress Bar */}
      <div className="w-full bg-slate-900 h-2 rounded-full overflow-hidden border border-slate-800/60">
        <div
          className="bg-gradient-to-r from-indigo-500 via-cyan-400 to-indigo-400 h-full transition-all duration-300"
          style={{
            width: `${Math.min(
              100,
              ((currentQuestionIndex + 1) / session.numQuestions) * 100
            )}%`,
          }}
        />
      </div>

      {/* Error alert if any */}
      {errorMsg && (
        <div className="p-4 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-center justify-between gap-3 animate-in fade-in">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0" />
            <span>{errorMsg}</span>
          </div>
          <button
            onClick={onOpenAISettings}
            className="text-[11px] underline text-rose-200 hover:text-white"
          >
            Check AI Settings
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* FEATURE 3: LIVE CAMERA STUDIO INTERVIEW MODE (IF ACTIVE)       */}
      {/* ============================================================== */}
      {cameraModeActive && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 animate-in fade-in duration-200">
          {/* Left Studio Box: AI Interviewer Presence & Spoken Question */}
          <div className="p-6 rounded-3xl bg-slate-900/70 border border-slate-800/80 shadow-2xl flex flex-col justify-between space-y-4">
            <div>
              {/* Interviewer Status Bar */}
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2.5">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center font-bold text-xs transition-all ${
                      isTtsSpeaking
                        ? 'bg-gradient-to-tr from-cyan-500 to-indigo-600 text-white shadow-lg shadow-cyan-500/30 ring-2 ring-cyan-400 animate-pulse'
                        : 'bg-indigo-600/20 text-indigo-400 border border-indigo-500/30'
                    }`}
                  >
                    AI
                  </div>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-bold text-slate-100 text-xs sm:text-sm">
                        AI Virtual Interviewer
                      </span>
                      {isTtsSpeaking && (
                        <span className="px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[10px] font-semibold border border-cyan-500/30 animate-pulse">
                          Speaking...
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-slate-400 block -mt-0.5">
                      Conducting {session.interviewType} Assessment
                    </span>
                  </div>
                </div>

                {/* Animated Speech Soundwave Bars */}
                {isTtsSpeaking ? (
                  <div className="flex items-center gap-1 h-5 px-2 py-1 rounded-lg bg-indigo-950/60 border border-indigo-500/30">
                    <span className="w-1 bg-cyan-400 h-3 animate-bounce" style={{ animationDelay: '0ms' }} />
                    <span className="w-1 bg-indigo-400 h-5 animate-bounce" style={{ animationDelay: '150ms' }} />
                    <span className="w-1 bg-cyan-300 h-4 animate-bounce" style={{ animationDelay: '300ms' }} />
                    <span className="w-1 bg-indigo-300 h-2 animate-bounce" style={{ animationDelay: '450ms' }} />
                  </div>
                ) : (
                  <span className="text-[10px] uppercase font-bold text-slate-500 bg-slate-950 px-2 py-1 rounded border border-slate-800">
                    Listening
                  </span>
                )}
              </div>

              {/* Follow-up probe badge */}
              {currentQuestion.isFollowUp && (
                <div className="mt-3 inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
                  <CornerDownRight className="w-3.5 h-3.5" />
                  Contextual Follow-Up Probe
                </div>
              )}

              {/* Question Text */}
              <div className="mt-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span className="font-semibold text-indigo-400 uppercase tracking-wider text-[11px]">
                    {currentQuestion.category || 'Interview Prompt'}
                  </span>
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${
                      currentQuestion.difficulty === 'Easy'
                        ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                        : currentQuestion.difficulty === 'Medium'
                        ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                        : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                    }`}
                  >
                    {currentQuestion.difficulty}
                  </span>
                </div>

                <h2 className="text-base sm:text-lg font-bold text-white leading-relaxed">
                  {currentQuestion.questionText}
                </h2>
              </div>
            </div>

            {/* FEATURE 1: Text-to-Speech Audio Controls Toolbar */}
            <div className="pt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-1.5">
                {/* Replay */}
                <button
                  type="button"
                  onClick={replayTts}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                  title="Replay Question Audio"
                >
                  <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                  <span>Replay</span>
                </button>

                {/* Pause / Resume */}
                {isTtsSpeaking && !isTtsPaused ? (
                  <button
                    type="button"
                    onClick={pauseTts}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                    title="Pause Speech"
                  >
                    <Pause className="w-3.5 h-3.5 text-amber-400" />
                    <span>Pause</span>
                  </button>
                ) : isTtsPaused ? (
                  <button
                    type="button"
                    onClick={resumeTts}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                    title="Resume Speech"
                  >
                    <Play className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                    <span>Resume</span>
                  </button>
                ) : null}

                {/* Mute / Unmute */}
                <button
                  type="button"
                  onClick={toggleTtsMute}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                    isTtsMuted
                      ? 'bg-rose-950/40 text-rose-300 border-rose-500/30'
                      : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                  }`}
                  title={isTtsMuted ? 'Unmute AI Speech' : 'Mute AI Speech'}
                >
                  {isTtsMuted ? (
                    <>
                      <VolumeX className="w-3.5 h-3.5 text-rose-400" />
                      <span>Muted</span>
                    </>
                  ) : (
                    <>
                      <Volume2 className="w-3.5 h-3.5 text-cyan-400" />
                      <span>Sound On</span>
                    </>
                  )}
                </button>
              </div>

              {/* Auto-Read Toggle */}
              <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-400 hover:text-slate-300">
                <input
                  type="checkbox"
                  checked={autoSpeak}
                  onChange={toggleAutoSpeak}
                  className="rounded bg-slate-950 border-slate-700 text-indigo-500 focus:ring-0 cursor-pointer accent-indigo-500"
                />
                <span className="text-[11px]">Auto-read aloud</span>
              </label>
            </div>
          </div>

          {/* Right Studio Box: Candidate Live Webcam Video Feed & Controls */}
          <div className="p-4 rounded-3xl bg-slate-900/70 border border-slate-800/80 shadow-2xl flex flex-col justify-between space-y-3 relative">
            <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-slate-950 border border-slate-800 flex items-center justify-center">
              {/* Webcam Video element */}
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className={`w-full h-full object-cover transform -scale-x-100 ${
                  isVideoOff || !isCameraActive ? 'hidden' : 'block'
                }`}
              />

              {/* Camera Off / Inactive Fallback Placeholder */}
              {(isVideoOff || !isCameraActive) && (
                <div className="text-center p-6 space-y-2.5">
                  <div className="w-12 h-12 rounded-full bg-slate-800 text-slate-400 flex items-center justify-center mx-auto">
                    <VideoOff className="w-6 h-6" />
                  </div>
                  <h4 className="text-xs font-semibold text-slate-300">
                    {isVideoOff
                      ? 'Candidate Camera Paused'
                      : cameraPermissionDenied
                      ? 'Camera Access Blocked'
                      : cameraPermissionStatus === 'unavailable'
                      ? 'No Camera Detected'
                      : cameraPermissionStatus === 'busy'
                      ? 'Camera Busy'
                      : 'Webcam Standby'}
                  </h4>
                  <p className="text-[11px] text-slate-400 max-w-xs mx-auto leading-relaxed">
                    {cameraPermissionDenied
                      ? 'Allow camera access in your browser site settings and click Retry Camera, or continue with voice and text.'
                      : cameraError || 'Click "Enable Webcam" below to start live video simulation.'}
                  </p>
                  {!isCameraActive && (
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => startCamera()}
                        className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
                      >
                        {cameraPermissionDenied || cameraPermissionStatus === 'busy'
                          ? 'Retry Camera'
                          : 'Enable Webcam'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCameraModeActive(false)}
                        className="px-3 py-1.5 rounded-lg border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-medium transition-colors"
                      >
                        Continue Without Camera
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Top overlay badges: LIVE indicator, Position/Framing, Expression & Eye Contact */}
              {isCameraActive && !isVideoOff && (
                <div className="absolute top-3 left-3 right-3 flex items-center justify-between pointer-events-none gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <div className="flex items-center gap-2 px-2.5 py-1 rounded-full bg-slate-950/80 backdrop-blur-md border border-slate-800 text-xs">
                      <span className="relative flex h-2 w-2">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75" />
                        <span className="relative inline-flex rounded-full h-2 w-2 bg-rose-500" />
                      </span>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white">
                        LIVE REC
                      </span>
                    </div>

                    {recentAnalysis?.positionLabel && (
                      <div
                        className={`px-2.5 py-1 rounded-full backdrop-blur-md border text-[10px] font-semibold ${
                          recentAnalysis.positionStatus === 'centered'
                            ? 'bg-emerald-950/85 border-emerald-500/40 text-emerald-300'
                            : recentAnalysis.positionStatus === 'out_of_frame'
                            ? 'bg-rose-950/90 border-rose-500/50 text-rose-200'
                            : 'bg-amber-950/85 border-amber-500/40 text-amber-200'
                        }`}
                      >
                        {recentAnalysis.positionLabel}
                      </div>
                    )}
                  </div>

                  {/* AI Facial Expression & Gaze Eye Contact Badge */}
                  {recentAnalysis && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-950/85 backdrop-blur-md border border-indigo-500/30 text-[10px] text-white">
                      <span>
                        {recentAnalysis.expression === 'happy' ? '😊' :
                         recentAnalysis.expression === 'focused' ? '🧐' :
                         recentAnalysis.expression === 'thoughtful' ? '🤔' :
                         recentAnalysis.expression === 'surprised' ? '😮' :
                         recentAnalysis.faceDetected ? '😐' : '⚠️'}
                      </span>
                      <span className="font-semibold text-slate-200">
                        {recentAnalysis.expressionLabel}
                      </span>
                      {recentAnalysis.faceDetected && (
                        <span className="text-cyan-400 font-mono">
                          • {recentAnalysis.eyeContactScore}% eye contact
                          {recentAnalysis.gazeDirection && recentAnalysis.gazeDirection !== 'center'
                            ? ` (${recentAnalysis.gazeDirection})`
                            : ''}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* Priority Camera Integrity Alerts: Out-of-Frame / Multiple Faces / Prohibited Objects */}
              {isCameraActive && !isVideoOff && recentAnalysis && (
                recentAnalysis.multipleFaces ||
                (recentAnalysis.prohibitedObjectsDetected && recentAnalysis.prohibitedObjectsDetected.length > 0) ||
                recentAnalysis.multipleObjectsWarning
              ) ? (
                <div className="absolute top-12 left-3 right-3 bg-rose-950/95 border border-rose-500/60 px-3 py-2 rounded-xl text-center text-[11px] text-rose-200 backdrop-blur-md animate-in fade-in pointer-events-none">
                  <span className="font-bold">⚠️ Integrity Alert: </span>
                  {recentAnalysis.multipleFaces
                    ? `${recentAnalysis.faceCount || 2} people detected in view. `
                    : ''}
                  {recentAnalysis.prohibitedObjectsDetected && recentAnalysis.prohibitedObjectsDetected.length > 0
                    ? `External item detected (${recentAnalysis.prohibitedObjectsDetected.join(', ')}).`
                    : !recentAnalysis.multipleFaces && recentAnalysis.detectedObjects && recentAnalysis.detectedObjects.length > 0
                    ? `Multiple objects in frame (${recentAnalysis.detectedObjects.map((o) => o.label).slice(0, 3).join(', ')}).`
                    : ''}
                </div>
              ) : isCameraActive && !isVideoOff && recentAnalysis && (!recentAnalysis.faceDetected || recentAnalysis.positionStatus === 'out_of_frame') ? (
                <div className="absolute top-12 left-3 right-3 bg-rose-950/90 border border-rose-500/50 px-3 py-2 rounded-xl text-center text-[11px] text-rose-200 backdrop-blur-md animate-in fade-in pointer-events-none">
                  <span className="font-bold">⚠️ Out of Frame:</span> Face is not clearly centered in camera view. Sit directly in front of the lens.
                </div>
              ) : isCameraActive && !isVideoOff && (prolongedAbsenceCount >= 1 || (recentAnalysis && !recentAnalysis.lookingAtCamera && recentAnalysis.positionStatus !== 'centered')) ? (
                <div className="absolute top-12 left-3 right-3 bg-amber-950/90 border border-amber-500/50 px-3 py-1.5 rounded-xl text-center text-[11px] text-amber-300 backdrop-blur-md animate-in fade-in pointer-events-none">
                  <span className="font-semibold">Framing Tip:</span>{' '}
                  {recentAnalysis?.positionStatus !== 'centered' && recentAnalysis?.positionLabel
                    ? `${recentAnalysis.positionLabel}.`
                    : 'Keep gaze focused toward the camera lens.'}
                </div>
              ) : null}

              {/* Bottom overlay: Live Volume Audio Meter & Analysis status */}
              {isCameraActive && (
                <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between pointer-events-none">
                  <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-950/80 backdrop-blur-md border border-slate-800">
                    <span className="text-[10px] font-semibold text-slate-400 uppercase">MIC:</span>
                    <div className="flex items-center gap-0.5 h-3 w-16 bg-slate-800/80 rounded-sm overflow-hidden p-0.5">
                      <div
                        className={`h-full transition-all duration-75 rounded-xs ${
                          micVolumeLevel > 50 ? 'bg-cyan-400' : 'bg-emerald-400'
                        }`}
                        style={{ width: `${Math.min(100, micVolumeLevel)}%` }}
                      />
                    </div>
                  </div>

                  {isAnalyzingFrame && (
                    <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-950/90 border border-cyan-500/40 text-[10px] text-cyan-300">
                      <Activity className="w-3 h-3 animate-spin text-cyan-400" />
                      <span>Checking Framing...</span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {cameraError && (
              <div className="p-2.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-[11px] text-amber-300">
                {cameraError}
              </div>
            )}

            {/* Candidate Controls Bar & AI Expression Trigger */}
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  {/* Mic Start / Stop & Transcribe Toggle */}
                  <button
                    type="button"
                    disabled={isTranscribing}
                    onClick={() => {
                      if (!isListening) startListening();
                      else if (voiceEngine === 'recorder') stopListening();
                      else if (isMicPaused) resumeListening();
                      else pauseListening();
                    }}
                    className={`p-2 rounded-xl border text-xs font-semibold transition-all disabled:opacity-50 ${
                      !isListening || isMicPaused
                        ? 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                        : 'bg-emerald-950/50 text-emerald-300 border-emerald-500/40'
                    }`}
                    title={
                      !isListening
                        ? 'Start Voice Recording'
                        : voiceEngine === 'recorder'
                        ? 'Stop & Transcribe Voice'
                        : isMicPaused
                        ? 'Resume Microphone'
                        : 'Pause Microphone'
                    }
                  >
                    {isTranscribing ? (
                      <Loader2 className="w-4 h-4 text-cyan-400 animate-spin" />
                    ) : !isListening || isMicPaused ? (
                      <MicOff className="w-4 h-4 text-slate-400" />
                    ) : (
                      <Mic className="w-4 h-4 text-emerald-400" />
                    )}
                  </button>

                  {/* Video On/Off Toggle */}
                  <button
                    type="button"
                    onClick={toggleVideo}
                    className={`p-2 rounded-xl border text-xs font-semibold transition-all ${
                      isVideoOff
                        ? 'bg-rose-950/50 text-rose-300 border-rose-500/40'
                        : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                    }`}
                    title={isVideoOff ? 'Start Video Feed' : 'Stop Video Feed'}
                  >
                    {isVideoOff ? <VideoOff className="w-4 h-4 text-rose-400" /> : <Video className="w-4 h-4 text-cyan-400" />}
                  </button>

                  {/* Manual Demeanor & Expression Check button */}
                  {isCameraActive && !isVideoOff && (
                    <button
                      type="button"
                      onClick={captureAndAnalyzeFrame}
                      disabled={isAnalyzingFrame}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all disabled:opacity-50"
                      title="Analyze current facial demeanor and camera presence locally"
                    >
                      <Activity className={`w-3.5 h-3.5 text-cyan-400 ${isAnalyzingFrame ? 'animate-spin' : ''}`} />
                      <span>Check Framing</span>
                    </button>
                  )}
                </div>

                {/* Auto Checkpoint Toggle */}
                {isCameraActive && (
                  <label className="flex items-center gap-1.5 cursor-pointer select-none text-[11px] text-slate-400 hover:text-slate-300">
                    <input
                      type="checkbox"
                      checked={enableAutoPresence}
                      onChange={() => setEnableAutoPresence(!enableAutoPresence)}
                      className="rounded bg-slate-950 border-slate-700 text-indigo-500 focus:ring-0 cursor-pointer accent-indigo-500"
                    />
                    <span>Local Framing Checks</span>
                  </label>
                )}
              </div>

              {/* Privacy & Live Computer Vision Status Footer */}
              <div className="flex flex-col gap-1.5 p-2.5 rounded-xl bg-slate-950/70 border border-slate-800 text-[11px] text-slate-400">
                <div className="flex items-start gap-2">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <span>
                    {recentAnalysis && recentAnalysis.observations?.length > 0
                      ? `${recentAnalysis.observations.join(' • ')}. `
                      : ''}
                    Frames are analyzed locally in your browser; visual cues never leave your device.
                  </span>
                </div>
                {recentAnalysis && (
                  <div className="flex flex-wrap items-center gap-2 pl-5 text-[10px] text-slate-400 tabular-nums">
                    <span>
                      Faces: <strong className={recentAnalysis.multipleFaces ? 'text-rose-300' : 'text-slate-200'}>{recentAnalysis.faceCount ?? (recentAnalysis.faceDetected ? 1 : 0)}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Centering: <strong className="text-sky-300">{presenceSummary?.centeringScore ?? 100}%</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Objects:{' '}
                      <strong className={recentAnalysis.prohibitedObjectsDetected?.length ? 'text-rose-300' : 'text-slate-200'}>
                        {recentAnalysis.detectedObjects && recentAnalysis.detectedObjects.length > 0
                          ? recentAnalysis.detectedObjects.map((o) => o.label).slice(0, 3).join(', ')
                          : 'None'}
                      </strong>
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* STANDARD QUESTION CARD (WHEN CAMERA STUDIO IS NOT ACTIVE)      */}
      {/* ============================================================== */}
      {!cameraModeActive && (
        <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/60 border border-slate-800/80 shadow-xl space-y-5 relative">
          {/* Follow-up indicator banner */}
          {currentQuestion.isFollowUp && (
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-cyan-500/10 border border-cyan-500/30 text-cyan-300 text-xs font-semibold">
              <CornerDownRight className="w-3.5 h-3.5" />
              AI Contextual Follow-Up Probe
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2.5">
              <span className="w-7 h-7 rounded-lg bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center font-bold text-xs">
                Q{currentQuestionIndex + 1}
              </span>
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                {currentQuestion.category || 'Competency Probe'}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <span
                className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded ${
                  currentQuestion.difficulty === 'Easy'
                    ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20'
                    : currentQuestion.difficulty === 'Medium'
                    ? 'bg-amber-500/10 text-amber-400 border border-amber-500/20'
                    : 'bg-rose-500/10 text-rose-400 border border-rose-500/20'
                }`}
              >
                {currentQuestion.difficulty}
              </span>
            </div>
          </div>

          {/* Question Text */}
          <h2 className="text-lg sm:text-xl lg:text-2xl font-bold text-white leading-relaxed tracking-tight">
            {currentQuestion.questionText}
          </h2>

          {/* FEATURE 1: Text-to-Speech Controls for Standard Mode */}
          <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={replayTts}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                title="Read Question Aloud"
              >
                <RotateCcw className="w-3.5 h-3.5 text-cyan-400" />
                <span>Listen / Replay</span>
              </button>

              {isTtsSpeaking && !isTtsPaused ? (
                <button
                  type="button"
                  onClick={pauseTts}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                >
                  <Pause className="w-3.5 h-3.5 text-amber-400" />
                  <span>Pause</span>
                </button>
              ) : isTtsPaused ? (
                <button
                  type="button"
                  onClick={resumeTts}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium border border-slate-700 transition-all"
                >
                  <Play className="w-3.5 h-3.5 text-emerald-400 fill-emerald-400" />
                  <span>Resume</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={toggleTtsMute}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium border transition-all ${
                  isTtsMuted
                    ? 'bg-rose-950/40 text-rose-300 border-rose-500/30'
                    : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                }`}
              >
                {isTtsMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-400" /> : <Volume2 className="w-3.5 h-3.5 text-cyan-400" />}
                <span>{isTtsMuted ? 'Muted' : 'Sound On'}</span>
              </button>
            </div>

            <label className="flex items-center gap-2 cursor-pointer select-none text-xs text-slate-400 hover:text-slate-300">
              <input
                type="checkbox"
                checked={autoSpeak}
                onChange={toggleAutoSpeak}
                className="rounded bg-slate-950 border-slate-700 text-indigo-500 focus:ring-0 cursor-pointer accent-indigo-500"
              />
              <span className="text-[11px]">Auto-read aloud</span>
            </label>
          </div>

          {/* Evaluation Focus Hint Toggle */}
          <div>
            <button
              onClick={() => setShowCriteriaHint(!showCriteriaHint)}
              className="inline-flex items-center gap-1.5 text-xs text-indigo-400 hover:text-indigo-300 font-medium transition-colors"
            >
              <Lightbulb className="w-3.5 h-3.5" />
              {showCriteriaHint ? 'Hide Evaluator Expectations' : 'View What Interviewer Is Looking For'}
            </button>

            {showCriteriaHint && (
              <div className="mt-3 p-4 rounded-2xl bg-indigo-950/20 border border-indigo-500/20 space-y-2 animate-in fade-in duration-200">
                {currentQuestion.contextHint && (
                  <p className="text-xs text-indigo-300 italic">{currentQuestion.contextHint}</p>
                )}
                {currentQuestion.expectedCriteria && currentQuestion.expectedCriteria.length > 0 && (
                  <div className="space-y-1">
                    <span className="text-[11px] font-semibold text-slate-300 uppercase tracking-wider block">
                      Core Evaluation Criteria:
                    </span>
                    <ul className="list-disc list-inside space-y-1 text-xs text-slate-300">
                      {currentQuestion.expectedCriteria.map((c, i) => (
                        <li key={i}>{c}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* FEATURE 2: SPEECH-TO-TEXT & ANSWER WORKSTATION                  */}
      {/* ============================================================== */}
      <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/60 border border-slate-800/80 shadow-xl space-y-4">
        {/* Workspace Toolbar: Speech Recognition Controls & Text Editing */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            {/* Primary Mic Button */}
            {!isListening ? (
              <button
                type="button"
                disabled={isTranscribing}
                onClick={startListening}
                className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white shadow-md shadow-indigo-600/20 transition-all disabled:opacity-60"
              >
                {isTranscribing ? (
                  <Loader2 className="w-4 h-4 text-cyan-300 animate-spin" />
                ) : (
                  <Mic className="w-4 h-4 text-cyan-300" />
                )}
                <span>
                  {isTranscribing
                    ? 'Transcribing Speech...'
                    : voiceEngine === 'recorder'
                    ? 'Record Voice Answer'
                    : 'Start Live Speech (STT)'}
                </span>
              </button>
            ) : !isMicPaused ? (
              <>
                <button
                  type="button"
                  onClick={pauseListening}
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-amber-500 hover:bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20 transition-all"
                  title="Pause voice recording"
                >
                  <Pause className="w-4 h-4 text-slate-950 fill-slate-950" />
                  <span>Pause</span>
                </button>

                <button
                  type="button"
                  onClick={stopListening}
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-rose-600 hover:bg-rose-500 text-white shadow-md shadow-rose-600/20 transition-all"
                  title={voiceEngine === 'recorder' ? 'Stop & transcribe audio to text' : 'Stop live transcription'}
                >
                  <Square className="w-4 h-4 fill-white" />
                  <span>{voiceEngine === 'recorder' ? 'Stop & Transcribe' : 'Stop Recording'}</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  onClick={resumeListening}
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20 transition-all"
                  title="Resume voice recording"
                >
                  <Play className="w-4 h-4 fill-white" />
                  <span>Resume Recording</span>
                </button>

                <button
                  type="button"
                  onClick={stopListening}
                  className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs font-semibold bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-all"
                  title="Finish & insert transcript"
                >
                  <Square className="w-4 h-4" />
                  <span>{voiceEngine === 'recorder' ? 'Finish & Transcribe' : 'Finish Voice'}</span>
                </button>
              </>
            )}

            {/* Clear Button */}
            {userAnswer.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setUserAnswer('');
                  setUsedTyped(false);
                  resetTelemetry();
                  if (currentQuestion) {
                    storage.clearAnswerDraft(userId, currentQuestion.id);
                  }
                }}
                className="p-2.5 rounded-xl text-slate-400 hover:text-rose-400 hover:bg-slate-800 border border-transparent hover:border-slate-700 transition-colors"
                title="Clear Answer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}

            {/* Voice Capture Engine Toggle: Mic Recorder (AI) vs Live Browser Speech */}
            <div className="flex items-center bg-slate-950 p-1 rounded-xl border border-slate-800 text-[11px]">
              <button
                type="button"
                disabled={!isRecorderSupported || isTranscribing}
                onClick={() => handleSwitchVoiceEngine('recorder')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all disabled:opacity-40 ${
                  voiceEngine === 'recorder'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Record clear microphone audio and transcribe via AI (Recommended for mobile & all browsers)"
              >
                Mic Recorder (AI)
              </button>
              <button
                type="button"
                disabled={!isSpeechSupported || isTranscribing}
                onClick={() => handleSwitchVoiceEngine('speech')}
                className={`px-2.5 py-1 rounded-lg font-semibold transition-all disabled:opacity-40 ${
                  voiceEngine === 'speech'
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
                title="Live streaming browser dictation"
              >
                Live Speech
              </button>
            </div>

            {/* Mic Status Indicator Badge */}
            <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-950/80 border border-slate-800 text-[11px]">
              {isTranscribing ? (
                <>
                  <Loader2 className="w-3 h-3 text-cyan-400 animate-spin" />
                  <span className="font-semibold text-cyan-300">Transcribing Audio...</span>
                </>
              ) : isListening && !isMicPaused ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                  <span className="font-semibold text-rose-300">Mic ON (Recording)</span>
                </>
              ) : isListening && isMicPaused ? (
                <>
                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                  <span className="font-semibold text-amber-300">Mic Paused</span>
                </>
              ) : (
                <>
                  <span className="w-2 h-2 rounded-full bg-slate-500" />
                  <span className="text-slate-400">
                    {isRecorderSupported || isSpeechSupported ? 'Mic Ready • Typing Active' : 'Typing Active (Mic Unsupported)'}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* Counts & Keyboard Shortcuts */}
          <div className="flex items-center gap-3 text-xs text-slate-400 flex-wrap tabular-nums">
            <span>
              <strong className="text-slate-200">{wordCount}</strong> words
            </span>
            <span>•</span>
            <span>
              <strong className="text-slate-200">{charCount}</strong> characters
            </span>
            <span className="hidden sm:inline">•</span>
            <span className="hidden sm:inline">
              Press <kbd className="bg-slate-800 px-1.5 py-0.5 rounded text-[10px]">Ctrl+Enter</kbd> to submit
            </span>
          </div>
        </div>

        {/* Permission Denied Notice */}
        {micPermissionDenied && (
          <div className="p-3.5 rounded-xl bg-amber-950/30 border border-amber-500/30 text-amber-300 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
              <span>
                Microphone access was denied in your browser. Click the lock/camera icon in your address bar to allow microphone access, or type your answer below.
              </span>
            </div>
            <button
              type="button"
              onClick={startListening}
              className="text-[11px] underline font-semibold text-amber-200 hover:text-white shrink-0"
            >
              Retry Permission
            </button>
          </div>
        )}

        {/* Speech Error Notice with instant switch helper */}
        {speechError && !micPermissionDenied && (
          <div className="p-3 rounded-xl bg-slate-950 border border-slate-800 text-xs text-slate-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Info className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>{speechError}</span>
            </div>
            {voiceEngine === 'speech' && isRecorderSupported && (
              <button
                type="button"
                onClick={() => handleSwitchVoiceEngine('recorder')}
                className="px-2.5 py-1 rounded-lg bg-indigo-600/20 border border-indigo-500/40 text-indigo-300 text-[11px] font-semibold hover:bg-indigo-600/30 transition-all"
              >
                Switch to Mic Recorder (AI)
              </button>
            )}
          </div>
        )}

        {/* Live Audio Waves Animation when listening */}
        {isListening && !isMicPaused && (
          <div className="p-3 rounded-xl bg-indigo-950/40 border border-indigo-500/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-1 h-4">
                <span className="w-1 bg-cyan-400 h-2 animate-bounce" style={{ animationDelay: '0ms' }} />
                <span className="w-1 bg-indigo-400 h-4 animate-bounce" style={{ animationDelay: '150ms' }} />
                <span className="w-1 bg-cyan-400 h-3 animate-bounce" style={{ animationDelay: '300ms' }} />
                <span className="w-1 bg-indigo-400 h-5 animate-bounce" style={{ animationDelay: '450ms' }} />
              </div>
              <span className="text-xs text-cyan-300 font-medium">
                {voiceEngine === 'recorder'
                  ? 'Recording your voice clearly. Speak naturally, then click "Stop & Transcribe" to convert speech to text.'
                  : 'Live speech transcribing to text below. Edit, pause, or type additional points anytime.'}
              </span>
            </div>

            <div className="hidden sm:flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] text-slate-400 uppercase font-semibold">Volume:</span>
              <div className="w-16 h-2 bg-slate-800 rounded-full overflow-hidden">
                <div
                  className="h-full bg-cyan-400 transition-all duration-75"
                  style={{ width: `${Math.min(100, micVolumeLevel)}%` }}
                />
              </div>
            </div>
          </div>
        )}

        {/* Transcribing Indicator Banner */}
        {isTranscribing && (
          <div className="p-3 rounded-xl bg-cyan-950/30 border border-cyan-500/40 flex items-center gap-2.5 text-xs text-cyan-300">
            <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
            <span>Converting recorded speech into text via AI transcription...</span>
          </div>
        )}

        {/* Paused state notice */}
        {isListening && isMicPaused && (
          <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/30 flex items-center justify-between gap-3 text-xs text-amber-300">
            <span>Voice recording is paused. Edit your answer or click &ldquo;Resume Recording&rdquo; when ready.</span>
            <button
              type="button"
              onClick={resumeListening}
              className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 text-xs font-bold"
            >
              Resume
            </button>
          </div>
        )}

        {/* Answer Text Area (Transcribed Speech + Typed Input) */}
        <div className="relative">
          <textarea
            value={userAnswer}
            onChange={(e) => {
              setUserAnswer(e.target.value);
              setUsedTyped(true);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                handleSubmitAnswer();
              }
            }}
            placeholder="Your spoken or typed response appears here. Review, edit, or refine before submitting for AI evaluation..."
            rows={7}
            className="w-full bg-slate-950 border border-slate-700/80 rounded-2xl p-4 text-sm text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-indigo-500 transition-all leading-relaxed font-sans"
          />

          {interimTranscript && (
            <div className="mt-2 text-xs text-cyan-300 bg-slate-950/95 p-2.5 rounded-xl border border-cyan-500/30 italic flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-cyan-400 shrink-0" />
              <span>Transcribing: &ldquo;{interimTranscript}&rdquo;</span>
            </div>
          )}
        </div>

        {/* Live Speaking Analysis Panel (Real Measured Telemetry) */}
        {(userAnswer.trim().length > 0 || speechTelemetry.usedVoice) && (
          <div className="p-4 rounded-2xl bg-slate-950/75 border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-200">
                <Gauge className="w-4 h-4 text-cyan-400" />
                <span>Live Speaking Coach</span>
              </div>
              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-indigo-500/15 text-indigo-300 border border-indigo-500/30">
                {liveSpeakingMetrics.clarityLabel} ({liveSpeakingMetrics.clarityScore}/100)
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs tabular-nums">
              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Speaking Pace</div>
                <div className="font-bold text-slate-100 mt-0.5">
                  {liveSpeakingMetrics.wordsPerMinute !== null
                    ? `${liveSpeakingMetrics.wordsPerMinute} WPM`
                    : '— WPM'}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Filler Words</div>
                <div
                  className={`font-bold mt-0.5 ${
                    liveSpeakingMetrics.fillerWordCount === 0
                      ? 'text-emerald-400'
                      : liveSpeakingMetrics.fillerWordCount <= 2
                      ? 'text-amber-400'
                      : 'text-rose-400'
                  }`}
                >
                  {liveSpeakingMetrics.fillerWordCount}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Long Pauses (&gt;1.5s)</div>
                <div className="font-bold text-slate-100 mt-0.5">
                  {liveSpeakingMetrics.pauseCount}
                  {liveSpeakingMetrics.longestPauseSeconds > 0 && (
                    <span className="text-[10px] text-slate-400 font-normal ml-1">
                      (max {liveSpeakingMetrics.longestPauseSeconds.toFixed(1)}s)
                    </span>
                  )}
                </div>
              </div>

              <div className="p-2.5 rounded-xl bg-slate-900/70 border border-slate-800/80">
                <div className="text-[10px] uppercase text-slate-400 font-semibold">Speech Time</div>
                <div className="font-bold text-slate-100 mt-0.5">
                  {liveSpeakingMetrics.speakingDurationSeconds}s
                </div>
              </div>
            </div>

            {liveSpeakingMetrics.fillerWordsFound.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="text-slate-400 font-semibold">Detected Fillers:</span>
                {liveSpeakingMetrics.fillerWordsFound.slice(0, 6).map((item) => (
                  <span
                    key={item.word}
                    className="px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/30 text-amber-300 font-mono"
                  >
                    &ldquo;{item.word}&rdquo; × {item.count}
                  </span>
                ))}
              </div>
            )}

            {liveSpeakingMetrics.tips.length > 0 && (
              <p className="text-[11px] text-slate-300 leading-relaxed flex items-start gap-2">
                <Lightbulb className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
                <span>{liveSpeakingMetrics.tips[0]}</span>
              </p>
            )}
          </div>
        )}

        {/* Action Controls */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
          <div className="text-xs text-slate-500">
            {currentQuestion.evaluationScore !== null && currentQuestion.evaluationScore !== undefined ? (
              <span className="text-emerald-400 font-medium flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5" />
                Evaluated: {currentQuestion.evaluationScore}/100
              </span>
            ) : (
              <span>Candidate answer pending</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {currentQuestion.evaluationData && (
              <button
                type="button"
                onClick={() => setShowEvaluationModal(true)}
                className="min-h-[42px] px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold border border-slate-700 transition-all"
              >
                Review Score Feedback
              </button>
            )}

            <button
              type="button"
              onClick={handleSubmitAnswer}
              disabled={submitting || !userAnswer.trim()}
              className="min-h-[44px] flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-500 hover:from-indigo-500 hover:to-indigo-400 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
            >
              {submitting ? (
                <>
                  <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                  <span>Evaluating Answer via AI...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Submit Answer & Evaluate</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Immediate Evaluation Feedback Modal / Drawer */}
      {showEvaluationModal && currentEvaluation && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl w-full max-w-3xl max-h-[90vh] overflow-y-auto shadow-2xl flex flex-col">
            {/* Modal Header */}
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-800 bg-slate-900/90 sticky top-0 z-10 backdrop-blur-md">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 flex items-center justify-center font-bold">
                  <Award className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-100 text-base">
                    Question Evaluation & Analysis
                  </h3>
                  <p className="text-xs text-slate-400">
                    Comprehensive AI critique calibrated to {session.experienceLevel} {session.jobTitle}
                  </p>
                </div>
              </div>

              {/* Overall Score Badge */}
              <div
                className={`flex items-center gap-2 px-4 py-1.5 rounded-full border ${
                  currentEvaluation.overallScore >= 80
                    ? 'bg-emerald-950/40 border-emerald-500/40 text-emerald-400'
                    : currentEvaluation.overallScore >= 60
                    ? 'bg-amber-950/40 border-amber-500/40 text-amber-400'
                    : 'bg-rose-950/40 border-rose-500/40 text-rose-400'
                }`}
              >
                <span className="text-xl font-extrabold">{currentEvaluation.overallScore}</span>
                <span className="text-[10px] uppercase font-bold tracking-wider">/ 100</span>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 space-y-6 flex-1 text-slate-200 text-xs leading-relaxed">
              {/* Verdict Summary */}
              <div className="p-4 rounded-2xl bg-slate-950/60 border border-slate-800 space-y-2">
                <div className="font-bold text-sm text-indigo-300">Evaluator Verdict</div>
                <p className="text-slate-300">{currentEvaluation.shortExplanation}</p>
              </div>

              {/* 3 Pillar Scores */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-2xl bg-slate-950/40 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 text-[11px] font-semibold">Relevance & Correctness</span>
                    <span className="font-bold text-indigo-400">{currentEvaluation.relevanceScore}%</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-indigo-500 h-full"
                      style={{ width: `${currentEvaluation.relevanceScore}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 line-clamp-3">
                    {currentEvaluation.relevanceAndCorrectness}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950/40 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 text-[11px] font-semibold">Clarity & Communication</span>
                    <span className="font-bold text-cyan-400">{currentEvaluation.clarityScore}%</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-cyan-500 h-full"
                      style={{ width: `${currentEvaluation.clarityScore}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 line-clamp-3">
                    {currentEvaluation.clarityAndCommunication}
                  </p>
                </div>

                <div className="p-3.5 rounded-2xl bg-slate-950/40 border border-slate-800 space-y-1">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400 text-[11px] font-semibold">Depth of Explanation</span>
                    <span className="font-bold text-emerald-400">{currentEvaluation.depthScore}%</span>
                  </div>
                  <div className="w-full bg-slate-800 h-1.5 rounded-full overflow-hidden">
                    <div
                      className="bg-emerald-500 h-full"
                      style={{ width: `${currentEvaluation.depthScore}%` }}
                    />
                  </div>
                  <p className="text-[11px] text-slate-400 pt-1 line-clamp-3">
                    {currentEvaluation.depthOfExplanation}
                  </p>
                </div>
              </div>

              {/* Strengths & Weaknesses */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Strengths */}
                <div className="p-4 rounded-2xl bg-emerald-950/20 border border-emerald-500/20 space-y-2">
                  <div className="flex items-center gap-1.5 text-emerald-400 font-bold text-xs uppercase tracking-wider">
                    <CheckCircle2 className="w-4 h-4" />
                    Observed Strengths
                  </div>
                  <ul className="space-y-1.5 text-slate-300">
                    {currentEvaluation.strengths.map((str, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-emerald-400 mt-0.5">•</span>
                        <span>{str}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Weaknesses */}
                <div className="p-4 rounded-2xl bg-amber-950/20 border border-amber-500/20 space-y-2">
                  <div className="flex items-center gap-1.5 text-amber-400 font-bold text-xs uppercase tracking-wider">
                    <AlertTriangle className="w-4 h-4" />
                    Gaps & Missing Points
                  </div>
                  <ul className="space-y-1.5 text-slate-300">
                    {currentEvaluation.weaknesses.map((w, i) => (
                      <li key={i} className="flex items-start gap-1.5">
                        <span className="text-amber-400 mt-0.5">•</span>
                        <span>{w}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Actionable Improvement Tips */}
              <div className="p-4 rounded-2xl bg-indigo-950/20 border border-indigo-500/20 space-y-2">
                <div className="flex items-center gap-1.5 text-indigo-400 font-bold text-xs uppercase tracking-wider">
                  <Sparkles className="w-4 h-4" />
                  Targeted Improvement Recommendations
                </div>
                <ul className="space-y-1 text-slate-300">
                  {currentEvaluation.improvements.map((tip, i) => (
                    <li key={i} className="flex items-start gap-1.5">
                      <span className="text-indigo-400 font-bold">→</span>
                      <span>{tip}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Model Answer Toggle Accordion */}
              <div className="border border-slate-800 rounded-2xl overflow-hidden bg-slate-950/40">
                <button
                  type="button"
                  onClick={() => setShowModelAnswer(!showModelAnswer)}
                  className="w-full p-4 flex items-center justify-between text-left text-xs font-semibold text-slate-200 hover:bg-slate-900/60 transition-colors"
                >
                  <span className="flex items-center gap-2 text-cyan-400">
                    <BookOpen className="w-4 h-4" />
                    View Exemplary Model Answer
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-400 transition-transform ${
                      showModelAnswer ? 'rotate-180' : ''
                    }`}
                  />
                </button>
                {showModelAnswer && (
                  <div className="p-4 pt-0 border-t border-slate-800/60 text-slate-300 text-xs leading-relaxed space-y-2 whitespace-pre-line animate-in fade-in duration-150">
                    <p>{currentEvaluation.modelAnswer}</p>
                  </div>
                )}
              </div>

              {/* Contextual Follow-up Alert if generated */}
              {currentEvaluation.shouldFollowUp && currentEvaluation.followUpQuestion && (
                <div className="p-4 rounded-2xl bg-cyan-950/30 border border-cyan-500/40 space-y-1 text-cyan-300">
                  <div className="font-bold flex items-center gap-2 text-sm text-cyan-200">
                    <Sparkles className="w-4 h-4" />
                    Interviewer Probing Follow-Up Ready
                  </div>
                  <p className="text-xs text-slate-300">
                    Based on your response, the AI generated a contextual follow-up question to probe deeper.
                  </p>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 border-t border-slate-800 bg-slate-900/90 flex items-center justify-end gap-3 sticky bottom-0 z-10 backdrop-blur-md">
              <button
                type="button"
                onClick={() => setShowEvaluationModal(false)}
                className="px-4 py-2 rounded-xl border border-slate-700 text-slate-300 hover:text-white text-xs font-semibold transition-all"
              >
                Close Feedback
              </button>

              <button
                type="button"
                onClick={handleProceedToNext}
                disabled={submittingNext}
                className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold shadow-lg shadow-indigo-600/30 transition-all disabled:opacity-50"
              >
                {submittingNext ? (
                  <>
                    <div className="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                    <span>Generating Next Question...</span>
                  </>
                ) : isLastQuestion && (!currentEvaluation.shouldFollowUp || currentQuestion.isFollowUp) ? (
                  <>
                    <span>Finish Interview & Generate Assessment</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                ) : (
                  <>
                    <span>Proceed to Next Question</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
