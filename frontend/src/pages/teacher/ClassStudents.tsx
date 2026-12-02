// FSL Teacher: the signers in one class and how far each has got. Loads when opened.
import { useEffect, useState } from 'react';
import { ApiError } from '../../api/client';
import { getClassProgress, type ClassProgress, type ClassRoom } from '../../api/classes';
import { ALPHABET_LESSON_ID } from '../../api/lessons';
import ExamProgressBar from '../../components/ExamProgressBar';

function percent(done: number, total: number) {
  return total ? Math.round((done / total) * 100) : 0;
}

function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      className="h-2 w-full overflow-hidden rounded-full bg-line"
    >
      <div className="h-full rounded-full bg-teal-brand" style={{ width: `${pct}%` }} />
    </div>
  );
}

export default function ClassStudents({ classRoom }: { classRoom: ClassRoom }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<ClassProgress | null>(null);
  const [error, setError] = useState('');

  // Reload whenever it's opened, or the class's lessons/members change while open.
  const lessonsKey = classRoom.lessons.map((l) => l.id).join(',');
  useEffect(() => {
    if (!open) return;
    const ctrl = new AbortController();
    setError('');
    getClassProgress(classRoom.id, ctrl.signal)
      .then(setData)
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e instanceof ApiError ? e.message : 'Could not load student progress.');
      });
    return () => ctrl.abort();
  }, [open, classRoom.id, classRoom.members_total, lessonsKey]);

  const panelId = `students-${classRoom.id}`;

  return (
    <div className="mt-4 border-t border-line pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-lg py-1 text-left text-sm font-bold text-navy-900 hover:text-teal-brand"
      >
        <span>Student progress ({classRoom.members_total})</span>
        <span aria-hidden className={`transition ${open ? 'rotate-180' : ''}`}>
          ▾
        </span>
      </button>

      {open && (
        <div id={panelId} className="mt-2">
          {error ? (
            <p role="alert" className="text-sm font-semibold text-[#b42318]">
              {error}
            </p>
          ) : !data ? (
            <p className="text-sm text-muted">Loading…</p>
          ) : data.students.length === 0 ? (
            <p className="text-sm text-muted">
              No signers have joined yet. Share the class code <strong>{classRoom.join_code}</strong> with them.
            </p>
          ) : (
            <ul className="grid gap-2">
              {data.students.map((s) => {
                const pct = percent(s.signs_completed, data.signs_total);
                return (
                  <li key={s.id} className="rounded-lg border border-line p-3">
                    <div className="flex items-baseline justify-between gap-3">
                      <p className="truncate font-bold text-navy-900">{s.name}</p>
                      <p className="shrink-0 text-sm font-extrabold text-teal-brand">{pct}%</p>
                    </div>
                    <div className="mt-1.5">
                      <Bar pct={pct} label={`${s.name}: ${pct}% of the class's signs complete`} />
                    </div>
                    {data.lessons.length > 1 && (
                      <ul className="mt-2 grid gap-1 text-xs text-muted sm:grid-cols-2">
                        {data.lessons.map((lesson) => {
                          const done = s.lessons.find((l) => l.id === lesson.id)?.signs_completed ?? 0;
                          return (
                            <li key={lesson.id} className="flex justify-between gap-2">
                              <span className="truncate">{lesson.title}</span>
                              <span className="font-bold">
                                {done}/{lesson.signs_total}
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <p className="mt-1.5 text-xs text-muted">
                      {s.signs_completed} of {data.signs_total} signs complete
                    </p>
                    {data.lessons
                      .filter((lesson) => lesson.id === ALPHABET_LESSON_ID)
                      .map((lesson) => {
                        const mine = s.lessons.find((l) => l.id === lesson.id);
                        return (
                          <ExamProgressBar
                            key={lesson.id}
                            exam={mine?.exam ?? null}
                            unlocked={(mine?.signs_completed ?? 0) === lesson.signs_total}
                            className="mt-2"
                          />
                        );
                      })}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
