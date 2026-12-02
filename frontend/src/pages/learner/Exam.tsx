// Practical exam, unlocked after every letter of the FSL Alphabet is complete:
// fingerspell each word letter by letter on camera. Same recognition and hold-to-accept rule as practice,
// but with no reference picture. Each finished word is saved, so leaving and coming back resumes the exam.
import { useCallback, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import PracticeView from '../../components/PracticeView';
import { ALPHABET_LESSON_ID } from '../../api/lessons';
import { saveExamProgress, type ExamProgress, type ExamResult } from '../../api/progress';
import { EXAM_WORDS } from '../../data/exam';
import { useCourse } from '../../lib/useCourse';


export default function Exam() {
  const { lessons, completed, exam: saved, setExam: setSaved, loading, error } = useCourse();
  if (loading || error) {
    return <p className="p-6 text-center font-bold text-muted">{error || 'Loading…'}</p>;
  }
  if (lessons.length === 0 || !saved) return <Navigate to="/home" replace />; // no class joined yet
  const doneCount = lessons.filter((l) => completed.includes(l.letter)).length;
  return <ExamContent doneCount={doneCount} total={lessons.length} saved={saved} setSaved={setSaved} />;
}

function ExamContent({ doneCount, total, saved, setSaved }: {
  doneCount: number;
  total: number;
  saved: ExamProgress;
  setSaved: (p: ExamProgress) => void;
}) {
  const [started, setStarted] = useState(false);
  const [letterIndex, setLetterIndex] = useState(0);
  // One result per finished word; the next word to spell is results.length.
  // Saved results for a different word list can't be resumed.
  const [results, setResults] = useState<ExamResult[]>(() =>
    saved.total_words === EXAM_WORDS.length ? saved.results : [],
  );
  const [saveError, setSaveError] = useState('');

  const save = useCallback((next: ExamResult[]) => {
    setResults(next);
    setSaveError('');
    saveExamProgress(ALPHABET_LESSON_ID, EXAM_WORDS.length, next)
      .then(setSaved)
      .catch(() => setSaveError("Couldn't save your exam progress. Check your connection; finished words may need redoing."));
  }, [setSaved]);

  const finishWord = useCallback(
    (result: ExamResult) => {
      save([...results, result]);
      setLetterIndex(0);
    },
    [results, save],
  );

  const wordIndex = results.length;
  const current = EXAM_WORDS[wordIndex];
  const onLetterSigned = useCallback(() => {
    if (!current) return;
    if (letterIndex + 1 >= current.word.length) finishWord('passed');
    else setLetterIndex((i) => i + 1);
  }, [current, letterIndex, finishWord]);

  function restart() {
    setLetterIndex(0);
    setStarted(true);
    save([]);
  }

  const unlocked = doneCount === total;

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      <p className="text-[11px] font-bold uppercase tracking-widest text-teal-brand">FSL Alphabet</p>
      <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">Practical exam</h1>
      <ExamStats saved={saved} />
      {saveError && (
        <p role="alert" className="mt-3 text-sm font-bold text-[#b42318]">
          {saveError}
        </p>
      )}

      {!unlocked ? (
        <Card>
          <p className="font-bold text-navy-900">Finish every letter of the FSL Alphabet to unlock the exam.</p>
          <p className="mt-1 text-sm text-muted">
            You have completed {doneCount} of {total} letters.
          </p>
          <Link to="/learn" className={`${BTN} mt-4 bg-navy-900 text-white hover:bg-navy-800`}>
            Continue learning
          </Link>
        </Card>
      ) : !started && current ? (
        <Card>
          <p className="font-bold text-navy-900">Fingerspell {EXAM_WORDS.length} words, one letter at a time.</p>
          <p className="mt-1 text-sm text-muted">
            Hold each letter until it is accepted, then the next letter starts. There are no reference pictures. If you
            get stuck you can skip a word, but it won't count.
          </p>
          <ol className="mt-4 flex flex-wrap gap-2">
            {EXAM_WORDS.map((w) => (
              <li key={w.word} className="rounded-lg bg-surface px-3 py-1.5 text-sm font-bold text-navy-900">
                {w.word} <span className="font-semibold text-muted">· {w.meaning}</span>
              </li>
            ))}
          </ol>
          {wordIndex > 0 ? (
            <>
              <p className="mt-4 text-sm font-bold text-navy-900">
                You stopped at word {wordIndex + 1} of {EXAM_WORDS.length}. Your finished words are saved.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button type="button" onClick={() => setStarted(true)} className={`${BTN} bg-teal-brand text-white`}>
                  Resume exam
                </button>
                <button type="button" onClick={restart} className={`${BTN} border border-line text-muted hover:text-navy-900`}>
                  Start over
                </button>
              </div>
            </>
          ) : (
            <button type="button" onClick={() => setStarted(true)} className={`${BTN} mt-5 bg-teal-brand text-white`}>
              Start exam
            </button>
          )}
        </Card>
      ) : !current ? (
        <ExamResults results={results} onRetake={restart} />
      ) : (
        <div className="mt-6">
          <PracticeView
            lesson={{
              id: -(wordIndex * 100 + letterIndex + 1),
              letter: current.word[letterIndex],
              type: 'static',
              steps: [],
              image: '',
            }}
            onCompleted={onLetterSigned}
            target={
              <section className="rounded-2xl border border-line bg-white p-4 sm:p-5">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-muted">
                  <span>
                    Word {wordIndex + 1} of {EXAM_WORDS.length}
                  </span>
                  <span>{current.meaning}</span>
                </div>
                <p className="mt-3 flex flex-wrap gap-1.5" aria-label={`Spell ${current.word}`}>
                  {[...current.word].map((ch, i) => (
                    <span
                      key={i}
                      className={`grid size-10 place-items-center rounded-lg text-xl font-extrabold ${
                        i < letterIndex
                          ? 'bg-teal-soft text-teal-brand'
                          : i === letterIndex
                            ? 'bg-navy-900 text-white ring-2 ring-teal-brand ring-offset-2'
                            : 'bg-surface text-muted'
                      }`}
                    >
                      {ch}
                    </span>
                  ))}
                </p>
                <p className="mt-3 text-sm text-muted">
                  Sign <span className="font-extrabold text-navy-900">“{current.word[letterIndex]}”</span> and hold it.
                </p>
                <button
                  type="button"
                  onClick={() => finishWord('skipped')}
                  className="mt-4 rounded-lg border border-line px-3 py-1.5 text-sm font-bold text-muted hover:text-navy-900"
                >
                  Skip this word
                </button>
              </section>
            }
          />
        </div>
      )}
    </main>
  );
}

