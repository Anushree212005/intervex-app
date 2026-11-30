import { useState, useEffect, useRef, useCallback } from 'react';

export type CameraPermissionStatus = 'prompt' | 'granted' | 'denied' | 'unavailable' | 'busy';

export interface UseCameraReturn {
  isSupported: boolean;
  isActive: boolean;
  isVideoOff: boolean;
  isPermissionChecked: boolean;
  permissionStatus: CameraPermissionStatus;
  error: string | null;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  startCamera: () => Promise<boolean>;
  stopCamera: () => void;
  enableCamera: () => Promise<boolean>;
  disableCamera: () => void;
  toggleVideo: () => void;
}

export function useCamera(): UseCameraReturn {
  const [isSupported, setIsSupported] = useState<boolean>(true);
  const [isActive, setIsActive] = useState<boolean>(false);
  const [isVideoOff, setIsVideoOff] = useState<boolean>(false);
  const [isPermissionChecked, setIsPermissionChecked] = useState<boolean>(false);
  const [permissionStatus, setPermissionStatus] = useState<CameraPermissionStatus>('prompt');
  const [error, setError] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isStartingRef = useRef<boolean>(false);

  // Check MediaDevices support and query permission status if supported
  useEffect(() => {
    let mounted = true;
    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setIsSupported(false);
      setPermissionStatus('unavailable');
      setIsPermissionChecked(true);
      return;
    }

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions
        .query({ name: 'camera' as PermissionName })
        .then((status) => {
          if (!mounted) return;
          if (status.state === 'granted') setPermissionStatus('granted');
          else if (status.state === 'denied') {
            setPermissionStatus('denied');
            setError('Camera permission is blocked. Allow camera access in your browser site settings or continue in Audio / Text mode.');
          } else {
            setPermissionStatus('prompt');
          }

          status.onchange = () => {
            if (!mounted) return;
            if (status.state === 'granted') {
              setPermissionStatus('granted');
              setError(null);
            } else if (status.state === 'denied') {
              setPermissionStatus('denied');
              setError('Camera permission was denied. Allow camera access in your browser settings or continue without video.');
            } else {
              setPermissionStatus('prompt');
            }
          };
        })
        .catch(() => {
          // Some browsers throw for 'camera' name in query
        })
        .finally(() => {
          if (mounted) setIsPermissionChecked(true);
        });
    } else {
      setIsPermissionChecked(true);
    }

    return () => {
      mounted = false;
    };
  }, []);

  const attachStreamToVideo = useCallback((stream: MediaStream) => {
    if (videoRef.current) {
      videoRef.current.srcObject = stream;
      videoRef.current.muted = true;
      videoRef.current.playsInline = true;
      videoRef.current.play().catch((playErr) => {
        console.warn('Video auto-playback deferred until interaction:', playErr);
      });
    }
  }, []);

  const startCamera = useCallback(async (): Promise<boolean> => {
    if (isStartingRef.current) return false;
    isStartingRef.current = true;

    if (typeof navigator === 'undefined' || !navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setError('Webcam video access (getUserMedia) is not supported in this browser.');
      setIsSupported(false);
      setPermissionStatus('unavailable');
      isStartingRef.current = false;
      return false;
    }

    // Stop any existing stream tracks first
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }

    setError(null);

    // Primary constraints: video only, ideal 720p, user-facing
    // Note: audio is strictly false to decouple camera and microphone
    const primaryConstraints: MediaStreamConstraints = {
      video: {
        width: { ideal: 1280, min: 320 },
        height: { ideal: 720, min: 240 },
        facingMode: 'user',
      },
      audio: false,
    };

    try {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia(primaryConstraints);
      } catch (firstErr: any) {
        // If ideal constraints fail (e.g. overconstrained on mobile/low-end webcam), retry with basic video: true
        if (firstErr?.name === 'OverconstrainedError' || firstErr?.name === 'ConstraintNotSatisfiedError') {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: false });
        } else {
          throw firstErr;
        }
      }

      streamRef.current = stream;
      attachStreamToVideo(stream);

      setIsActive(true);
      setIsVideoOff(false);
      setPermissionStatus('granted');
      setError(null);
      isStartingRef.current = false;
      return true;
    } catch (err: any) {
      isStartingRef.current = false;
      const errName = err?.name || '';
      const errMsg = String(err?.message || '');

      if (
        errName === 'NotAllowedError' ||
        errName === 'PermissionDeniedError' ||
        errName === 'SecurityError' ||
        errMsg.toLowerCase().includes('permission denied')
      ) {
        setPermissionStatus('denied');
        setError('Camera permission was denied or blocked in this browser view. Allow camera access in your browser site settings, or continue without camera.');
      } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
        setPermissionStatus('unavailable');
        setError('No camera device detected on this system. You can continue using voice or text.');
      } else if (errName === 'NotReadableError' || errName === 'TrackStartError') {
        setPermissionStatus('busy');
        setError('Camera is currently in use by another application or browser tab.');
      } else {
        console.warn('[Intervex Camera] Unable to start camera feed:', errName || errMsg);
        setError(errMsg || 'Unable to start camera video feed.');
      }

      setIsActive(false);
      return false;
    }
  }, [attachStreamToVideo]);

  const stopCamera = useCallback(() => {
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

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setIsActive(false);
    setIsVideoOff(false);
  }, []);

  const disableCamera = useCallback(() => {
    stopCamera();
    setIsVideoOff(true);
  }, [stopCamera]);

  const enableCamera = useCallback(async (): Promise<boolean> => {
    setIsVideoOff(false);
    return await startCamera();
  }, [startCamera]);

  const toggleVideo = useCallback(() => {
    if (isActive && !isVideoOff) {
      disableCamera();
    } else {
      enableCamera();
    }
  }, [isActive, isVideoOff, disableCamera, enableCamera]);

  // Clean up all video tracks on unmount
  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, [stopCamera]);

  return {
    isSupported,
    isActive,
    isVideoOff,
    isPermissionChecked,
    permissionStatus,
    error,
    videoRef,
    startCamera,
    stopCamera,
    enableCamera,
    disableCamera,
    toggleVideo,
  };
}
