import { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import { MicPermissionStatus, SpeechTelemetry } from './useSpeechRecognition';

export interface UseAudioRecorderOptions {
  onTranscript?: (text: string) => void;
}

export interface UseAudioRecorderReturn {
  isSupported: boolean;
  isRecording: boolean;
  isPaused: boolean;
  isTranscribing: boolean;
  permissionStatus: MicPermissionStatus;
  volumeLevel: number;
  error: string | null;
  telemetry: SpeechTelemetry;
  startRecording: () => Promise<boolean>;
  pauseRecording: () => void;
  resumeRecording: () => void;
  stopAndTranscribe: () => Promise<string>;
  cancelRecording: () => void;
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

function pickSupportedAudioMimeType(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
    'audio/ogg',
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Failed to encode audio recording.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read recorded audio data.'));
    reader.readAsDataURL(blob);
  });
}

export function useAudioRecorder(options?: UseAudioRecorderOptions): UseAudioRecorderReturn {
  const [isSupported] = useState<boolean>(
    typeof window !== 'undefined' &&
      Boolean(navigator.mediaDevices?.getUserMedia) &&
      typeof MediaRecorder !== 'undefined'
  );
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isTranscribing, setIsTranscribing] = useState<boolean>(false);
  const [permissionStatus, setPermissionStatus] = useState<MicPermissionStatus>(
    typeof window !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia)
      ? 'prompt'
      : 'unsupported'
  );
  const [volumeLevel, setVolumeLevel] = useState<number>(0);
  const [error, setError] = useState<string | null>(null);
  const [telemetry, setTelemetry] = useState<SpeechTelemetry>(INITIAL_TELEMETRY);

  const onTranscriptRef = useRef(options?.onTranscript);
  useEffect(() => {
    onTranscriptRef.current = options?.onTranscript;
  }, [options?.onTranscript]);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const mimeTypeRef = useRef<string>('audio/webm');
  const isPausedRef = useRef<boolean>(false);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const pauseMonitorTimerRef = useRef<number | null>(null);

  const activeStartRef = useRef<number | null>(null);
  const accumulatedMsRef = useRef<number>(0);
  const spokenWordsRef = useRef<number>(0);
  const pauseCountRef = useRef<number>(0);
  const longestPauseSecRef = useRef<number>(0);
  const usedVoiceRef = useRef<boolean>(false);

  // Adaptive RMS silence/pause tracking refs
  const ambientSamplesRef = useRef<number[]>([]);
  const ambientBaselineRef = useRef<number>(0.008);
  const hasSpokenInSegmentRef = useRef<boolean>(false);
  const silenceStartedAtRef = useRef<number | null>(null);

  const PAUSE_THRESHOLD_MS = 1500;

  const finalizePendingSilence = useCallback((minDurationMs = PAUSE_THRESHOLD_MS) => {
    if (silenceStartedAtRef.current !== null && hasSpokenInSegmentRef.current) {
      const silentMs = Date.now() - silenceStartedAtRef.current;
      if (silentMs >= minDurationMs && silentMs < 60000) {
        const silentSec = silentMs / 1000;
        pauseCountRef.current += 1;
        if (silentSec > longestPauseSecRef.current) {
          longestPauseSecRef.current = silentSec;
        }
      }
    }
    silenceStartedAtRef.current = null;
  }, []);

  const syncTelemetry = useCallback(() => {
    let totalMs = accumulatedMsRef.current;
    if (activeStartRef.current && !isPausedRef.current) {
      totalMs += Date.now() - activeStartRef.current;
    }
    setTelemetry({
      speakingDurationSeconds: Math.round(totalMs / 1000),
      spokenWordsCount: spokenWordsRef.current,
      pauseCount: pauseCountRef.current,
      longestPauseSeconds: Number(longestPauseSecRef.current.toFixed(1)),
      usedVoice: usedVoiceRef.current,
    });
  }, []);

  useEffect(() => {
    if (!isRecording || isPaused) return;
    const id = window.setInterval(syncTelemetry, 500);
    return () => window.clearInterval(id);
  }, [isRecording, isPaused, syncTelemetry]);

  const cleanupMediaResources = useCallback(() => {
    if (animFrameRef.current !== null) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (pauseMonitorTimerRef.current !== null) {
      window.clearInterval(pauseMonitorTimerRef.current);
      pauseMonitorTimerRef.current = null;
    }
    if (audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      audioCtxRef.current.close().catch(() => {});
    }
    audioCtxRef.current = null;
    analyserRef.current = null;

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // ignore
        }
      });
      streamRef.current = null;
    }
    setVolumeLevel(0);
  }, []);

  const sampleRmsLevel = useCallback((): number => {
    if (!analyserRef.current) return 0;
    const analyser = analyserRef.current;
    const timeData = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(timeData);
    let sumSq = 0;
    for (let i = 0; i < timeData.length; i++) {
      const normalized = (timeData[i] - 128) / 128;
      sumSq += normalized * normalized;
    }
    return Math.sqrt(sumSq / Math.max(1, timeData.length));
  }, []);

  const startPauseMonitor = useCallback(() => {
    if (pauseMonitorTimerRef.current !== null) {
      window.clearInterval(pauseMonitorTimerRef.current);
    }
    pauseMonitorTimerRef.current = window.setInterval(() => {
      if (!analyserRef.current || !streamRef.current || isPausedRef.current) return;

      const rms = sampleRmsLevel();
      // Calibrate noise floor over initial ~400ms (4 samples)
      if (ambientSamplesRef.current.length < 4) {
        ambientSamplesRef.current.push(rms);
        const avgNoise =
          ambientSamplesRef.current.reduce((sum, val) => sum + val, 0) /
          ambientSamplesRef.current.length;
        ambientBaselineRef.current = Math.min(0.035, Math.max(0.005, avgNoise));
      }

      const speechThreshold = Math.max(0.015, ambientBaselineRef.current * 1.9);
      const now = Date.now();

      if (rms >= speechThreshold) {
        if (silenceStartedAtRef.current !== null && hasSpokenInSegmentRef.current) {
          const silentMs = now - silenceStartedAtRef.current;
          if (silentMs >= PAUSE_THRESHOLD_MS && silentMs < 60000) {
            const silentSec = silentMs / 1000;
            pauseCountRef.current += 1;
            if (silentSec > longestPauseSecRef.current) {
              longestPauseSecRef.current = silentSec;
            }
            syncTelemetry();
          }
        }
        silenceStartedAtRef.current = null;
        hasSpokenInSegmentRef.current = true;
      } else if (hasSpokenInSegmentRef.current && silenceStartedAtRef.current === null) {
        silenceStartedAtRef.current = now;
      }
    }, 100);
  }, [sampleRmsLevel, syncTelemetry]);

  const updateMeter = useCallback(() => {
    if (analyserRef.current && streamRef.current && !isPausedRef.current) {
      const rms = sampleRmsLevel();
      const level = Math.min(100, Math.round(rms * 420));
      setVolumeLevel(level);
      animFrameRef.current = requestAnimationFrame(updateMeter);
    } else {
      setVolumeLevel(0);
    }
  }, [sampleRmsLevel]);

  useEffect(() => {
    return () => {
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        try {
          mediaRecorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      mediaRecorderRef.current = null;
      cleanupMediaResources();
    };
  }, [cleanupMediaResources]);

  const startRecording = useCallback(async (): Promise<boolean> => {
    if (!isSupported) {
      setPermissionStatus('unsupported');
      setError('Audio recording is not supported in this browser.');
      return false;
    }

    setError(null);
    try {
      cleanupMediaResources();
      ambientSamplesRef.current = [];
      ambientBaselineRef.current = 0.008;
      hasSpokenInSegmentRef.current = false;
      silenceStartedAtRef.current = null;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });

      streamRef.current = stream;
      setPermissionStatus('granted');

      const AudioContextClass = window.AudioContext || (window as any).webkitAudioContext;
      if (AudioContextClass) {
        const audioCtx = new AudioContextClass();
        if (audioCtx.state === 'suspended') {
          await audioCtx.resume().catch(() => {});
        }
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);
        audioCtxRef.current = audioCtx;
        analyserRef.current = analyser;
        animFrameRef.current = requestAnimationFrame(updateMeter);
        startPauseMonitor();
      }

      const chosenMime = pickSupportedAudioMimeType();
      const recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime })
        : new MediaRecorder(stream);

      mimeTypeRef.current = recorder.mimeType || chosenMime || 'audio/webm';
      chunksRef.current = [];

      recorder.ondataavailable = (ev: BlobEvent) => {
        if (ev.data && ev.data.size > 0) {
          chunksRef.current.push(ev.data);
        }
      };

      recorder.start(500);
      mediaRecorderRef.current = recorder;
      isPausedRef.current = false;
      setIsPaused(false);
      setIsRecording(true);
      activeStartRef.current = Date.now();
      usedVoiceRef.current = true;
      syncTelemetry();
      return true;
    } catch (err: any) {
      cleanupMediaResources();
      if (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError') {
        setPermissionStatus('denied');
        setError('Microphone permission was denied. Please allow microphone access in your browser.');
      } else if (err.name === 'NotFoundError' || err.name === 'DevicesNotFoundError') {
        setError('No microphone device found. You can still type your answer below.');
      } else {
        setError(err.message || 'Could not start microphone recording.');
      }
      return false;
    }
  }, [cleanupMediaResources, isSupported, startPauseMonitor, syncTelemetry, updateMeter]);

  const pauseRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec || rec.state !== 'recording') return;
    finalizePendingSilence(1800);
    try {
      rec.pause();
    } catch {
      // ignore if browser doesn't support pause
    }
    if (activeStartRef.current) {
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = null;
    }
    isPausedRef.current = true;
    setIsPaused(true);
    setVolumeLevel(0);
    syncTelemetry();
  }, [finalizePendingSilence, syncTelemetry]);

  const resumeRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (!rec) return;
    try {
      if (rec.state === 'paused') {
        rec.resume();
      }
    } catch {
      // ignore
    }
    silenceStartedAtRef.current = null;
    isPausedRef.current = false;
    setIsPaused(false);
    activeStartRef.current = Date.now();
    if (animFrameRef.current === null && streamRef.current && analyserRef.current) {
      animFrameRef.current = requestAnimationFrame(updateMeter);
    }
    syncTelemetry();
  }, [syncTelemetry, updateMeter]);

  const stopAndTranscribe = useCallback(async (): Promise<string> => {
    const rec = mediaRecorderRef.current;
    if (!rec) {
      cleanupMediaResources();
      setIsRecording(false);
      setIsPaused(false);
      return '';
    }

    finalizePendingSilence(1800);
    if (activeStartRef.current) {
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = null;
    }
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    syncTelemetry();

    const finalBlob: Blob = await new Promise((resolve) => {
      const finalize = () => {
        const mime = mimeTypeRef.current || rec.mimeType || 'audio/webm';
        resolve(new Blob(chunksRef.current, { type: mime }));
      };
      if (rec.state === 'inactive') {
        finalize();
      } else {
        rec.onstop = finalize;
        try {
          rec.stop();
        } catch {
          finalize();
        }
      }
    });

    mediaRecorderRef.current = null;
    cleanupMediaResources();

    if (finalBlob.size < 250) {
      setError('No audio was captured. Speak closer to the microphone and try again.');
      return '';
    }

    try {
      setIsTranscribing(true);
      setError(null);
      const dataUrl = await blobToDataUrl(finalBlob);
      const { transcript } = await api.transcribeAudio(dataUrl, finalBlob.type || mimeTypeRef.current);
      const cleanTranscript = (transcript || '').trim();
      if (!cleanTranscript) {
        setError('Could not hear clear speech in the recording. Try speaking again or type below.');
        return '';
      }

      const addedWords = cleanTranscript.split(/\s+/).filter(Boolean).length;
      spokenWordsRef.current += addedWords;
      usedVoiceRef.current = true;
      syncTelemetry();
      onTranscriptRef.current?.(cleanTranscript);
      return cleanTranscript;
    } catch (err: any) {
      setError(err.message || 'Voice transcription failed. You can still type your answer below.');
      return '';
    } finally {
      chunksRef.current = [];
      setIsTranscribing(false);
    }
  }, [cleanupMediaResources, finalizePendingSilence, syncTelemetry]);

  const cancelRecording = useCallback(() => {
    const rec = mediaRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.onstop = null;
        rec.stop();
      } catch {
        // ignore
      }
    }
    mediaRecorderRef.current = null;
    chunksRef.current = [];
    silenceStartedAtRef.current = null;
    if (activeStartRef.current) {
      accumulatedMsRef.current += Date.now() - activeStartRef.current;
      activeStartRef.current = null;
    }
    isPausedRef.current = false;
    setIsRecording(false);
    setIsPaused(false);
    cleanupMediaResources();
    syncTelemetry();
  }, [cleanupMediaResources, syncTelemetry]);

  const resetTelemetry = useCallback(() => {
    accumulatedMsRef.current = 0;
    activeStartRef.current = isRecording && !isPaused ? Date.now() : null;
    spokenWordsRef.current = 0;
    pauseCountRef.current = 0;
    longestPauseSecRef.current = 0;
    hasSpokenInSegmentRef.current = false;
    silenceStartedAtRef.current = null;
    usedVoiceRef.current = isRecording;
    setTelemetry({
      speakingDurationSeconds: 0,
      spokenWordsCount: 0,
      pauseCount: 0,
      longestPauseSeconds: 0,
      usedVoice: isRecording,
    });
  }, [isRecording, isPaused]);

  const clearError = useCallback(() => {
    setError(null);
  }, []);

  return {
    isSupported,
    isRecording,
    isPaused,
    isTranscribing,
    permissionStatus,
    volumeLevel,
    error,
    telemetry,
    startRecording,
    pauseRecording,
    resumeRecording,
    stopAndTranscribe,
    cancelRecording,
    resetTelemetry,
    clearError,
  };
}
