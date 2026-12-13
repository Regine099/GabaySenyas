// FSL Teacher: create classes, deploy lesson packages (e.g. the FSL Alphabet), and share each class's join code.
import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '../../api/client';
import { createClass, deleteClass, deployLesson, listClasses, undeployLesson, type ClassRoom } from '../../api/classes';
import ConfirmDialog from '../../components/ConfirmDialog';
import ClassStudents from './ClassStudents';
import { listLessons, type LessonSummary } from '../../api/lessons';

const INPUT =
  'mt-1.5 block w-full rounded-lg border border-line bg-white px-3 py-2.5 font-normal text-navy-900 placeholder:text-slate-400 focus:border-teal-brand focus:outline-none';
const BTN = 'rounded-lg px-3 py-2 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-60';
const ERROR = 'mt-2 text-sm font-semibold text-[#b42318]';

function errorText(error: unknown) {
  return error instanceof ApiError ? error.message : 'Something went wrong. Please try again.';
}

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

function CopyCodeButton({ code }: { code: string }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (status === 'idle') return;
    const timer = setTimeout(() => setStatus('idle'), 2000);
    return () => clearTimeout(timer);
  }, [status]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  }

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy class code ${code}`}
      className={`${BTN} ml-2 border border-line bg-white py-1 text-navy-900 hover:bg-slate-50`}
    >
      <span aria-live="polite">{status === 'copied' ? 'Copied!' : status === 'failed' ? 'Copy failed' : 'Copy'}</span>
    </button>
  );
}

export default function Classes() {
  const [classes, setClasses] = useState<ClassRoom[]>([]);
  const [lessons, setLessons] = useState<LessonSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const ctrl = new AbortController();
    Promise.all([listClasses(ctrl.signal), listLessons(ctrl.signal)])
      .then(([c, l]) => {
        setClasses(c);
        setLessons(l);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(errorText(e));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });
    return () => ctrl.abort();
  }, []);

  function dropClass(id: number) {
    setClasses((prev) => prev.filter((c) => c.id !== id));
  }

  function replaceClass(updated: ClassRoom) {
    setClasses((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
  }

  let body;
  if (loading) body = <p className="mt-8 font-bold text-muted">Loading classes…</p>;
  else if (error)
    body = (
      <p role="alert" className="mt-8 font-bold text-[#b42318]">
        {error}
      </p>
    );
  else if (classes.length === 0)
    body = (
      <p className="mt-8 rounded-xl border border-dashed border-line bg-white p-6 text-center text-sm text-muted">
        No classes yet. Create your first class above.
      </p>
    );
  else
    body = (
      <section aria-label="Classes" className="mt-8 grid gap-4">
        {classes.map((c) => (
          <ClassCard key={c.id} classRoom={c} lessons={lessons} onChange={replaceClass} onDeleted={dropClass} />
        ))}
      </section>
    );

  return (
    <div className="flex flex-col">
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">
        <p className="text-[11px] font-bold uppercase tracking-widest text-teal-brand">Teacher</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">My classes</h1>
        <p className="mt-1 text-sm text-muted">
          Create a class with a lesson, then give your signers its class code so they can join.
        </p>

        {!loading && !error && (
          <CreateClassForm lessons={lessons} onCreated={(c) => setClasses((prev) => [c, ...prev])} />
        )}
        {body}
      </main>
    </div>
  );
}

function CreateClassForm({
  lessons,
  onCreated,
}: {
  lessons: LessonSummary[];
  onCreated: (c: ClassRoom) => void;
}) {
  const [name, setName] = useState('');
  // '' = no lesson yet; otherwise a lesson id. Defaults to the first lesson (usually the FSL Alphabet).
  const [lessonId, setLessonId] = useState(() => (lessons[0] ? String(lessons[0].id) : ''));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) {
      setError('Enter a class name.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      onCreated(await createClass({ name: name.trim(), lesson_id: lessonId ? Number(lessonId) : null }));
      setName('');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="mt-6 rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <h2 className="text-base font-extrabold text-navy-900">Create a class</h2>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-bold text-navy-900">
          Class name
          <input
            className={INPUT}
            value={name}
            maxLength={100}
            placeholder="e.g. Section A"
            onChange={(e) => setName(e.target.value)}
            aria-invalid={error && !name.trim() ? true : undefined}
          />
        </label>
        <label className="text-sm font-bold text-navy-900">
          Lesson
          <select className={INPUT} value={lessonId} onChange={(e) => setLessonId(e.target.value)}>
            {lessons.map((l) => (
              <option key={l.id} value={l.id}>
                {l.title} ({plural(l.signs_total, 'sign')})
              </option>
            ))}
            <option value="">No lesson yet</option>
          </select>
        </label>
      </div>
      {error && (
        <p role="alert" className={ERROR}>
          {error}
        </p>
      )}
      <button type="submit" disabled={submitting} className={`${BTN} mt-4 bg-teal-brand text-white hover:brightness-95`}>
        {submitting ? 'Creating…' : '+ Create class'}
      </button>
    </form>
  );
}

function ClassCard({
  classRoom,
  lessons,
  onChange,
  onDeleted,
}: {
  classRoom: ClassRoom;
  lessons: LessonSummary[];
  onChange: (c: ClassRoom) => void;
  onDeleted: (id: number) => void;
}) {
  const [busyLesson, setBusyLesson] = useState<number | null>(null);
  const [error, setError] = useState('');
  // Lesson waiting for "Are you sure?" before it is removed from the class.
  const [confirmRemove, setConfirmRemove] = useState<LessonSummary | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const deployed = new Set(classRoom.lessons.map((l) => l.id));

  async function removeClass() {
    setConfirmDelete(false);
    setDeleting(true);
    setError('');
    try {
      await deleteClass(classRoom.id);
      onDeleted(classRoom.id);
    } catch (err) {
      setError(errorText(err));
      setDeleting(false);
    }
  }

  async function toggle(lesson: LessonSummary) {
    const removing = deployed.has(lesson.id);
    setConfirmRemove(null);
    setBusyLesson(lesson.id);
    setError('');
    try {
      const call = removing ? undeployLesson : deployLesson;
      onChange(await call(classRoom.id, lesson.id));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusyLesson(null);
    }
  }

  return (
    <article className="rounded-xl border border-line bg-white p-4 shadow-sm sm:p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-lg font-extrabold text-navy-900">{classRoom.name}</h2>
        <div className="flex items-center gap-3">
          <span className="text-xs font-bold text-muted">
            {plural(classRoom.members_total, 'signer')} · {plural(classRoom.lessons.length, 'package')} deployed
          </span>
          <button
            type="button"
            disabled={deleting || busyLesson !== null}
            onClick={() => setConfirmDelete(true)}
            aria-label={`Delete class ${classRoom.name}`}
            className={`${BTN} border border-[#f3c4bf] bg-white text-[#b42318] hover:bg-[#fef3f2]`}
          >
            {deleting ? 'Deleting…' : 'Delete class'}
          </button>
        </div>
      </div>
      <p className="mt-2 text-sm text-muted">
        Class code:{' '}
        <span className="rounded-md bg-navy-900 px-2 py-0.5 font-mono text-base font-bold tracking-[0.2em] text-white">
          {classRoom.join_code}
        </span>
        <CopyCodeButton code={classRoom.join_code} />
      </p>
      {classRoom.description && <p className="mt-1 text-sm text-muted">{classRoom.description}</p>}

      <h3 className="mt-4 text-[11px] font-bold uppercase tracking-widest text-muted">Lesson packages</h3>
      {lessons.length === 0 ? (
        <p className="mt-2 text-sm text-muted">
          No lessons exist yet. Seed them with <code>python -m scripts.seed_content</code> in <code>backend/</code>.
        </p>
      ) : (
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {lessons.map((lesson) => {
            const isDeployed = deployed.has(lesson.id);
            const busy = busyLesson === lesson.id;
            return (
              <li
                key={lesson.id}
                className={`flex items-center justify-between gap-3 rounded-lg border p-3 ${
                  isDeployed ? 'border-teal-brand/40 bg-teal-soft' : 'border-line'
                }`}
              >
                <div className="min-w-0">
                  <p className="truncate font-bold text-navy-900">{lesson.title}</p>
                  <p className="text-xs text-muted">
                    {plural(lesson.signs_total, 'sign')}
                    {isDeployed && ' · Deployed'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyLesson !== null}
                  onClick={() => (isDeployed ? setConfirmRemove(lesson) : toggle(lesson))}
                  aria-label={
                    isDeployed
                      ? `Remove ${lesson.title} from ${classRoom.name}`
                      : `Deploy ${lesson.title} to ${classRoom.name}`
                  }
                  className={`${BTN} shrink-0 ${
                    isDeployed
                      ? 'border border-line bg-white text-muted hover:text-navy-900'
                      : 'bg-navy-900 text-white hover:brightness-110'
                  }`}
                >
                  {busy ? (isDeployed ? 'Removing…' : 'Deploying…') : isDeployed ? 'Remove' : 'Deploy'}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {error && (
        <p role="alert" className={ERROR}>
          {error}
        </p>
      )}

      <ClassStudents classRoom={classRoom} />

      <ConfirmDialog
        open={confirmRemove !== null}
        title="Remove lesson?"
        message={
          confirmRemove && (
            <>
              Are you sure you want to remove <strong>{confirmRemove.title}</strong> from{' '}
              <strong>{classRoom.name}</strong>? Signers in this class will no longer see it. Their progress is kept,
              and you can deploy it again later.
            </>
          )
        }
        confirmLabel="Remove"
        onConfirm={() => confirmRemove && toggle(confirmRemove)}
        onCancel={() => setConfirmRemove(null)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Delete class?"
        message={
          <>
            Are you sure you want to delete <strong>{classRoom.name}</strong>?{' '}
            {classRoom.members_total > 0
              ? `Its ${plural(classRoom.members_total, 'signer')} will be removed from the class and lose access to its lessons. `
              : ''}
            Their saved progress is kept, but the class and its code can't be recovered.
          </>
        }
        confirmLabel="Delete class"
        onConfirm={removeClass}
        onCancel={() => setConfirmDelete(false)}
      />
    </article>
  );
}
