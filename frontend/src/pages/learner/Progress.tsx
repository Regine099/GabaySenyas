// My Progress: progress in each class the signer joined (each lesson with its practical exam), then recent attempts.
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import { listJoinedClasses, type JoinedClass } from '../../api/classes';
import { ALPHABET_LESSON_ID } from '../../api/lessons';
import ExamProgressBar from '../../components/ExamProgressBar';
import { useCourse } from '../../lib/useCourse';

type Result = { label: string; className: string };

const COMPLETED: Result = { label: 'Completed', className: 'bg-[#dcf5e6] text-[#1d7a4a]' };
const NO_DATA: Result = { label: 'No data', className: 'bg-[#d92d20] text-white' };

function percent(done: number, total: number) {
  return total ? Math.round((done / total) * 100) : 0;
}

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
  const { lessons: LESSONS, completed, exam, loading, error } = useCourse();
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

  // Scores are not stored yet, so recent attempts are the latest completed letters.
  // With nothing completed, show the first four letters as "No data".
  const rows =
    completed.length > 0
      ? [...completed].reverse().slice(0, 4).map((sign) => ({ sign, result: COMPLETED }))
      : LESSONS.slice(0, 4).map((l) => ({ sign: l.letter, result: NO_DATA }));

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
              const signs = c.lessons.reduce((n, l) => n + l.signs_total, 0);
              const pct = percent(done, signs);
              return (
                <article key={c.id} className="rounded-xl border border-line bg-white p-4 shadow-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <h2 className="text-base font-extrabold">{c.name}</h2>
                    <span className="text-sm font-extrabold text-navy-900">{pct}%</span>
                  </div>
                  <ProgressBar pct={pct} label={`${c.name} progress`} className="bg-navy-900" />
                  <p className="mt-1.5 text-[11px] text-muted">
                    {done} of {signs} signs complete
                  </p>
                  {c.lessons.length === 0 ? (
                    <p className="mt-3 text-xs text-muted">Your teacher hasn't added lessons to this class yet.</p>
                  ) : (
                    <ul className="mt-3 grid gap-2 border-t border-line pt-3">
                      {c.lessons.map((l) => {
                        const lessonPct = percent(l.signs_completed, l.signs_total);
                        return (
                          <li key={l.id}>
                            <div className="flex justify-between text-xs font-bold">
                              <span>{l.title}</span>
                              <span className="text-muted">
                                {l.signs_completed}/{l.signs_total}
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

        <section aria-labelledby="attempts-title" className="mt-5 rounded-xl border border-line bg-white px-4 pb-2 pt-4 shadow-sm sm:px-5">
          <h2 id="attempts-title" className="mb-3 text-lg font-extrabold">Recent attempts</h2>
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr className="text-left text-xs font-medium text-muted">
                <th scope="col" className="w-2/5 border-b border-line pb-2 font-medium">Sign</th>
                <th scope="col" className="w-[30%] border-b border-line pb-2 font-medium">Score</th>
                <th scope="col" className="border-b border-line pb-2 font-medium">Result</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={row.sign} className={i < rows.length - 1 ? 'border-b border-line' : ''}>
                  <th scope="row" className="py-3 text-left font-extrabold">{row.sign}</th>
                  <td className="py-3">—</td>
                  <td className="py-3">
                    <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-extrabold ${row.result.className}`}>
                      {row.result.label}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </main>
    </div>
  );
}