/** Saved results across attempts: how many finished, and the best score. */
function ExamStats({ saved }: { saved: ExamProgress }) {
  if (saved.attempts_count === 0) return null;
  return (
    <p className="mt-2 text-sm text-muted">
      Best score{' '}
      <span className="font-extrabold text-navy-900">
        {saved.best_passed} / {saved.total_words}
      </span>{' '}
      · {saved.attempts_count} {saved.attempts_count === 1 ? 'attempt' : 'attempts'} finished
    </p>
  );
}

function ExamResults({ results, onRetake }: { results: ExamResult[]; onRetake: () => void }) {
  const passed = results.filter((r) => r === 'passed').length;
  return (
    <Card>
      <p className="text-3xl font-extrabold text-navy-900">
        {passed} / {EXAM_WORDS.length}
      </p>
      <p className="mt-1 font-bold text-navy-900">
        {passed === EXAM_WORDS.length ? 'Perfect! You spelled every word.' : 'words spelled correctly'}
      </p>
      <ul className="mt-4 grid gap-2 sm:grid-cols-2">
        {EXAM_WORDS.map((w, i) => (
          <li key={w.word} className="flex items-center justify-between rounded-lg bg-surface px-3 py-2 text-sm">
            <span className="font-bold text-navy-900">{w.word}</span>
            <span className={results[i] === 'passed' ? 'font-bold text-teal-brand' : 'font-bold text-[#b42318]'}>
              {results[i] === 'passed' ? '✓ Spelled' : 'Skipped'}
            </span>
          </li>
        ))}
      </ul>
      <button type="button" onClick={onRetake} className={`${BTN} mt-5 bg-navy-900 text-white hover:bg-navy-800`}>
        Retake exam
      </button>
    </Card>
  );
}

const BTN = 'inline-flex rounded-lg px-4 py-2.5 text-sm font-bold';

function Card({ children }: { children: React.ReactNode }) {
  return <section className="mt-6 max-w-2xl rounded-2xl border border-line bg-white p-5 shadow-sm">{children}</section>;
}
