// A short adaptive practice session inside Learn: a required checkpoint (letters not mastered yet, mid-course) or
// a spaced review (after the alphabet). No time limit. The guide picture is hidden behind a hint, since this is
// practice from memory. Accepted → easy or struggled (by speed, and whether the hint was used);
// "Don't know" → failed (back to Weak, and asked once more at the end). The summary shows each letter's strength change.
import { useCallback, useRef, useState } from 'react';
import PracticeView, { type AttemptStats } from './PracticeView';
import { OUTCOME_LABEL, STRENGTH_LABEL, recordAttempt, type AdaptiveCard, type AttemptDecision } from '../api/adaptive';
import type { Lesson } from '../data/lessons';

type Card = { signId: number; letter: string; retry: boolean };
type Result = { letter: string; decision: AttemptDecision };

interface Props {
  mode: 'checkpoint' | 'review';
  signs: AdaptiveCard[];
  // Review only: the spaced-review session number.
  session?: number;
  lessons: Lesson[];
  onDone: () => void;
}

const GIVE_UP: AttemptStats = { timeMs: 0, resets: 0, avgConfidence: null, confusedWith: null, hintUsed: false };

export default function AdaptiveSession({ mode, signs, session, lessons, onDone }: Props) {
  // Only letters whose lesson content is loaded (they all should be; this guards a lesson removed from the class).
  const [queue, setQueue] = useState<Card[]>(() =>
    signs
      .filter((s) => lessons.some((l) => l.letter === s.gloss))
      .map((s) => ({ signId: s.sign_id, letter: s.gloss, retry: false })),
  );
  const [pos, setPos] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [saveError, setSaveError] = useState('');
  const busy = useRef(false);

  const card = queue[pos] as Card | undefined;
  const lesson = card && lessons.find((l) => l.letter === card.letter);
  const title = mode === 'checkpoint' ? 'Checkpoint' : 'Review';

  const finish = useCallback(
    (accepted: boolean, stats: AttemptStats) => {
      if (!card || busy.current) return;
      busy.current = true;
      recordAttempt(card.signId, mode, accepted, stats, session)
        .then((d) => {
          // A retried letter only counts once in the summary: its first try.
          if (!card.retry) setResults((prev) => [...prev, { letter: card.letter, decision: d }]);
          if (d.outcome === 'failed' && !card.retry) setQueue((q) => [...q, { ...card, retry: true }]);
        })
        .catch(() => setSaveError("Couldn't save that answer. Check your connection."))
        .finally(() => {
          busy.current = false;
          setPos((p) => p + 1);
        });
    },
    [card, mode, session],
  );

  if (!card || !lesson) return <Summary title={title} mode={mode} results={results} saveError={saveError} onDone={onDone} />;

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-teal-brand">
            {title} · letter {pos + 1} of {queue.length}
            {card.retry ? ' · one more try' : ''}
          </p>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Sign “{card.letter}”</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === 'checkpoint'
              ? "The system added this checkpoint because these letters aren't mastered yet."
              : 'Spaced review: weaker letters come back more often, mastered ones now and then.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => finish(false, GIVE_UP)}
          className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-bold text-navy-900 hover:bg-surface"
        >
          Don't know
        </button>
      </div>
      {saveError && <p className="mb-3 text-sm font-bold text-red-600">{saveError}</p>}
      <PracticeView
        // A fresh id per queue position, so a retried letter starts with an empty hold.
        lesson={{ ...lesson, id: -(pos + 1) }}
        onCompleted={(_letter, stats) => finish(true, stats)}
        // Practice from memory: the guide picture stays behind a hint (which caps the try at Struggled).
        hideReference
      />
    </div>
  );
}

function Summary({
  title,
  mode,
  results,
  saveError,
  onDone,
}: {
  title: string;
  mode: Props['mode'];
  results: Result[];
  saveError: string;
  onDone: () => void;
}) {
  return (
    <div className="mx-auto max-w-2xl rounded-2xl border border-line bg-white p-6 text-center sm:p-8">
      <h1 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">{title} done</h1>
      <p className="mt-2 text-muted">Here is how the system updated each letter:</p>
      <ul className="mt-4 divide-y divide-line text-left">
        {results.map(({ letter, decision: d }) => (
          <li key={letter} className="flex items-center justify-between gap-3 py-2">
            <span className="text-lg font-extrabold">{letter}</span>
            <span className="text-sm font-bold text-muted">{OUTCOME_LABEL[d.outcome]}</span>
            <span className="text-sm font-bold">
              {d.strength_before ? STRENGTH_LABEL[d.strength_before] : '—'} → {STRENGTH_LABEL[d.strength]}
            </span>
          </li>
        ))}
      </ul>
      {saveError && <p className="mt-3 text-sm font-bold text-red-600">{saveError}</p>}
      <button
        type="button"
        onClick={onDone}
        className="mt-6 rounded-lg bg-teal-brand px-6 py-3 font-extrabold text-white hover:brightness-95"
      >
        {mode === 'checkpoint' ? 'Continue to the next letter' : 'Back to the lessons'}
      </button>
    </div>
  );
}
