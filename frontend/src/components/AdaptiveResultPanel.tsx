// What the adaptive system measured and decided after one attempt, in plain words.
import type { AttemptStats } from './PracticeView';
import type { Lesson } from '../data/lessons';
import { OUTCOME_LABEL, STRENGTH_LABEL, type AttemptDecision } from '../api/adaptive';

const OUTCOME_STYLE = {
  easy: 'bg-emerald-100 text-emerald-800',
  struggled: 'bg-amber-100 text-amber-800',
  failed: 'bg-red-100 text-red-700',
} as const;

interface Props {
  letter: string;
  stats: AttemptStats | null;
  // null while saving, or if the save failed (error is set then).
  decision: AttemptDecision | null;
  error?: string;
  // Used for the side-by-side pictures when the camera confused this letter with another.
  lessons: Lesson[];
  // Learn only: say when this letter's section quiz comes.
  showQuizNote?: boolean;
}

export default function AdaptiveResultPanel({ letter, stats, decision, error, lessons, showQuizNote }: Props) {
  if (error) return <p className="text-sm font-bold text-red-600">{error}</p>;
  if (!decision) return <p className="text-sm font-bold text-muted">Saving your result…</p>;

  const confused = decision.confused_with ? lessons.find((l) => l.letter === decision.confused_with) : undefined;
  const self = lessons.find((l) => l.letter === letter);

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-extrabold ${OUTCOME_STYLE[decision.outcome]}`}>
          {OUTCOME_LABEL[decision.outcome]}
        </span>
        {stats && decision.outcome !== 'failed' && (
          <span className="text-xs font-bold text-muted">
            {(stats.timeMs / 1000).toFixed(1)}s
            {stats.avgConfidence !== null && ` · ${Math.round(stats.avgConfidence * 100)}% sure`}
          </span>
        )}
      </div>

      <p className="font-bold text-navy-900">{decisionSentence(letter, decision)}</p>

      {confused && (
        <div className="rounded-lg bg-white p-3">
          <p className="font-bold text-navy-900">
            The camera often read your sign as “{confused.letter}”. Compare the two:
          </p>
          <div className="mt-2 flex gap-3">
            {[self, confused].map(
              (l) =>
                l && (
                  <figure key={l.letter} className="text-center">
                    <img src={l.image} alt={`Reference for ${l.letter}`} className="h-16 w-16 rounded-lg object-cover" />
                    <figcaption className="mt-1 text-xs font-extrabold">{l.letter}</figcaption>
                  </figure>
                ),
            )}
          </div>
          {self?.tip && <p className="mt-2 text-muted">Tip for “{letter}”: {self.tip}</p>}
        </div>
      )}

      {showQuizNote && quizSentence(letter, decision) && <p className="text-muted">{quizSentence(letter, decision)}</p>}
    </div>
  );
}

function decisionSentence(letter: string, d: AttemptDecision): string {
  const now = STRENGTH_LABEL[d.strength];
  if (d.placed) return `“${letter}” starts at ${now}, based on how quickly and steadily you signed it.`;
  const before = d.strength_before ? STRENGTH_LABEL[d.strength_before] : null;
  if (d.box > (d.box_before ?? 0)) return `“${letter}” moved up from ${before} to ${now}.`;
  if (d.box < (d.box_before ?? 0)) return `“${letter}” dropped from ${before} to ${now}. It will come back for practice soon.`;
  return `“${letter}” stays at ${now}.${d.outcome === 'struggled' ? ' Sign it a bit faster to move it up.' : ''}`;
}

function quizSentence(letter: string, d: AttemptDecision): string {
  const section = d.sections.find((s) => s.glosses.includes(letter));
  if (!section || section.passed) return '';
  const range = section.glosses.length > 1 ? `${section.glosses[0]}–${section.glosses[section.glosses.length - 1]}` : letter;
  const last = section.glosses[section.glosses.length - 1];
  if (d.quiz && d.quiz.signs.some((s) => s.gloss === letter)) {
    return `The ${range} quiz is ready: sign each letter right twice, from memory, to unlock the next letters.`;
  }
  return `The ${range} quiz starts after you learn “${last}”.`;
}
