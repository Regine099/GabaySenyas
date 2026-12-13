// My Progress: progress in each class the signer joined (each lesson with its practical exam), then the letters not mastered yet.
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { listJoinedClasses, type JoinedClass } from '../../api/classes';
import { ALPHABET_LESSON_ID } from '../../api/lessons';
import ExamProgressBar from '../../components/ExamProgressBar';
import { useCourse } from '../../lib/useCourse';
import { STRENGTH_LABEL, type Strength } from '../../api/adaptive';

// Tile colors by strength (same as the Learn sidebar).
const STRENGTH_TILE: Record<Strength, string> = {
  weak: 'border-red-200 bg-red-50',
  learning: 'border-amber-200 bg-amber-50',
  mastered: 'border-navy-900/30 bg-navy-900/10',
};

function ProgressBar({ pct, label, className }: { pct: number; label: string; className: string }) {
  return (
    <div
      className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#dbe6ea]"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
    >
      <div className={`h-full rounded-full ${className}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function Progress() {
  const { lessons: LESSONS, exam, adaptive, loading, error } = useCourse();
  const [classes, setClasses] = useState<JoinedClass[] | null>(null);
  const [classesError, setClassesError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    listJoinedClasses(ctrl.signal)
      .then(setClasses)
      .catch((e) => {
        if (!ctrl.signal.aborted) setClassesError(e instanceof Error ? e.message : 'Could not load your classes.');
      });
    return () => ctrl.abort();
  }, []);


  if (loading || error) {
    return (
      <div className="grid min-h-[60vh] place-items-center p-6 text-center font-bold text-muted">
        {error || 'Loading your progress…'}
      </div>
    );
  }

  if (LESSONS.length === 0) return <Navigate to="/home" replace />; // no class joined yet

  // Each learned sign's strength from the adaptive system (signs not learned yet aren't in the list).
  const signs = new Map((adaptive?.letters ?? []).map((c) => [c.gloss, c]));
  const unfinished = LESSONS.filter((l) => signs.get(l.letter)?.strength !== 'mastered');


  return (
    <div className="flex flex-col">

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <h1 className="mb-5 text-2xl font-extrabold tracking-tight sm:text-3xl">My Progress</h1>

        <section aria-label="Progress by class" className="grid gap-4 md:grid-cols-2">
          {classesError ? (
            <p role="alert" className="font-bold text-[#b42318]">{classesError}</p>
          ) : !classes ? (
            <p className="font-bold text-muted">Loading your classes…</p>
          ) : (
            classes.map((c) => {
              const done = c.lessons.reduce((n, l) => n + l.signs_completed, 0);
              const mastered = c.lessons.reduce((n, l) => n + l.signs_mastered, 0);
              const signs = c.lessons.reduce((n, l) => n + l.signs_total, 0);
              // Progress by strength: 100% only when every sign is mastered.
              const pct = c.mastery;
              return (
                <article key={c.id} className="rounded-xl border border-line bg-white p-4 shadow-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-base font-extrabold">{c.name}</h2>
                    <span className="text-sm font-extrabold text-navy-900">{pct}%</span>
                  </div>
                  <ProgressBar pct={pct} label={`${c.name} progress`} className="bg-navy-900" />
                  <p className="mt-1.5 text-[11px] text-muted">
                    {done} of {signs} signs learned · {mastered} mastered
                  </p>
                  {c.lessons.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">Your teacher hasn't added lessons to this class yet.</p>
                  ) : (
                    <ul className="mt-3 grid gap-2 border-t border-line pt-3">
                      {c.lessons.map((l) => {
                        const lessonPct = l.mastery;
                        return (
                          <li key={l.id}>
                            <div className="flex justify-between text-xs font-bold">
                              <span>{l.title}</span>
                              <span className="text-muted">
                                {lessonPct}% · {l.signs_mastered}/{l.signs_total} mastered
                              </span>
                            </div>
                            <ProgressBar pct={lessonPct} label={`${l.title} progress in ${c.name}`} className="bg-teal-brand" />
                            {l.id === ALPHABET_LESSON_ID && (
                              <ExamProgressBar exam={exam} unlocked={l.signs_completed === l.signs_total} className="mt-2" />
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </article>
              );
            })
          )}
        </section>

        <section aria-labelledby="signs-title" className="mt-5 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
          <h2 id="signs-title" className="text-lg font-extrabold">Letters to finish</h2>
          {unfinished.length === 0 ? (
            <p className="mt-2 text-sm font-bold text-teal-brand">✓ Every letter is mastered.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-muted">
                {unfinished.length} of {LESSONS.length} letters are not mastered yet.
              </p>
              <ul className="flex flex-wrap gap-2">
                {unfinished.map((l) => {
                  const card = signs.get(l.letter);
                  const label = card ? STRENGTH_LABEL[card.strength] : 'Not started';
                  return (
                    <li
                      key={l.id}
                      title={label}
                      aria-label={`${l.letter}: ${label}`}
                      className={`grid h-11 w-11 place-items-center rounded-lg border text-lg font-extrabold ${
                        card ? STRENGTH_TILE[card.strength] : 'border-line bg-surface text-muted'
                      }`}
                    >
                      {l.letter}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </section>
      </main>
    </div>
  );
}

