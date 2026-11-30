import { useState, useEffect, useRef, useCallback } from 'react';

interface IWindow extends Window {
  webkitSpeechRecognition?: any;
  SpeechRecognition?: any;
}

export type MicPermissionStatus = 'prompt' | 'granted' | 'denied' | 'unsupported';

export interface SpeechTelemetry {
  speakingDurationSeconds: number;
  spokenWordsCount: number;
  pauseCount: number;
  longestPauseSeconds: number;
  usedVoice: boolean;
}

export interface UseSpeechRecognitionOptions {
  onFinalChunk?: (chunk: string) => void;
  lang?: string;
}

export interface UseSpeechRecognitionReturn {
  isSupported: boolean;
  isListening: boolean;
  isPaused: boolean;
  permissionStatus: MicPermissionStatus;
  interimTranscript: string;
  volumeLevel: number;
  error: string | null;
  telemetry: SpeechTelemetry;
  startListening: () => Promise<boolean>;
  pauseListening: () => void;
  resumeListening: () => void;
  stopListening: () => void;
  resetTelemetry: () => void;
  clearError: () => void;
}

const INITIAL_TELEMETRY: SpeechTelemetry = {
  speakingDurationSeconds: 0,
  spokenWordsCount: 0,
  pauseCount: 0,
  longestPauseSeconds: 0,
  usedVoice: false,
};

