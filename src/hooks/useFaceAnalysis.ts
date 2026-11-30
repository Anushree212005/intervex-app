import { useState, useEffect, useRef, useCallback } from 'react';
import {
  FilesetResolver,
  FaceLandmarker,
  ObjectDetector,
  type FaceLandmarkerResult,
  type ObjectDetectorResult,
} from '@mediapipe/tasks-vision';
import {
  DetectedCameraObject,
  FacialAnalysisResult,
  PresenceSummary,
} from '../types';

export interface UseFaceAnalysisOptions {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  isCameraActive: boolean;
  isVideoOff: boolean;
  enabled?: boolean;
  analysisIntervalMs?: number; // default: 1400ms
}

export interface UseFaceAnalysisReturn {
  currentAnalysis: FacialAnalysisResult | null;
  presenceSummary: PresenceSummary;
  isAnalyzing: boolean;
  enabled: boolean;
  setEnabled: (val: boolean) => void;
  runAnalysisNow: () => void;
  resetAnalysis: () => void;
  getCalculatedSummary: () => PresenceSummary;
}

const PROHIBITED_OBJECT_KEYWORDS = [
  'cell phone',
  'mobile phone',
  'phone',
  'smartphone',
  'book',
  'notebook',
  'laptop',
  'tablet',
  'remote',
  'tv',
  'monitor',
];

const IGNORED_BACKGROUND_FURNITURE = new Set(['chair', 'couch', 'bed', 'dining table', 'potted plant']);

// Shared singleton loaders across hook mounts so WASM & TFLite models initialize once
let visionLoadPromise: Promise<{
  faceLandmarker: FaceLandmarker | null;
  objectDetector: ObjectDetector | null;
}> | null = null;

let logFilterInstalled = false;

function isMediaPipeCppInfoLog(args: unknown[]): boolean {
  const first = args[0];
  if (typeof first !== 'string') return false;
  return (
    first.startsWith('INFO:') ||
    first.includes('Created TensorFlow Lite XNNPACK delegate') ||
    first.includes('Initialized TensorFlow Lite runtime') ||
    first.startsWith('WARNING: All log messages before absl::InitializeLog()') ||
    first.includes('Feedback manager requires a model with a single signature inference')
  );
}

function installMediaPipeLogFilter() {
  if (logFilterInstalled || typeof console === 'undefined') return;
  logFilterInstalled = true;
  const originalConsoleError = console.error.bind(console);
  console.error = (...args: unknown[]) => {
    if (isMediaPipeCppInfoLog(args)) {
      console.debug(...args);
      return;
    }
    originalConsoleError(...args);
  };
}

async function ensureMediaPipeModels(): Promise<{
  faceLandmarker: FaceLandmarker | null;
  objectDetector: ObjectDetector | null;
}> {
  if (typeof window === 'undefined') {
    return { faceLandmarker: null, objectDetector: null };
  }
  installMediaPipeLogFilter();
  if (!visionLoadPromise) {
    visionLoadPromise = (async () => {
      try {
        const vision = await FilesetResolver.forVisionTasks('/mediapipe/wasm');
        const [faceLandmarker, objectDetector] = await Promise.all([
          FaceLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/models/face_landmarker.task',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            numFaces: 4,
            minFaceDetectionConfidence: 0.45,
            minFacePresenceConfidence: 0.45,
            minTrackingConfidence: 0.45,
            outputFaceBlendshapes: true,
            outputFacialTransformationMatrixes: true,
          }).catch((err) => {
            console.warn('[Intervex CV] FaceLandmarker unavailable, using fallback:', err);
            return null;
          }),
          ObjectDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: '/mediapipe/models/efficientdet_lite0.tflite',
              delegate: 'CPU',
            },
            runningMode: 'IMAGE',
            maxResults: 8,
            scoreThreshold: 0.42,
          }).catch((err) => {
            console.warn('[Intervex CV] ObjectDetector unavailable:', err);
            return null;
          }),
        ]);
        return { faceLandmarker, objectDetector };
      } catch (err) {
        console.warn('[Intervex CV] MediaPipe WASM initialization failed, using pixel fallback:', err);
        return { faceLandmarker: null, objectDetector: null };
      }
    })();
  }
  return visionLoadPromise;
}

