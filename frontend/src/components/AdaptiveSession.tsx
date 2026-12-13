// A short adaptive practice session inside Learn: a section quiz (Quizlet-style: the section's letters in random
// order, each signed right `needed` times, plus weak letters from earlier sections) or a spaced review (after the
// alphabet). No time limit. The guide picture is hidden behind a hint, since this is practice from memory.
// Accepted → easy or struggled (by speed, and whether the hint was used); "Don't know" → failed (back to Weak).
// A missed letter goes to the back of the line and comes again until it's signed right.
// The summary shows each letter's first try and its strength change.
import { useCallback, useRef, useState } from 'react';
import PracticeView, { type AttemptStats } from './PracticeView';
import { OUTCOME_LABEL, STRENGTH_LABEL, recordAttempt, type AdaptiveCard, type AttemptDecision } from '../api/adaptive';
import type { Lesson } from '../data/lessons';

type Card = { signId: number; letter: string };
// first: the letter's first try (its rating); last: its latest (its strength now).
type Result = { letter: string; first: AttemptDecision; last: AttemptDecision };

interface Props {
  mode: 'quiz' | 'review';
  // needed: how many more correct signs the letter needs (default 1).
  signs: (AdaptiveCard & { needed?: number })[];
  // Shown in the header, e.g. "A–E quiz" or "Review".
  title: string;
  // Review only: the spaced-review session number.
  session?: number;
  lessons: Lesson[];
  onDone: () => void;
}

const GIVE_UP: AttemptStats = { timeMs: 0, resets: 0, avgConfidence: null, confusedWith: null, hintUsed: false };

function shuffle<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export default function AdaptiveSession({ mode, signs, title, session, lessons, onDone }: Props) {
  // Only letters whose lesson content is loaded (they all should be; this guards a lesson removed from the class).
  const [start] = useState(() => {
    const cards = signs.filter((s) => lessons.some((l) => l.letter === s.gloss));
    const needed = Object.fromEntries(cards.map((s) => [s.sign_id, Math.max(1, s.needed ?? 1)]));
    // A quiz asks in random order; review keeps the system's weakest-first order.
    const order = (mode === 'quiz' ? shuffle(cards) : cards).map((s) => ({ signId: s.sign_id, letter: s.gloss }));
    return { order, needed };
  });
  const [queue, setQueue] = useState<Card[]>(start.order);
  const [left, setLeft] = useState<Record<number, number>>(start.needed);
  const [asked, setAsked] = useState(0);
  const [results, setResults] = useState<Result[]>([]);
  const [saveError, setSaveError] = useState('');
  const busy = useRef(false);

  const card = queue[0] as Card | undefined;
  const lesson = card && lessons.find((l) => l.letter === card.letter);
  const total = Object.values(start.needed).reduce((a, b) => a + b, 0);
  const done = total - Object.values(left).reduce((a, b) => a + b, 0);

  const finish = useCallback(
    (accepted: boolean, stats: AttemptStats) => {
      if (!card || busy.current) return;
      busy.current = true;
      const rest = queue.slice(1);
      recordAttempt(card.signId, mode, accepted, stats, session)
        .then((d) => {
          setSaveError('');
          setResults((prev) =>
            prev.some((r) => r.letter === card.letter)
              ? prev.map((r) => (r.letter === card.letter ? { ...r, last: d } : r))
              : [...prev, { letter: card.letter, first: d, last: d }],
          );
          const remaining = accepted ? left[card.signId] - 1 : left[card.signId];
          setLeft((prev) => ({ ...prev, [card.signId]: remaining }));
          setQueue(remaining > 0 ? [...rest, card] : rest);
        })
        .catch(() => {
          setSaveError("Couldn't save that answer. Check your connection.");
          setQueue([...rest, card]); // not counted: ask it again later
        })
        .finally(() => {
          busy.current = false;
          setAsked((n) => n + 1);
        });
    },
    [card, queue, left, mode, session],
  );

  if (!card || !lesson) return <Summary title={title} mode={mode} results={results} saveError={saveError} onDone={onDone} />;

  const more = left[card.signId];
  return (
    <div>
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-bold text-teal-brand">
            {title} · {done} of {total} signed right
          </p>
          <h1 className="text-2xl font-extrabold sm:text-3xl">Sign “{card.letter}”</h1>
          <p className="mt-1 text-sm text-muted">
            {mode === 'quiz'
              ? `From memory. ${more > 1 ? `Sign it right ${more} more times to pass.` : 'One more right sign to pass this letter.'} Missed letters come back.`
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
        // A fresh id per ask, so a repeated letter starts with an empty hold.
        lesson={{ ...lesson, id: -(asked + 1) }}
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
      <h1 className="text-2xl font-extrabold text-navy-900 sm:text-3xl">{mode === 'quiz' ? `${title} passed` : `${title} done`}</h1>
      <p className="mt-2 text-muted">Your first try at each letter, and how the system updated it:</p>
      <ul className="mt-4 divide-y divide-line text-left">
        {results.map(({ letter, first, last }) => (
          <li key={letter} className="flex items-center justify-between gap-3 py-2">
            <span className="text-lg font-extrabold">{letter}</span>
            <span className="text-sm font-bold text-muted">{OUTCOME_LABEL[first.outcome]}</span>
            <span className="text-sm font-bold">
              {first.strength_before ? STRENGTH_LABEL[first.strength_before] : '—'} → {STRENGTH_LABEL[last.strength]}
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
        {mode === 'quiz' ? 'Continue to the next section' : 'Back to the lessons'}
      </button>
    </div>
  );
}
