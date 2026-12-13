import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Lesson } from '../data/lessons';
import { usePractice } from '../lib/usePractice';

// Auto-accept: the model must see the lesson's letter this many times
// (one prediction every ~200 ms, so 12 ≈ holding the sign for about 2.5 seconds).
const REQUIRED_STREAK = 12;
const MIN_CONFIDENCE = 0.85; // the bar only moves when the model is at least this sure of the right letter
const MISS_PENALTY = 3; // a single wrong prediction takes this much off the hold
const MAX_MISSES = 2; // this many wrong predictions in a row resets the hold to 0
// Confusion: a wrong letter seen at least this often, at least this sure, is reported with the attempt.
const CONFUSION_MIN_COUNT = 3;
const CONFUSION_MIN_CONFIDENCE = 0.6;
const CELEBRATION_MS = 2000; // how long the "recognized" indicator stays on the camera

export interface AttemptStats {
  // From the first confident read of the right letter to the accept. The model often shows another
  // letter for a moment while it settles on the sign; that settling time isn't counted.
  timeMs: number;
  // Times a hold that had started dropped back to 0.
  resets: number;
  // Mean confidence of the predictions that were the right letter, or null if there were none.
  avgConfidence: number | null;
  // The wrong letter the camera saw most during this attempt, if it was seen often enough.
  confusedWith: string | null;
  // The learner opened the hidden guide picture (only possible with hideReference).
  hintUsed: boolean;
}

/** The camera's most frequent wrong letter, given counts of each. */
export function topConfusion(wrong: Record<string, number>): string | null {
  let best: string | null = null;
  for (const [label, n] of Object.entries(wrong)) {
    if (n >= CONFUSION_MIN_COUNT && (best === null || n > wrong[best])) best = label;
  }
  return best;
}

interface Props {
  lesson: Lesson;
  // stats measure this attempt: from the first prediction (hand seen) to acceptance.
  onCompleted: (letter: string, stats: AttemptStats) => void;
  // Replaces the reference-picture card (the practical exam shows the word to spell instead, with no picture).
  target?: ReactNode;
  // Shown after acceptance in place of the default "complete" message (the adaptive result panel).
  result?: ReactNode;
  // Mastering: hide the guide picture behind a "Show hint" button; opening it is reported as hintUsed.
  hideReference?: boolean;
}