function getBlendshapeScore(
  blendshapes: FaceLandmarkerResult['faceBlendshapes'] | undefined,
  name: string
): number {
  const categories = blendshapes?.[0]?.categories;
  if (!categories) return 0;
  const match = categories.find((c) => c.categoryName === name);
  return match ? match.score : 0;
}

export function useFaceAnalysis({
  videoRef,
  isCameraActive,
  isVideoOff,
  enabled: initialEnabled = true,
  analysisIntervalMs = 1400,
}: UseFaceAnalysisOptions): UseFaceAnalysisReturn {
  const [enabled, setEnabled] = useState<boolean>(initialEnabled);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [currentAnalysis, setCurrentAnalysis] = useState<FacialAnalysisResult | null>(null);

  // Aggregated frame statistics
  const totalFramesRef = useRef<number>(0);
  const presentFramesRef = useRef<number>(0);
  const eyeContactFramesRef = useRef<number>(0);
  const centeringSumRef = useRef<number>(0);
  const outOfFrameCountRef = useRef<number>(0);
  const multipleFacesCountRef = useRef<number>(0);
  const objectAlertCountRef = useRef<number>(0);
  const prohibitedObjectsSetRef = useRef<Set<string>>(new Set());
  const absenceCountRef = useRef<number>(0);
  const wasAwayRef = useRef<boolean>(false);
  const expressionCountsRef = useRef<Record<string, number>>({
    neutral: 0,
    happy: 0,
    focused: 0,
    surprised: 0,
    pensive: 0,
  });

  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Preload local MediaPipe models when Camera Studio mounts
  useEffect(() => {
    if (enabled && isCameraActive) {
      ensureMediaPipeModels();
    }
  }, [enabled, isCameraActive]);

  // Check native Shape Detection API as a secondary fallback
  const nativeFaceDetectorRef = useRef<any>(null);
  useEffect(() => {
    if (typeof window !== 'undefined' && 'FaceDetector' in window) {
      try {
        const FD = (window as any).FaceDetector;
        nativeFaceDetectorRef.current = new FD({ fastMode: true, maxDetectedFaces: 4 });
      } catch {
        nativeFaceDetectorRef.current = null;
      }
    }
  }, []);

  // Compute calculated PresenceSummary from aggregated metrics
  const getCalculatedSummary = useCallback((): PresenceSummary => {
    const total = totalFramesRef.current;
    if (total === 0) {
      return {
        totalFramesAnalyzed: 0,
        faceDetectedRatio: 100,
        cameraEyeContactRatio: 100,
        centeringScore: 100,
        dominantExpression: 'neutral',
        expressionCounts: { neutral: 0, happy: 0, focused: 0, surprised: 0, pensive: 0 },
        engagementScore: 90,
        absenceCount: 0,
        outOfFrameCount: 0,
        multipleFacesCount: 0,
        objectAlertCount: 0,
        detectedProhibitedObjects: [],
        feedbackNotes: ['Camera vision ready; collecting initial framing checkpoints.'],
      };
    }

    const faceDetectedRatio = Math.round((presentFramesRef.current / total) * 100);
    const cameraEyeContactRatio = Math.round((eyeContactFramesRef.current / total) * 100);
    const centeringScore = Math.round(centeringSumRef.current / total);
    const detectedProhibitedObjects = Array.from(prohibitedObjectsSetRef.current);

    let dominantExpression = 'neutral';
    let maxExpCount = -1;
    for (const [exp, count] of Object.entries(expressionCountsRef.current)) {
      if (count > maxExpCount) {
        maxExpCount = count;
        dominantExpression = exp;
      }
    }

    const feedbackNotes: string[] = [];
    if (faceDetectedRatio >= 90 && centeringScore >= 78) {
      feedbackNotes.push('Consistent centered framing maintained throughout the interview.');
    } else if (outOfFrameCountRef.current > 0) {
      feedbackNotes.push(
        `Candidate drifted out of frame or cut off lens edges during ${outOfFrameCountRef.current} checkpoint(s). Keep shoulders and head centered.`
      );
    } else if (centeringScore < 72) {
      feedbackNotes.push(`Framing centering averaged ${centeringScore}%; sit squarely in front of the webcam.`);
    } else {
      feedbackNotes.push(`Face remained visible in ${faceDetectedRatio}% of checkpoints.`);
    }

    if (cameraEyeContactRatio >= 80) {
      feedbackNotes.push('Strong, direct eye contact maintained towards the camera lens.');
    } else if (cameraEyeContactRatio >= 60) {
      feedbackNotes.push('Solid visual focus with brief natural gaze shifts.');
    } else {
      feedbackNotes.push('Gaze frequently drifted away from the camera screen (look toward the lens when speaking).');
    }

    if (dominantExpression === 'happy') {
      feedbackNotes.push('Warm, approachable demeanor with engaged facial expressions.');
    } else if (dominantExpression === 'focused') {
      feedbackNotes.push('Attentive and focused engagement during interview prompts.');
    } else if (dominantExpression === 'pensive') {
      feedbackNotes.push('Thoughtful, reflective demeanor while formulating answers.');
    } else {
      feedbackNotes.push('Composed, steady, and professional posture maintained.');
    }

    if (multipleFacesCountRef.current > 0) {
      feedbackNotes.push(
        `Alert: Multiple faces or people detected in camera view on ${multipleFacesCountRef.current} checkpoint(s).`
      );
    }
    if (objectAlertCountRef.current > 0) {
      feedbackNotes.push(
        `Object Alert: Detected external device/object${
          detectedProhibitedObjects.length > 0 ? ` (${detectedProhibitedObjects.join(', ')})` : ''
        } on ${objectAlertCountRef.current} checkpoint(s).`
      );
    }

    const engagementScore = Math.min(
      100,
      Math.max(
        35,
        Math.round(
          faceDetectedRatio * 0.35 +
            cameraEyeContactRatio * 0.4 +
            centeringScore * 0.25 -
            Math.min(15, multipleFacesCountRef.current * 4 + objectAlertCountRef.current * 3)
        )
      )
    );

    return {
      totalFramesAnalyzed: total,
      faceDetectedRatio,
      cameraEyeContactRatio,
      centeringScore,
      dominantExpression,
      expressionCounts: { ...expressionCountsRef.current },
      engagementScore,
      absenceCount: absenceCountRef.current,
      outOfFrameCount: outOfFrameCountRef.current,
      multipleFacesCount: multipleFacesCountRef.current,
      objectAlertCount: objectAlertCountRef.current,
      detectedProhibitedObjects,
      feedbackNotes,
    };
  }, []);

  const [presenceSummary, setPresenceSummary] = useState<PresenceSummary>(getCalculatedSummary);

  const resetAnalysis = useCallback(() => {
    totalFramesRef.current = 0;
    presentFramesRef.current = 0;
    eyeContactFramesRef.current = 0;
    centeringSumRef.current = 0;
    outOfFrameCountRef.current = 0;
    multipleFacesCountRef.current = 0;
    objectAlertCountRef.current = 0;
    prohibitedObjectsSetRef.current.clear();
    absenceCountRef.current = 0;
    wasAwayRef.current = false;
    expressionCountsRef.current = {
      neutral: 0,
      happy: 0,
      focused: 0,
      surprised: 0,
      pensive: 0,
    };
    setCurrentAnalysis(null);
    setPresenceSummary(getCalculatedSummary());
  }, [getCalculatedSummary]);

  const analyzeFrame = useCallback(async () => {
    if (!videoRef.current || isVideoOff || !isCameraActive || !enabled) return;
    const video = videoRef.current;
    if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return;

    try {
      setIsAnalyzing(true);
      const now = new Date().toISOString();

      let canvas = offscreenCanvasRef.current;
      if (!canvas) {
        canvas = document.createElement('canvas');
        offscreenCanvasRef.current = canvas;
      }

      const sampleWidth = 320;
      const sampleHeight = Math.round((sampleWidth / video.videoWidth) * video.videoHeight) || 240;
      canvas.width = sampleWidth;
      canvas.height = sampleHeight;

      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;
      ctx.drawImage(video, 0, 0, sampleWidth, sampleHeight);

      let faceDetected = false;
      let faceCount = 0;
      let multipleFaces = false;
      let positionStatus: FacialAnalysisResult['positionStatus'] = 'out_of_frame';
      let positionLabel = 'Out of Frame';
      let frameCenteringScore = 0;

      let lookingAtCamera = false;
      let gazeDirection: FacialAnalysisResult['gazeDirection'] = 'away';
      let eyeContactScore = 0;
      let expression: FacialAnalysisResult['expression'] = 'not_detected';
      let expressionLabel = 'No Face Visible';
      let presenceStatus: FacialAnalysisResult['presenceStatus'] = 'away';

      const detectedObjects: DetectedCameraObject[] = [];
      const prohibitedObjectsDetected: string[] = [];
      let multipleObjectsWarning = false;
      let detectionEngine: FacialAnalysisResult['detectionEngine'] = 'fallback';
      const observations: string[] = [];

      const { faceLandmarker, objectDetector } = await ensureMediaPipeModels();

      // 1. Run MediaPipe ObjectDetector for people count + external objects (phones, books, laptops)
      let detectedPersonCount = 0;
      if (objectDetector) {
        try {
          const objResult: ObjectDetectorResult = objectDetector.detect(canvas);
          for (const det of objResult.detections || []) {
            const topCat = det.categories?.[0];
            if (!topCat) continue;
            const rawLabel = (topCat.categoryName || '').trim().toLowerCase();
            const score = Math.round((topCat.score || 0) * 100) / 100;
            if (!rawLabel || score < 0.42) continue;

            if (rawLabel === 'person') {
              detectedPersonCount += 1;
            } else if (!IGNORED_BACKGROUND_FURNITURE.has(rawLabel)) {
              detectedObjects.push({ label: rawLabel, score });
              if (PROHIBITED_OBJECT_KEYWORDS.some((kw) => rawLabel.includes(kw))) {
                if (!prohibitedObjectsDetected.includes(rawLabel)) {
                  prohibitedObjectsDetected.push(rawLabel);
                }
              }
            }
          }
        } catch {
          // Ignore transient object detector frame failure
        }
      }

      // 2. Run MediaPipe FaceLandmarker for multi-face, framing position, iris/gaze & expression
      if (faceLandmarker) {
        try {
          const faceResult: FaceLandmarkerResult = faceLandmarker.detect(canvas);
          detectionEngine = 'mediapipe';

          const landmarkFaces = faceResult.faceLandmarks || [];
          faceCount = Math.max(landmarkFaces.length, detectedPersonCount);
          multipleFaces = faceCount > 1;

          if (landmarkFaces.length > 0) {
            faceDetected = true;

            // Pick primary face with largest area
            let primaryIdx = 0;
            let bestArea = -1;
            let primaryBounds = { minX: 0.5, maxX: 0.5, minY: 0.5, maxY: 0.5 };

            landmarkFaces.forEach((lmList, idx) => {
              let minX = 1, maxX = 0, minY = 1, maxY = 0;
              for (const pt of lmList) {
                if (pt.x < minX) minX = pt.x;
                if (pt.x > maxX) maxX = pt.x;
                if (pt.y < minY) minY = pt.y;
                if (pt.y > maxY) maxY = pt.y;
              }
              const area = (maxX - minX) * (maxY - minY);
              if (area > bestArea) {
                bestArea = area;
                primaryIdx = idx;
                primaryBounds = { minX, maxX, minY, maxY };
              }
            });

            const lm = landmarkFaces[primaryIdx];
            const { minX, maxX, minY, maxY } = primaryBounds;
            const rawCenterX = (minX + maxX) / 2;
            const mirroredCenterX = 1 - rawCenterX; // Matches CSS -scale-x-100 mirror
            const centerY = (minY + maxY) / 2;
            const faceWidth = maxX - minX;
            const faceHeight = maxY - minY;

            // Evaluate framing position
            const clippedHoriz = minX < 0.015 || maxX > 0.985;
            const clippedVert = minY < 0.015 || maxY > 0.985;

            if (faceHeight > 0.70 || faceWidth > 0.56) {
              positionStatus = 'too_close';
              positionLabel = 'Too Close — Step Back';
            } else if (faceHeight < 0.14 || faceWidth < 0.11) {
              positionStatus = 'too_far';
              positionLabel = 'Too Far — Move Closer';
            } else if ((clippedHoriz && (mirroredCenterX < 0.22 || mirroredCenterX > 0.78)) || mirroredCenterX < 0.16 || mirroredCenterX > 0.84) {
              positionStatus = 'out_of_frame';
              positionLabel = 'Partially Out of Frame';
            } else if ((clippedVert && (centerY < 0.18 || centerY > 0.82)) || centerY < 0.15 || centerY > 0.85) {
              positionStatus = 'out_of_frame';
              positionLabel = 'Out of Frame Vertically';
            } else if (mirroredCenterX < 0.35) {
              positionStatus = 'left';
              positionLabel = 'Shifted Left — Move Right';
            } else if (mirroredCenterX > 0.65) {
              positionStatus = 'right';
              positionLabel = 'Shifted Right — Move Left';
            } else if (centerY < 0.27) {
              positionStatus = 'high';
              positionLabel = 'Too High in Frame';
            } else if (centerY > 0.71) {
              positionStatus = 'low';
              positionLabel = 'Too Low in Frame';
            } else {
              positionStatus = 'centered';
              positionLabel = 'Well Centered';
            }

            const horizDist = Math.abs(mirroredCenterX - 0.5);
            const vertDist = Math.abs(centerY - 0.46);
            frameCenteringScore = Math.max(
              20,
              Math.min(100, Math.round(100 - horizDist * 140 - vertDist * 110))
            );
            if (positionStatus === 'out_of_frame') {
              frameCenteringScore = Math.min(frameCenteringScore, 35);
            }

            // Evaluate Eye Contact & Gaze Direction using blendshapes + nose/temple head yaw/pitch
            const blend = faceResult.faceBlendshapes;
            const noseTip = lm[1];
            const leftTemple = lm[234];
            const rightTemple = lm[454];
            const forehead = lm[10];
            const chin = lm[152];

            // Normalized head yaw (-1..+1 in mirrored user coordinates) and vertical pitch
            const templeSpan = Math.max(0.05, Math.abs(rightTemple.x - leftTemple.x));
            const headMidX = (leftTemple.x + rightTemple.x) / 2;
            const rawYaw = (noseTip.x - headMidX) / (templeSpan / 2); // + means facing viewer's right -> user's left
            const mirroredYaw = -rawYaw; // + right on user screen, - left on user screen

            const verticalSpan = Math.max(0.05, Math.abs(chin.y - forehead.y));
            const headMidY = (forehead.y + chin.y) / 2;
            const pitchOffset = (noseTip.y - headMidY) / (verticalSpan / 2); // + down, - up

            // Eye look blendshapes (account for un-mirrored input image vs user view)
            const eyeLookOutLeft = getBlendshapeScore(blend, 'eyeLookOutLeft');
            const eyeLookInRight = getBlendshapeScore(blend, 'eyeLookInRight');
            const eyeLookInLeft = getBlendshapeScore(blend, 'eyeLookInLeft');
            const eyeLookOutRight = getBlendshapeScore(blend, 'eyeLookOutRight');
            const eyeLookDown =
              (getBlendshapeScore(blend, 'eyeLookDownLeft') +
                getBlendshapeScore(blend, 'eyeLookDownRight')) /
              2;
            const eyeLookUp =
              (getBlendshapeScore(blend, 'eyeLookUpLeft') +
                getBlendshapeScore(blend, 'eyeLookUpRight')) /
              2;

            const gazeRightMag = Math.max((eyeLookOutLeft + eyeLookInRight) / 2, Math.max(0, mirroredYaw));
            const gazeLeftMag = Math.max((eyeLookInLeft + eyeLookOutRight) / 2, Math.max(0, -mirroredYaw));
            const gazeDownMag = Math.max(eyeLookDown, Math.max(0, pitchOffset - 0.14));
            const gazeUpMag = Math.max(eyeLookUp, Math.max(0, -pitchOffset - 0.16));

            if (positionStatus === 'out_of_frame') {
              gazeDirection = 'away';
            } else if (gazeLeftMag > 0.38 && gazeLeftMag >= gazeRightMag) {
              gazeDirection = 'left';
            } else if (gazeRightMag > 0.38 && gazeRightMag > gazeLeftMag) {
              gazeDirection = 'right';
            } else if (gazeDownMag > 0.42) {
              gazeDirection = 'down';
            } else if (gazeUpMag > 0.40) {
              gazeDirection = 'up';
            } else {
              gazeDirection = 'center';
            }

            const maxGazeDeviation = Math.max(
              gazeLeftMag,
              gazeRightMag,
              gazeDownMag,
              gazeUpMag
            );
            eyeContactScore = Math.max(
              15,
              Math.min(100, Math.round(100 - maxGazeDeviation * 95 - horizDist * 28))
            );
            lookingAtCamera = gazeDirection === 'center' && eyeContactScore >= 65 && positionStatus !== 'out_of_frame';

            if (positionStatus === 'out_of_frame') {
              presenceStatus = 'away';
            } else if (lookingAtCamera && (positionStatus === 'centered' || positionStatus === 'high' || positionStatus === 'low')) {
              presenceStatus = 'present';
            } else {
              presenceStatus = 'distracted';
            }

            // Blendshape Expression Analysis
            const smile =
              (getBlendshapeScore(blend, 'mouthSmileLeft') +
                getBlendshapeScore(blend, 'mouthSmileRight')) /
              2;
            const browDown =
              (getBlendshapeScore(blend, 'browDownLeft') +
                getBlendshapeScore(blend, 'browDownRight')) /
              2;
            const browInnerUp = getBlendshapeScore(blend, 'browInnerUp');
            const jawOpen = getBlendshapeScore(blend, 'jawOpen');

            if (smile > 0.34) {
              expression = 'happy';
              expressionLabel = 'Engaged Smile';
            } else if (browInnerUp > 0.44 && jawOpen > 0.25) {
              expression = 'surprised';
              expressionLabel = 'Animated / Expressive';
            } else if (browDown > 0.30 || (lookingAtCamera && smile > 0.14)) {
              expression = 'focused';
              expressionLabel = 'Attentive & Focused';
            } else if (gazeDirection === 'down' || gazeDirection === 'left' || gazeDirection === 'right') {
              expression = 'thoughtful';
              expressionLabel = 'Looking Away / Pensive';
            } else {
              expression = 'neutral';
              expressionLabel = 'Neutral / Composed';
            }
          } else {
            // No face detected by FaceLandmarker
            faceDetected = false;
            faceCount = detectedPersonCount;
            multipleFaces = detectedPersonCount > 1;
            positionStatus = 'out_of_frame';
            positionLabel = detectedPersonCount > 0 ? 'Face Turned Away / Out of Frame' : 'Out of Frame';
            frameCenteringScore = 0;
            gazeDirection = 'away';
            lookingAtCamera = false;
            eyeContactScore = 0;
            presenceStatus = 'away';
            expression = 'not_detected';
            expressionLabel = 'No Face Visible';
          }
        } catch (err) {
          console.warn('[Intervex CV] FaceLandmarker frame error, falling back:', err);
        }
      }

      // 3. Fallback to Native FaceDetector or Pixel Skin Clustering if MediaPipe FaceLandmarker didn't run
      if (detectionEngine !== 'mediapipe') {
        if (nativeFaceDetectorRef.current) {
          try {
            const faces = await nativeFaceDetectorRef.current.detect(canvas);
            if (faces && faces.length > 0) {
              detectionEngine = 'native';
              faceDetected = true;
              faceCount = Math.max(faces.length, detectedPersonCount);
              multipleFaces = faceCount > 1;

              const box = faces[0].boundingBox;
              const mirroredCenterX = 1 - (box.x + box.width / 2) / sampleWidth;
              const centerY = (box.y + box.height / 2) / sampleHeight;
              const horizOffset = Math.abs(mirroredCenterX - 0.5);
              const vertOffset = Math.abs(centerY - 0.5);

              positionStatus =
                mirroredCenterX < 0.34 ? 'left' :
                mirroredCenterX > 0.66 ? 'right' :
                centerY < 0.27 ? 'high' :
                centerY > 0.72 ? 'low' : 'centered';
              positionLabel =
                positionStatus === 'centered' ? 'Well Centered' :
                positionStatus === 'left' ? 'Shifted Left — Move Right' :
                positionStatus === 'right' ? 'Shifted Right — Move Left' :
                positionStatus === 'high' ? 'Too High in Frame' : 'Too Low in Frame';

              frameCenteringScore = Math.max(30, Math.round(100 - horizOffset * 130 - vertOffset * 100));
              lookingAtCamera = horizOffset < 0.22 && vertOffset < 0.26;
              gazeDirection = lookingAtCamera ? 'center' : mirroredCenterX < 0.4 ? 'left' : 'right';
              eyeContactScore = Math.max(45, Math.round((1 - horizOffset * 1.6) * 100));
              presenceStatus = lookingAtCamera ? 'present' : 'distracted';
              expression = lookingAtCamera ? 'focused' : 'neutral';
              expressionLabel = lookingAtCamera ? 'Attentive & Focused' : 'Neutral / Composed';
            }
          } catch {
            // Fall through to pixel cluster analysis
          }
        }

        if (!faceDetected) {
          const imgData = ctx.getImageData(0, 0, sampleWidth, sampleHeight);
          const data = imgData.data;

          // Divide frame into 8 horizontal columns to detect separated skin clusters (multiple people)
          const colSkinCounts = new Array(8).fill(0);
          let skinPixelCount = 0;
          let sumX = 0;
          let sumY = 0;

          for (let i = 0; i < data.length; i += 4) {
            const r = data[i];
            const g = data[i + 1];
            const b = data[i + 2];
            const isSkin =
              r > 60 && g > 40 && b > 20 && r > g && r > b && Math.abs(r - g) > 12 && r - b > 15;
            if (isSkin) {
              skinPixelCount++;
              const pixelIndex = i / 4;
              const x = pixelIndex % sampleWidth;
              const y = Math.floor(pixelIndex / sampleWidth);
              sumX += x;
              sumY += y;
              const col = Math.min(7, Math.floor((x / sampleWidth) * 8));
              colSkinCounts[col]++;
            }
          }

          const totalPixels = sampleWidth * sampleHeight;
          const skinRatio = skinPixelCount / totalPixels;

          if (skinRatio > 0.05 && skinRatio < 0.65) {
            faceDetected = true;
            // Count separated peak clusters in horizontal columns
            let separatedClusters = 0;
            let inCluster = false;
            const colThreshold = (totalPixels / 8) * 0.07;
            for (const c of colSkinCounts) {
              if (c >= colThreshold) {
                if (!inCluster) {
                  separatedClusters++;
                  inCluster = true;
                }
              } else {
                inCluster = false;
              }
            }
            faceCount = Math.max(1, separatedClusters, detectedPersonCount);
            multipleFaces = faceCount > 1;

            const mirroredX = 1 - sumX / skinPixelCount / sampleWidth;
            const normY = sumY / skinPixelCount / sampleHeight;

            positionStatus =
              mirroredX < 0.34 ? 'left' :
              mirroredX > 0.66 ? 'right' :
              normY < 0.26 ? 'high' :
              normY > 0.72 ? 'low' : 'centered';
            positionLabel =
              positionStatus === 'centered' ? 'Well Centered' :
              positionStatus === 'left' ? 'Shifted Left — Move Right' :
              positionStatus === 'right' ? 'Shifted Right — Move Left' :
              positionStatus === 'high' ? 'Too High in Frame' : 'Too Low in Frame';

            const distCenter = Math.hypot(mirroredX - 0.5, normY - 0.45);
            frameCenteringScore = Math.max(30, Math.min(96, Math.round(98 - distCenter * 130)));
            lookingAtCamera = positionStatus === 'centered';
            gazeDirection = lookingAtCamera ? 'center' : positionStatus === 'left' ? 'left' : positionStatus === 'right' ? 'right' : 'away';
            eyeContactScore = lookingAtCamera
              ? Math.max(70, Math.min(94, Math.round(94 - distCenter * 70)))
              : Math.max(40, Math.min(68, Math.round(68 - distCenter * 55)));
            presenceStatus = lookingAtCamera ? 'present' : 'distracted';
            expression = lookingAtCamera ? 'focused' : 'neutral';
            expressionLabel = lookingAtCamera ? 'Attentive & Focused' : 'Neutral / Composed';
          } else {
            faceDetected = false;
            faceCount = detectedPersonCount;
            multipleFaces = detectedPersonCount > 1;
            positionStatus = 'out_of_frame';
            positionLabel = 'Out of Frame';
            frameCenteringScore = 0;
            gazeDirection = 'away';
            lookingAtCamera = false;
            eyeContactScore = 0;
            presenceStatus = 'away';
            expression = 'not_detected';
            expressionLabel = 'No Face Visible';
          }
        }
      }

      // Compute multi-object alert state
      multipleObjectsWarning =
        multipleFaces ||
        prohibitedObjectsDetected.length > 0 ||
        detectedObjects.length >= 2;

      // Build clear observation notes
      if (multipleFaces) {
        observations.push(`Multiple people/faces detected (${faceCount} in view)`);
      }
      if (prohibitedObjectsDetected.length > 0) {
        observations.push(`External item detected: ${prohibitedObjectsDetected.join(', ')}`);
      } else if (detectedObjects.length >= 2) {
        observations.push(`Multiple objects in frame: ${detectedObjects.map((o) => o.label).slice(0, 3).join(', ')}`);
      }

      if (!faceDetected || positionStatus === 'out_of_frame') {
        observations.push('Candidate is out of frame — center face inside webcam view');
      } else if (!lookingAtCamera) {
        observations.push(
          gazeDirection !== 'center'
            ? `Looking ${gazeDirection} (${positionLabel})`
            : positionLabel
        );
      } else {
        observations.push(`${positionLabel} with direct eye contact`);
      }

      // Update aggregated summary counters
      totalFramesRef.current += 1;
      centeringSumRef.current += frameCenteringScore;

      if (faceDetected && positionStatus !== 'out_of_frame') {
        presentFramesRef.current += 1;
        if (lookingAtCamera) {
          eyeContactFramesRef.current += 1;
        }
        wasAwayRef.current = false;
      } else {
        outOfFrameCountRef.current += 1;
        if (!wasAwayRef.current) {
          absenceCountRef.current += 1;
          wasAwayRef.current = true;
        }
      }

      if (multipleFaces) {
        multipleFacesCountRef.current += 1;
      }

      if (prohibitedObjectsDetected.length > 0 || detectedObjects.length >= 2) {
        objectAlertCountRef.current += 1;
        for (const item of prohibitedObjectsDetected) {
          prohibitedObjectsSetRef.current.add(item);
        }
      }

      if (expression !== 'not_detected') {
        const key = expression === 'thoughtful' ? 'pensive' : expression;
        expressionCountsRef.current[key] = (expressionCountsRef.current[key] || 0) + 1;
      }

      const result: FacialAnalysisResult = {
        faceDetected,
        faceCount,
        multipleFaces,
        positionStatus,
        positionLabel,
        expression,
        expressionLabel,
        lookingAtCamera,
        gazeDirection,
        eyeContactScore,
        presenceStatus,
        detectedObjects,
        prohibitedObjectsDetected,
        multipleObjectsWarning,
        detectionEngine,
        observations,
        analyzedAt: now,
      };

      setCurrentAnalysis(result);
      setPresenceSummary(getCalculatedSummary());
    } catch (err) {
      console.warn('[Intervex CV] Local camera analysis skipped:', err);
    } finally {
      setIsAnalyzing(false);
    }
  }, [videoRef, isVideoOff, isCameraActive, enabled, getCalculatedSummary]);

  // Periodic frame check
  useEffect(() => {
    if (!enabled || !isCameraActive || isVideoOff) return;

    const warmupTimer = setTimeout(() => {
      analyzeFrame();
    }, 1000);

    const intervalId = setInterval(() => {
      analyzeFrame();
    }, analysisIntervalMs);

    return () => {
      clearTimeout(warmupTimer);
      clearInterval(intervalId);
    };
  }, [enabled, isCameraActive, isVideoOff, analysisIntervalMs, analyzeFrame]);

  return {
    currentAnalysis,
    presenceSummary,
    isAnalyzing,
    enabled,
    setEnabled,
    runAnalysisNow: analyzeFrame,
    resetAnalysis,
    getCalculatedSummary,
  };
}
