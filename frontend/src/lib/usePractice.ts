import { useCallback, useEffect, useRef, useState } from 'react';
import { DrawingUtils, FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';
import { ApiError } from '../api/client';
import { recognizeDev, type Frame, type RecognizeResult } from '../api/recognition';

export type CameraState = 'off' | 'requesting' | 'on' | 'denied' | 'error';
export type TrackerState = 'loading' | 'ready' | 'error';
export type RecognitionState = 'waiting' | 'loading' | 'ready' | 'error';

export interface Live {
  hand: boolean;
  handCount: number;
  fps: number;
  predictions: RecognizeResult['predictions'];
  modelVersion: string | null;
}

const WASM_URL = `${import.meta.env.BASE_URL}mediapipe`;
const HAND_MODEL_URL = `${import.meta.env.BASE_URL}models/hand_landmarker.task`;
const WINDOW_MS = 1500;
const MIN_FRAME_GAP_MS = 30;
const PREDICT_EVERY_MS = 200;
const MIN_HAND_FRAMES = 5;
const HAND_LOST_GRACE_MS = 400; // ignore brief tracking dropouts so the preview doesn't flicker
// Handshape-change guard: if the fingers change (e.g. A → a finger raised) for this many frames in a row,
// the old frames are dropped and the result is cleared, so the model can't keep passing on a stale window.
const POSE_CHANGE_FRAMES = 4;
const KEEP_AFTER_CHANGE_MS = 150;

// [PIP, TIP] landmark indices for index, middle, ring, pinky. (Thumb is too noisy to track this way.)
const FINGERS: [number, number][] = [
  [6, 8],
  [10, 12],
  [14, 16],
  [18, 20],
];

type Point = { x: number; y: number };

/** Extended (true) / curled (false) per finger. Uses hysteresis around the previous state so a
 *  half-bent finger (C, E, O) doesn't flicker between states. */
function fingerStates(hand: Point[], aspect: number, prev: boolean[] | null): boolean[] {
  const dist = (a: Point, b: Point) => Math.hypot((a.x - b.x) * aspect, a.y - b.y);
  const wrist = hand[0];
  return FINGERS.map(([pip, tip], i) => {
    const ratio = dist(wrist, hand[tip]) / Math.max(dist(wrist, hand[pip]), 1e-6);
    // Measured on the A–Y reference photos: straight fingers ≈ 1.25–1.45, curled ≤ 1.0, half-bent (O) ≈ 1.05–1.13.
    if (ratio > 1.2) return true;
    if (ratio < 1.0) return false;
    return prev ? prev[i] : ratio >= 1.1;
  });
}

const sameStates = (a: boolean[], b: boolean[]) => a.every((v, i) => v === b[i]);

export type Facing = 'user' | 'environment';

// Which phone camera to use: 'user' = front (selfie), 'environment' = back.
const FACING_KEY = 'gabaysenyas.cameraFacing';
function loadFacing(): Facing {
  try {
    return localStorage.getItem(FACING_KEY) === 'environment' ? 'environment' : 'user';
  } catch {
    return 'user';
  }
}
function saveFacing(facing: Facing) {
  try {
    localStorage.setItem(FACING_KEY, facing);
  } catch {
    /* storage unavailable: defaults to the front camera next time */
  }
}

// Remember that the learner already turned the camera on, so later lessons start it automatically.
const CAMERA_FLAG_KEY = 'gabaysenyas.cameraEnabled';
function rememberCamera(on: boolean) {
  try {
    if (on) localStorage.setItem(CAMERA_FLAG_KEY, '1');
    else localStorage.removeItem(CAMERA_FLAG_KEY);
  } catch {
    /* storage unavailable: fall back to asking each time */
  }
}
function cameraRemembered() {
  try {
    return localStorage.getItem(CAMERA_FLAG_KEY) === '1';
  } catch {
    return false;
  }
}

let landmarkerPromise: Promise<HandLandmarker> | null = null;
function getLandmarker() {
  landmarkerPromise ??= FilesetResolver.forVisionTasks(WASM_URL).then(async (vision) => {
    const create = (delegate: 'GPU' | 'CPU') =>
      HandLandmarker.createFromOptions(vision, {
        baseOptions: { modelAssetPath: HAND_MODEL_URL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
      });
    try {
      return await create('GPU');
    } catch {
      return create('CPU');
    }
  });
  landmarkerPromise.catch(() => (landmarkerPromise = null));
  return landmarkerPromise;
}

function toFrame(result: HandLandmarkerResult, timestampMs: number): Frame {
  return {
    t_ms: Math.round(timestampMs),
    hands: result.landmarks.map((landmarks, index) => ({
      handedness: (result.handedness[index]?.[0]?.categoryName ?? 'unknown').toLowerCase(),
      landmarks: landmarks.map((point) => ({
        x: Number(point.x.toFixed(5)),
        y: Number(point.y.toFixed(5)),
        z: Number(point.z.toFixed(5)),
      })),
    })),
  };
}

export function usePractice(letter: string) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef(0);
  const bufferRef = useRef<Frame[]>([]);
  const fpsTimesRef = useRef<number[]>([]);
  const aspectRef = useRef(4 / 3);
  const inFlightRef = useRef(false);
  const lastSentRef = useRef(0);
  const lastUiRef = useRef(0);
  const lastHandSeenRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const poseRef = useRef<boolean[] | null>(null); // current stable handshape
  const poseChangeCountRef = useRef(0);
  const generationRef = useRef(0); // bumped on a handshape change; older results are ignored

  const [camera, setCamera] = useState<CameraState>('off');
  const [facing, setFacing] = useState<Facing>(loadFacing);
  // Mirror the preview only for a front/selfie camera; the back camera shows the scene as-is.
  const [mirrored, setMirrored] = useState(true);
  const [canSwitch, setCanSwitch] = useState(false);
  // Bumped on every new stream so the tracking loop restarts when the camera is switched.
  const [streamVersion, setStreamVersion] = useState(0);
  const [tracker, setTracker] = useState<TrackerState>('loading');
  const [trackerError, setTrackerError] = useState('');
  const [recognition, setRecognition] = useState<RecognitionState>('waiting');
  const [recognitionError, setRecognitionError] = useState('');
  const [live, setLive] = useState<Live>({
    hand: false,
    handCount: 0,
    fps: 0,
    predictions: [],
    modelVersion: null,
  });

  useEffect(() => {
    bufferRef.current = [];
    poseRef.current = null;
    generationRef.current += 1;
    setLive({ hand: false, handCount: 0, fps: 0, predictions: [], modelVersion: null });
    setRecognition('waiting');
    setRecognitionError('');
  }, [letter]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    cancelAnimationFrame(rafRef.current);
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const enable = useCallback(
    async (want: Facing = facing) => {
      setCamera('requesting');
      // Release the current camera first: many phones can't open front and back at the same time.
      stop();
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera access requires HTTPS or localhost.');
        const stream = await navigator.mediaDevices.getUserMedia({
          // `ideal` (not exact) so laptops with a single webcam still work whatever is requested.
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: { ideal: want } },
          audio: false,
        });
        streamRef.current = stream;
        const actual = stream.getVideoTracks()[0]?.getSettings().facingMode;
        setMirrored(actual !== 'environment' && !(actual === undefined && want === 'environment'));
        setFacing(want);
        saveFacing(want);
        // Device labels/counts are only reliable after permission is granted.
        navigator.mediaDevices
          .enumerateDevices()
          .then((devices) => setCanSwitch(devices.filter((d) => d.kind === 'videoinput').length > 1))
          .catch(() => setCanSwitch(false));
        setCamera('on');
        setStreamVersion((v) => v + 1);
        rememberCamera(true);
      } catch (error) {
        const denied =
          error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
        if (denied) rememberCamera(false);
        setCamera(denied ? 'denied' : 'error');
      }
    },
    [facing, stop],
  );

  const switchCamera = useCallback(() => {
    void enable(facing === 'user' ? 'environment' : 'user');
  }, [enable, facing]);

  // Auto-start the camera if the learner enabled it before.
  useEffect(() => {
    if (cameraRemembered()) void enable();
    // Run once on mount only; `enable` changes whenever the facing changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (camera !== 'on') return;
    let cancelled = false;
    const videoElement = videoRef.current;
    const canvasElement = canvasRef.current;
    if (!videoElement || !canvasElement || !streamRef.current) return;

    videoElement.srcObject = streamRef.current;
    setTracker('loading');
    setTrackerError('');
    setRecognition('waiting');
    setRecognitionError('');

    async function start(video: HTMLVideoElement, canvas: HTMLCanvasElement) {
      try {
        await video.play();
        const landmarker = await getLandmarker();
        if (cancelled) return;

        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Could not initialize the camera overlay.');
        const drawing = new DrawingUtils(ctx);
        let lastVideoTime = -1;
        let lastTimestamp = -1;
        setTracker('ready');

        const sendRecognition = async (frames: Frame[]) => {
          if (inFlightRef.current) return;
          inFlightRef.current = true;
          const generation = generationRef.current;
          lastSentRef.current = performance.now();
          setRecognition('loading');
          const controller = new AbortController();
          abortRef.current = controller;
          try {
            const result = await recognizeDev(
              { frame_size: { width: aspectRef.current, height: 1 }, frames },
              controller.signal,
            );
            if (cancelled || generation !== generationRef.current) return;
            setLive((current) => ({
              ...current,
              predictions: result.predictions,
              modelVersion: result.model_version,
            }));
            setRecognition('ready');
            setRecognitionError('');
          } catch (error) {
            if (error instanceof DOMException && error.name === 'AbortError') return;
            if (cancelled) return;
            if (error instanceof ApiError && error.code === 'NO_HANDS_DETECTED') {
              setLive((current) => ({ ...current, predictions: [], modelVersion: null }));
              setRecognition('waiting');
              setRecognitionError('');
            } else {
              setRecognition('error');
              setRecognitionError(error instanceof Error ? error.message : String(error));
            }
          } finally {
            inFlightRef.current = false;
            if (abortRef.current === controller) abortRef.current = null;
          }
        };

        const loop = () => {
          if (cancelled) return;
          rafRef.current = requestAnimationFrame(loop);
          if (video.readyState < 2 || video.currentTime === lastVideoTime) return;
          lastVideoTime = video.currentTime;
          if (canvas.width !== video.videoWidth) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
          }

          const timestampMs = Math.max(performance.now(), lastTimestamp + 1);
          lastTimestamp = timestampMs;
          const result = landmarker.detectForVideo(video, timestampMs);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          for (const hand of result.landmarks) {
            drawing.drawConnectors(hand, HandLandmarker.HAND_CONNECTIONS, { color: '#f8b62d', lineWidth: 3 });
            drawing.drawLandmarks(hand, { color: '#ffffff', fillColor: '#0f9ba0', radius: 3 });
          }
          aspectRef.current = video.videoWidth / video.videoHeight;

          fpsTimesRef.current.push(timestampMs);
          while (fpsTimesRef.current.length && timestampMs - fpsTimesRef.current[0] > 1000) {
            fpsTimesRef.current.shift();
          }

          const frames = bufferRef.current;
          if (!frames.length || timestampMs - frames[frames.length - 1].t_ms >= MIN_FRAME_GAP_MS) {
            frames.push(toFrame(result, timestampMs));
            while (frames.length && timestampMs - frames[0].t_ms > WINDOW_MS) frames.shift();
          }

          if (result.landmarks.length > 0) lastHandSeenRef.current = timestampMs;

          // Detect a handshape change mid-hold.
          const hand = result.landmarks[0];
          if (!hand) {
            if (timestampMs - lastHandSeenRef.current >= HAND_LOST_GRACE_MS) poseRef.current = null;
          } else {
            const states = fingerStates(hand, aspectRef.current, poseRef.current);
            if (!poseRef.current) {
              poseRef.current = states;
              poseChangeCountRef.current = 0;
            } else if (sameStates(states, poseRef.current)) {
              poseChangeCountRef.current = 0;
            } else if (++poseChangeCountRef.current >= POSE_CHANGE_FRAMES) {
              poseRef.current = states;
              poseChangeCountRef.current = 0;
              generationRef.current += 1;
              abortRef.current?.abort();
              bufferRef.current = frames.filter((f) => timestampMs - f.t_ms <= KEEP_AFTER_CHANGE_MS);
              lastSentRef.current = timestampMs;
              setLive((current) => ({ ...current, predictions: [], modelVersion: null }));
            }
          }

          if (timestampMs - lastUiRef.current > 100) {
            lastUiRef.current = timestampMs;
            const hasHand = timestampMs - lastHandSeenRef.current < HAND_LOST_GRACE_MS;
            setLive((current) => ({
              ...current,
              hand: hasHand,
              handCount: result.landmarks.length,
              fps: fpsTimesRef.current.length,
              ...(!hasHand ? { predictions: [], modelVersion: null } : {}),
            }));
          }

          const handFrames = bufferRef.current.filter((frame) => frame.hands.length > 0).length;
          if (
            handFrames >= MIN_HAND_FRAMES &&
            !inFlightRef.current &&
            timestampMs - lastSentRef.current >= PREDICT_EVERY_MS
          ) {
            void sendRecognition([...bufferRef.current]);
          }
        };
        loop();
      } catch (error) {
        if (cancelled) return;
        setTracker('error');
        setTrackerError(error instanceof Error ? error.message : String(error));
      }
    }

    void start(videoElement, canvasElement);
    return () => {
      cancelled = true;
      cancelAnimationFrame(rafRef.current);
      abortRef.current?.abort();
      if (videoRef.current) videoRef.current.srcObject = null;
    };
  }, [camera, streamVersion]);

  return {
    videoRef,
    canvasRef,
    camera,
    tracker,
    trackerError,
    recognition,
    recognitionError,
    live,
    enable: () => void enable(),
    stop,
    facing,
    mirrored,
    canSwitch,
    switchCamera,
  };
}