export function useSpeechRecognition(
  options?: UseSpeechRecognitionOptions
): UseSpeechRecognitionReturn {
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [isListening, setIsListening] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [permissionStatus, setPermissionStatus] = useState<MicPermissionStatus>('prompt');
  const [interimTranscript, setInterimTranscript] = useState<string>('');
  const [volumeLevel, setVolumeLevel] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<SpeechTelemetry>(INITIAL_TELEMETRY);

  const recognitionRef = useRef<any>(null);
  const shouldListenRef = useRef<boolean>(false);
  const isPausedRef = useRef<boolean>(false);
  const onFinalChunkRef = useRef<((chunk: string) => void) | undefined>(options?.onFinalChunk);

  useEffect(() => {
    onFinalChunkRef.current = options?.onFinalChunk;
  }, [options?.onFinalChunk]);

  // Interim & deduplication refs so unfinalized speech is never dropped on stop/pause/onend
  const interimTranscriptRef = useRef<string>('');
  const committedInCycleRef = useRef<Set<string>>(new Set());
  const lastCommittedChunkRef = useRef<string>('');
  const processedIndicesRef = useRef<Set<number>>(new Set());
  const activityFadeTimerRef = useRef<number | null>(null);

  // Live timing telemetry refs
  const lastSpeechActivityAtRef = useRef<number | null>(null);
  const activeListenStartRef = useRef<number | null>(null);
  const accumulatedListenMsRef = useRef<number>(0);
  const spokenWordsRef = useRef<number>(0);
  const pauseCountRef = useRef<number>(0);
  const longestPauseSecRef = useRef<number>(0);
  const usedVoiceRef = useRef<boolean>(false);

  const syncTelemetryState = useCallback(() => {
    let totalMs = accumulatedListenMsRef.current;
    if (activeListenStartRef.current && !isPausedRef.current) {
      totalMs += Date.now() - activeListenStartRef.current;
    }
    setTelemetry({
      speakingDurationSeconds: Math.round(totalMs / 1000),
      spokenWordsCount: spokenWordsRef.current,
      pauseCount: pauseCountRef.current,
      longestPauseSeconds: Number(longestPauseSecRef.current.toFixed(1)),
      usedVoice: usedVoiceRef.current,
    });
  }, []);

  const commitChunk = useCallback(
    (rawChunk: string) => {
      const cleaned = rawChunk.replace(/\s+/g, ' ').trim();
      if (!cleaned) return;

      // Prevent duplicate mobile Chrome Android re-emissions of exact trailing phrase
      const normalized = cleaned.toLowerCase();
      if (normalized === lastCommittedChunkRef.current) {
        return;
      }
      if (committedInCycleRef.current.has(normalized) && normalized.split(' ').length >= 2) {
        return;
      }

      committedInCycleRef.current.add(normalized);
      lastCommittedChunkRef.current = normalized;

      const words = cleaned.split(/\s+/).filter(Boolean).length;
      spokenWordsRef.current += words;
      usedVoiceRef.current = true;
      onFinalChunkRef.current?.(cleaned);
      syncTelemetryState();
    },
    [syncTelemetryState]
  );

  const flushPendingInterim = useCallback(() => {
    const pending = interimTranscriptRef.current.trim();
    interimTranscriptRef.current = '';
    setInterimTranscript('');
    if (pending) {
      commitChunk(pending);
    }
  }, [commitChunk]);

  const pulseVoiceMeter = useCallback((peak: number) => {
    setVolumeLevel(peak);
    if (activityFadeTimerRef.current !== null) {
      window.clearTimeout(activityFadeTimerRef.current);
    }
    activityFadeTimerRef.current = window.setTimeout(() => {
      if (shouldListenRef.current && !isPausedRef.current) {
        setVolumeLevel(18);
      } else {
        setVolumeLevel(0);
      }
    }, 350);
  }, []);

  // Tick speaking duration every second while actively listening & unpaused
  useEffect(() => {
    if (!isListening || isPaused) return;
    const interval = setInterval(() => {
      syncTelemetryState();
    }, 1000);
    return () => clearInterval(interval);
  }, [isListening, isPaused, syncTelemetryState]);

  // Check microphone permission status passively via Permissions API (never call getUserMedia here,
  // because simultaneous getUserMedia + SpeechRecognition locks the mic channel on Android Chrome)
  useEffect(() => {
    if (typeof navigator !== 'undefined' && navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'microphone' as PermissionName })
        .then((status) => {
          if (status.state === 'granted') setPermissionStatus('granted');
          else if (status.state === 'denied') setPermissionStatus('denied');
          else setPermissionStatus('prompt');

          status.onchange = () => {
            if (status.state === 'granted') setPermissionStatus('granted');
            else if (status.state === 'denied') setPermissionStatus('denied');
            else setPermissionStatus('prompt');
          };
        })
        .catch(() => {
          // Ignore if querying 'microphone' is unsupported
        });
    }
  }, []);

  // Initialize SpeechRecognition instance
  useEffect(() => {
    const win = (typeof window !== 'undefined' ? window : {}) as unknown as IWindow;
    const SpeechRecognitionClass = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRecognitionClass) {
      setIsSupported(false);
      setPermissionStatus('unsupported');
      return;
    }

    setIsSupported(true);
    const recognition = new SpeechRecognitionClass();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.lang = options?.lang || 'en-US';

    recognition.onstart = () => {
      setPermissionStatus('granted');
      setIsListening(true);
      setError(null);
      setVolumeLevel(18);
      if (!activeListenStartRef.current && !isPausedRef.current) {
        activeListenStartRef.current = Date.now();
      }
    };

    recognition.onspeechstart = () => {
      if (!isPausedRef.current) {
        const now = Date.now();
        if (lastSpeechActivityAtRef.current !== null) {
          const gapSec = (now - lastSpeechActivityAtRef.current) / 1000;
          if (gapSec >= 1.5 && gapSec < 60) {
            pauseCountRef.current += 1;
            if (gapSec > longestPauseSecRef.current) {
              longestPauseSecRef.current = gapSec;
            }
            syncTelemetryState();
          }
        }
        lastSpeechActivityAtRef.current = now;
        pulseVoiceMeter(68);
      }
    };

    recognition.onspeechend = () => {
      if (shouldListenRef.current && !isPausedRef.current) {
        lastSpeechActivityAtRef.current = Date.now();
        setVolumeLevel(18);
      }
    };

    recognition.onresult = (event: any) => {
      if (isPausedRef.current) return;

      const now = Date.now();
      if (lastSpeechActivityAtRef.current !== null) {
        const gapSec = (now - lastSpeechActivityAtRef.current) / 1000;
        if (gapSec >= 1.5 && gapSec < 60) {
          pauseCountRef.current += 1;
          if (gapSec > longestPauseSecRef.current) {
            longestPauseSecRef.current = gapSec;
          }
        }
      }
      lastSpeechActivityAtRef.current = now;
      usedVoiceRef.current = true;
      pulseVoiceMeter(78);

      let currentInterim = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        const item = event.results[i];
        const transcript = (item?.[0]?.transcript || '').trim();
        if (!transcript) continue;

        if (item.isFinal) {
          if (!processedIndicesRef.current.has(i)) {
            processedIndicesRef.current.add(i);
            interimTranscriptRef.current = '';
            commitChunk(transcript);
          }
        } else {
          currentInterim = currentInterim ? `${currentInterim} ${transcript}` : transcript;
        }
      }

      interimTranscriptRef.current = currentInterim.trim();
      setInterimTranscript(interimTranscriptRef.current);
      syncTelemetryState();
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        setPermissionStatus('denied');
        setError('Microphone permission was denied. Allow microphone access or switch to AI Mic Recorder.');
        setIsListening(false);
        setIsPaused(false);
        setVolumeLevel(0);
        shouldListenRef.current = false;
      } else if (event.error === 'no-speech') {
        // Silence interval — keep listening if user hasn't stopped
      } else if (event.error === 'audio-capture') {
        setError('Browser speech capture could not access your microphone. Try "Mic Recorder (AI)" mode.');
      } else if (event.error === 'network') {
        setError('Live Speech engine could not reach the speech service. Switch to "Mic Recorder (AI)" or type below.');
      } else if (event.error !== 'aborted') {
        setError(`Speech engine notice (${event.error}). You can switch to "Mic Recorder (AI)" anytime.`);
      }
    };

    recognition.onend = () => {
      // Save any unfinalized interim words before browser resets results
      flushPendingInterim();
      processedIndicesRef.current.clear();
      committedInCycleRef.current.clear();

      if (shouldListenRef.current && !isPausedRef.current) {
        try {
          recognition.start();
        } catch {
          window.setTimeout(() => {
            if (shouldListenRef.current && !isPausedRef.current && recognitionRef.current) {
              try {
                recognitionRef.current.start();
              } catch {
                setIsListening(false);
                setVolumeLevel(0);
              }
            }
          }, 180);
        }
      } else if (!isPausedRef.current) {
        setIsListening(false);
        setVolumeLevel(0);
      }
    };

    recognitionRef.current = recognition;

    return () => {
      shouldListenRef.current = false;
      if (activityFadeTimerRef.current !== null) {
        window.clearTimeout(activityFadeTimerRef.current);
      }
      if (recognitionRef.current) {
        try {
          recognitionRef.current.abort();
        } catch {
          // ignore
        }
        recognitionRef.current = null;
      }
    };
  }, [options?.lang, commitChunk, flushPendingInterim, pulseVoiceMeter, syncTelemetryState]);

  const startListening = useCallback(async (): Promise<boolean> => {
    if (!recognitionRef.current) {
      setError('Live browser speech recognition is unavailable here. Use "Mic Recorder (AI)" or type your answer.');
      return false;
    }

    setError(null);
    shouldListenRef.current = true;
    isPausedRef.current = false;
    setIsPaused(false);
    processedIndicesRef.current.clear();
    committedInCycleRef.current.clear();
    lastCommittedChunkRef.current = '';
    interimTranscriptRef.current = '';
    setInterimTranscript('');

    activeListenStartRef.current = Date.now();
    lastSpeechActivityAtRef.current = Date.now();
    usedVoiceRef.current = true;
    syncTelemetryState();

    // Call recognition.start() synchronously before any awaits so mobile/desktop browsers preserve user gesture!
    try {
      recognitionRef.current.start();
      setIsListening(true);
      setVolumeLevel(18);
      return true;
    } catch {
      try {
        recognitionRef.current.stop();
        window.setTimeout(() => {
          if (shouldListenRef.current && recognitionRef.current) {
            try {
              recognitionRef.current.start();
              setIsListening(true);
              setVolumeLevel(18);
            } catch (err: any) {
              setError(err.message || 'Could not start browser speech capture. Switch to "Mic Recorder (AI)".');
            }
          }
        }, 160);
        return true;
      } catch (err: any) {
        setError(err.message || 'Could not start speech recognition.');
        return false;
      }
    }
  }, [syncTelemetryState]);

  const pauseListening = useCallback(() => {
    flushPendingInterim();
    if (activeListenStartRef.current) {
      accumulatedListenMsRef.current += Date.now() - activeListenStartRef.current;
      activeListenStartRef.current = null;
    }
    lastSpeechActivityAtRef.current = null;
    isPausedRef.current = true;
    setIsPaused(true);
    setVolumeLevel(0);
    syncTelemetryState();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }
  }, [flushPendingInterim, syncTelemetryState]);

  const resumeListening = useCallback(() => {
    if (!shouldListenRef.current) {
      startListening();
      return;
    }

    isPausedRef.current = false;
    setIsPaused(false);
    processedIndicesRef.current.clear();
    committedInCycleRef.current.clear();
    activeListenStartRef.current = Date.now();
    lastSpeechActivityAtRef.current = Date.now();

    try {
      recognitionRef.current?.start();
      setIsListening(true);
      setVolumeLevel(18);
    } catch {
      // ignore
    }
  }, [startListening]);

  const stopListening = useCallback(() => {
    flushPendingInterim();
    if (activeListenStartRef.current) {
      accumulatedListenMsRef.current += Date.now() - activeListenStartRef.current;
      activeListenStartRef.current = null;
    }
    lastSpeechActivityAtRef.current = null;
    shouldListenRef.current = false;
    isPausedRef.current = false;
    setIsListening(false);
    setIsPaused(false);
    setVolumeLevel(0);
    syncTelemetryState();

    if (recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {
        // ignore
      }
    }

    processedIndicesRef.current.clear();
    committedInCycleRef.current.clear();
    lastCommittedChunkRef.current = '';
  }, [flushPendingInterim, syncTelemetryState]);

  const resetTelemetry = useCallback(() => {
    accumulatedListenMsRef.current = 0;
    activeListenStartRef.current = isListening && !isPaused ? Date.now() : null;
    lastSpeechActivityAtRef.current = null;
    spokenWordsRef.current = 0;
    pauseCountRef.current = 0;
    longestPauseSecRef.current = 0;
    usedVoiceRef.current = isListening;
    lastCommittedChunkRef.current = '';
    committedInCycleRef.current.clear();
    setTelemetry({
      speakingDurationSeconds: 0,
      spokenWordsCount: 0,
      pauseCount: 0,
      longestPauseSeconds: 0,
      usedVoice: isListening,
    });
  }, [isListening, isPaused]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isSupported,
    isListening,
    isPaused,
    permissionStatus,
    interimTranscript,
    volumeLevel,
    error,
    telemetry,
    startListening,
    pauseListening,
    resumeListening,
    stopListening,
    resetTelemetry,
    clearError,
  };
}