export default function PracticeView({ lesson, onCompleted, target, result, hideReference = false }: Props) {
  const {
    videoRef,
    canvasRef,
    camera,
    tracker,
    trackerError,
    recognition,
    recognitionError,
    live,
    enable,
    facing,
    mirrored,
    canSwitch,
    switchCamera,
  } = usePractice(lesson.letter);
  const [imgOk, setImgOk] = useState(true);
  // Keyed by lesson id, not letter, so a word that repeats a letter (the exam's GABAY) asks for it again.
  const [completedId, setCompletedId] = useState<number | null>(null);
  const cameraOn = camera === 'on';
  const isCompleted = lesson.id === completedId;

  // The hold belongs to one lesson step. Reading it through the id means a new step starts at 0 in the very
  // render it appears; a reset effect would run one render late, and in that render the previous step's full
  // hold would auto-accept the new step (the exam advances on acceptance, so it skipped every other letter).
  const [hold, setHold] = useState({ id: lesson.id, streak: 0 });
  const streak = hold.id === lesson.id ? hold.streak : 0;
  const setStreak = useCallback(
    (next: (s: number) => number) =>
      setHold((h) => ({ id: lesson.id, streak: next(h.id === lesson.id ? h.streak : 0) })),
    [lesson.id],
  );
  const missesRef = useRef(0);
  // Read inside the prediction effect without re-running it when the hold changes.
  const streakRef = useRef(0);
  useEffect(() => {
    streakRef.current = streak;
  });
  // This attempt's measurements; restart with each new step and with "practice again".
  const freshStats = () => ({ start: 0, resets: 0, confSum: 0, confN: 0, wrong: {} as Record<string, number>, hint: false });
  const statsRef = useRef(freshStats());
  const resetHold = useCallback(() => {
    if (streakRef.current > 0) statsRef.current.resets += 1;
    streakRef.current = 0;
    setStreak(() => 0);
  }, [setStreak]);

  // The guide picture, when hideReference: hidden again for every new letter.
  const [hintShown, setHintShown] = useState(false);
  useEffect(() => setHintShown(false), [lesson.id]);
  const showHint = () => {
    setHintShown(true);
    statsRef.current.hint = true;
  };

  useEffect(() => {
    missesRef.current = 0;
    statsRef.current = freshStats();
  }, [lesson.id, isCompleted]);

  // Build up the hold with correct predictions. One shaky wrong prediction only knocks it back;
  // wrong predictions in a row, a handshape change (predictions cleared), or losing the hand reset it.
  useEffect(() => {
    if (isCompleted) return;
    const top = live.predictions[0];
    if (!top) {
      missesRef.current = 0;
      resetHold();
      return;
    }
    const rightLetter = top.label === lesson.letter;
    const stats = statsRef.current;
    if (rightLetter) {
      stats.confSum += top.confidence;
      stats.confN += 1;
    } else if (top.confidence >= CONFUSION_MIN_CONFIDENCE) {
      stats.wrong[top.label] = (stats.wrong[top.label] ?? 0) + 1;
    }
    // Right letter but not sure enough yet: hold the bar where it is (no progress, no penalty).
    if (rightLetter && top.confidence < MIN_CONFIDENCE) return;
    if (rightLetter) {
      if (stats.start === 0) stats.start = performance.now();
      missesRef.current = 0;
      setStreak((s) => s + 1);
    } else {
      missesRef.current += 1;
      if (missesRef.current >= MAX_MISSES) resetHold();
      else setStreak((s) => Math.max(0, s - MISS_PENALTY));
    }
  }, [live.predictions, lesson.letter, isCompleted, setStreak, resetHold]);

  // Flashy "recognized!" burst over the camera. It has its own timer instead of reading isCompleted,
  // because the exam moves to the next letter right away and the celebration should still play out.
  const [celebration, setCelebration] = useState<{ key: number } | null>(null);
  useEffect(() => {
    if (!celebration) return;
    const t = window.setTimeout(() => setCelebration(null), CELEBRATION_MS);
    return () => window.clearTimeout(t);
  }, [celebration]);

  // Accept automatically once the sign has been held long enough.
  useEffect(() => {
    if (streak >= REQUIRED_STREAK && !isCompleted) {
      const { start, resets, confSum, confN, wrong, hint } = statsRef.current;
      onCompleted(lesson.letter, {
        timeMs: start ? Math.round(performance.now() - start) : 0,
        resets,
        avgConfidence: confN ? confSum / confN : null,
        confusedWith: topConfusion(wrong),
        hintUsed: hint,
      });
      setCompletedId(lesson.id);
      setCelebration({ key: Date.now() });
    }
  }, [streak, isCompleted, lesson.letter, lesson.id, onCompleted]);

  const holdProgress = Math.min(streak / REQUIRED_STREAK, 1);

  return (
    <div className="grid gap-6 lg:grid-cols-[1.7fr_1fr]">
      {/* Camera panel */}
      <section className="overflow-hidden rounded-2xl bg-navy-900 text-white shadow">
        <div className="flex items-center justify-between bg-navy-800 px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <h3 className="font-extrabold">Camera practice</h3>
            <p className="text-xs text-slate-300">
              {cameraOn && facing === 'environment' && !mirrored
                ? 'Back camera · point it at the signer'
                : 'Keep your hand inside the guide'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            {canSwitch && (camera === 'on' || camera === 'requesting') && (
              <button
                type="button"
                onClick={switchCamera}
                disabled={camera === 'requesting'}
                aria-label={`Switch to ${facing === 'user' ? 'back' : 'front'} camera`}
                className="flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-bold hover:bg-white/20 disabled:opacity-50"
              >
                <svg
                  aria-hidden
                  viewBox="0 0 24 24"
                  className="h-4 w-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M20 7h-3l-2-3H9L7 7H4a1 1 0 0 0-1 1v11a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1V8a1 1 0 0 0-1-1Z" />
                  <path d="M9 13a3 3 0 0 1 5.2-2M15 13a3 3 0 0 1-5.2 2" />
                  <path d="M14.5 9.5v1.7h-1.7M9.5 16.5v-1.7h1.7" />
                </svg>
                {facing === 'user' ? 'Back camera' : 'Front camera'}
              </button>
            )}
            <span
              aria-label={cameraOn ? 'Camera on' : 'Camera off'}
              className={`h-2.5 w-2.5 rounded-full ${cameraOn ? 'bg-emerald-400' : 'bg-slate-500'}`}
            />
          </div>
        </div>

        {/* Portrait frame on phones (front cameras usually stream portrait there), 4:3 from sm up. */}
        <div className="relative aspect-[3/4] max-h-[70vh] w-full bg-navy-950 sm:aspect-[4/3] sm:max-h-none">
          {/* Video and landmark layer. The front camera is mirrored so it behaves like a mirror;
              the back camera is shown as-is. Landmarks are always computed on the raw frame. */}
          <video
            ref={videoRef}
            muted
            playsInline
            className={`absolute inset-0 h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''} ${cameraOn ? '' : 'hidden'}`}
          />
          <canvas
            ref={canvasRef}
            className={`absolute inset-0 h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''} ${cameraOn ? '' : 'hidden'}`}
          />

          {cameraOn ? (
            <>
              <div className="pointer-events-none absolute inset-[12%] rounded-2xl border-2 border-dashed border-white/50" />
              {tracker === 'loading' && <Overlay>Loading hand tracking…</Overlay>}
              {tracker === 'error' && <Overlay>{trackerError || 'Could not load hand tracking.'}</Overlay>}
              {celebration && <Celebration key={celebration.key} />}
              {/* Phones: the status panel sits below the camera, out of view while signing,
                  so mirror the essentials on top of the video. */}
              {tracker === 'ready' && (
                <div className="absolute inset-x-2 bottom-2 rounded-xl bg-navy-950/80 px-3 py-2 backdrop-blur-sm lg:hidden">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>
                      {isCompleted
                        ? `✓ “${lesson.letter}” complete!`
                        : live.predictions[0]
                          ? `Seeing “${live.predictions[0].label}” · ${Math.round(live.predictions[0].confidence * 100)}%`
                          : live.hand
                            ? 'Reading your hand…'
                            : `Show “${lesson.letter}” inside the guide`}
                    </span>
                    <span>{Math.round((isCompleted ? 1 : holdProgress) * 100)}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/20" aria-hidden>
                    <div
                      className="h-full rounded-full bg-teal-300 transition-all duration-200"
                      style={{ width: `${(isCompleted ? 1 : holdProgress) * 100}%` }}
                    />
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="absolute inset-3 grid place-items-center rounded-2xl border border-dashed border-white/30 p-4 text-center sm:inset-6 sm:p-6">
              <div>
                <div className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-xl bg-white/10 text-2xl">📷</div>
                {camera === 'denied' ? (
                  <>
                    <h4 className="text-lg font-extrabold">Camera access is blocked</h4>
                    <p className="mx-auto mt-1 max-w-xs text-sm text-slate-300">
                      Allow camera access for this site in your browser's settings (or the camera icon in the address
                      bar), then try again.
                    </p>
                  </>
                ) : camera === 'error' ? (
                  <>
                    <h4 className="text-lg font-extrabold">Camera not available</h4>
                    <p className="mx-auto mt-1 max-w-xs text-sm text-slate-300">
                      {window.isSecureContext
                        ? 'Use a device with a camera (webcam or phone) and make sure no other app is using it, then try again.'
                        : 'Phones only allow the camera on secure (https://) pages. Open the https:// address instead.'}
                    </p>
                  </>
                ) : (
                  <>
                    <h4 className="text-lg font-extrabold">Turn on your camera</h4>
                    <p className="mx-auto mt-1 max-w-xs text-sm text-slate-300">
                      Works with a webcam or your phone's camera. Your video stays on your device and is not uploaded.
                    </p>
                  </>
                )}
                <button
                  type="button"
                  onClick={enable}
                  disabled={camera === 'requesting'}
                  className="mt-4 rounded-lg bg-amber-brand px-5 py-2.5 text-sm font-extrabold text-navy-900 hover:brightness-95 disabled:opacity-60"
                >
                  {camera === 'requesting'
                    ? 'Waiting for permission…'
                    : camera === 'off'
                      ? 'Enable camera'
                      : 'Try again'}
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Right column */}
      <div className="flex flex-col gap-4">
        {target ?? (
          <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
            <p className="text-[11px] font-bold uppercase tracking-widest text-muted">Your target</p>
            <div className="mt-3 flex items-center gap-4">
              <div className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-xl bg-surface sm:h-20 sm:w-20">
                {hideReference && !hintShown ? (
                  <span className="text-3xl font-extrabold text-muted" aria-hidden="true">?</span>
                ) : imgOk ? (
                  <img
                    key={lesson.letter}
                    src={lesson.image}
                    alt={`Reference for ${lesson.letter}`}
                    onError={() => setImgOk(false)}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <span className="text-2xl font-extrabold text-muted">{lesson.letter}</span>
                )}
              </div>
              <div>
                <p className="text-3xl font-extrabold">{lesson.letter}</p>
                {hideReference && !hintShown ? (
                  <>
                    <p className="text-sm text-muted">Sign it from memory.</p>
                    <button
                      type="button"
                      onClick={showHint}
                      className="mt-1 text-sm font-bold text-teal-brand underline hover:brightness-90"
                    >
                      Show hint
                    </button>
                  </>
                ) : (
                  <p className="text-sm text-muted">
                    {hideReference ? 'Hint shown: this try counts as Struggled at best.' : 'Match the reference handshape.'}
                  </p>
                )}
              </div>
            </div>
          </section>
        )}

        <section className="rounded-2xl border border-line bg-white p-4 sm:p-5" aria-live="polite">
          <h3 className="font-extrabold">Recognition preview</h3>
          <Preview
            cameraOn={cameraOn}
            tracker={tracker}
            recognition={recognition}
            recognitionError={recognitionError}
            live={live}
          />
          {isCompleted ? (
            <div className="mt-4 rounded-lg bg-teal-soft px-4 py-3">
              {result ?? (
                <p className="text-sm font-extrabold text-teal-brand">
                  ✓ Correct! “{lesson.letter}” is complete. The next letter is unlocked.
                </p>
              )}
              <button
                type="button"
                onClick={() => {
                  setCompletedId(null);
                  setStreak(() => 0);
                }}
                className="mt-3 rounded-lg border border-teal-brand bg-white px-4 py-1.5 text-sm font-bold text-teal-brand hover:bg-teal-brand hover:text-white"
              >
                ↻ Try again
              </button>
            </div>
          ) : (
            <div className="mt-4">
              <div className="flex justify-between text-xs font-bold text-muted">
                <span>{streak > 0 ? `Hold “${lesson.letter}”…` : `Sign “${lesson.letter}” to pass`}</span>
                <span>{Math.round(holdProgress * 100)}%</span>
              </div>
              <div
                className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"
                role="progressbar"
                aria-valuenow={Math.round(holdProgress * 100)}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-teal-brand transition-all duration-200"
                  style={{ width: `${holdProgress * 100}%` }}
                />
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

// Simple "recognized" indicator: a green outline around the camera and a badge in the middle.
function Celebration() {
  return (
    <div className="pointer-events-none absolute inset-0 z-10" role="status" aria-live="assertive">
      <div className="absolute inset-0 shadow-[inset_0_0_0_4px_rgb(52,211,153)]" />
      <div className="absolute inset-0 grid place-items-center">
        <span className="flex items-center gap-1.5 rounded-full bg-emerald-500 px-4 py-1.5 text-sm font-extrabold text-white shadow-lg">
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden>
            <path d="M5 12.5l4.5 4.5L19 7.5" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Recognized
        </span>
      </div>
    </div>
  );
}

function Overlay({ children }: { children: React.ReactNode }) {
  return (
    <div className="absolute inset-0 grid place-items-center bg-navy-950/70 p-6 text-center text-sm text-slate-200">
      {children}
    </div>
  );
}

function Preview({
  cameraOn,
  tracker,
  recognition,
  recognitionError,
  live,
}: {
  cameraOn: boolean;
  tracker: 'loading' | 'ready' | 'error';
  recognition: 'waiting' | 'loading' | 'ready' | 'error';
  recognitionError: string;
  live: {
    hand: boolean;
    handCount: number;
    fps: number;
    predictions: { label: string; confidence: number }[];
    modelVersion: string | null;
  };
}) {
  const top = live.predictions[0];

  return (
    <div className="mt-3">
      {!cameraOn ? (
        <p className="text-sm leading-snug text-muted">
          Backend recognition will appear here after you enable the camera.
        </p>
      ) : tracker === 'loading' ? (
        <p className="text-sm leading-snug text-muted">Starting hand tracking…</p>
      ) : tracker === 'error' ? (
        <p className="rounded bg-rose-50 p-2 text-sm text-rose-700">{recognitionError || 'Hand tracking failed.'}</p>
      ) : recognition === 'error' ? (
        <p className="rounded bg-rose-50 p-2 text-sm text-rose-700">{recognitionError}</p>
      ) : !live.hand ? (
        <p className="text-sm leading-snug text-muted">Show your hand to the camera and keep it inside the guide.</p>
      ) : !top && recognition === 'loading' ? (
        <p className="text-sm leading-snug text-muted">Sending hand landmarks to the backend…</p>
      ) : top ? (
        <>
          <p className="text-sm text-muted">Top backend prediction</p>
          <p className="mt-1 text-4xl font-extrabold text-navy-900">{top.label}</p>
          <p className="mt-1 text-sm text-muted">{Math.round(top.confidence * 100)}% confidence</p>
          {live.predictions.length > 1 && (
            <ol className="mt-3 space-y-1 text-sm text-muted">
              {live.predictions.slice(1).map((prediction) => (
                <li key={prediction.label}>
                  {prediction.label} · {Math.round(prediction.confidence * 100)}%
                </li>
              ))}
            </ol>
          )}
          <p className="mt-3 text-xs text-muted">
            Preview only{live.modelVersion ? ` · model ${live.modelVersion}` : ''}. Rating and feedback are not yet
            available through the production attempt API.
          </p>
        </>
      ) : (
        <p className="text-sm leading-snug text-muted">Collecting a short hand sequence for recognition…</p>
      )}
      {cameraOn && tracker === 'ready' && (
        <p className="mt-3 text-xs text-muted">
          {live.fps} FPS · {live.handCount} hand{live.handCount === 1 ? '' : 's'}
        </p>
      )}
    </div>
  );
}
