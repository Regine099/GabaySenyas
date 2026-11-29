// Learner home after sign-in: welcome, "continue where you left off", and the course list.
import { Link } from 'react-router-dom';
import Header from '../../components/Header';
import { useCourse } from '../../lib/useCourse';
import { getUser } from '../../lib/session';

type Course = {
  level: string;
  title: string;
  description: string;
  badge: string;
  lessons: number;
  done: number;
  locked: boolean;
  lockedNote?: string;
};

function LockIcon({ className = 'size-4' }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 16 16" className={className} fill="currentColor">
      <path d="M8 1a3 3 0 0 0-3 3v2H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1V4a3 3 0 0 0-3-3Zm-1.5 5V4a1.5 1.5 0 1 1 3 0v2h-3Z" />
    </svg>
  );
}

export default function Dashboard() {
  const { lessons: LESSONS, completed, loading, error } = useCourse();
  const user = getUser();
  const firstName = user?.name.trim().split(/\s+/)[0] || 'there';

  if (loading || error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center font-bold text-muted">
        {error || 'Loading your courses…'}
      </div>
    );
  }

  const total = LESSONS.length;
  const doneCount = LESSONS.filter((l) => completed.includes(l.letter)).length;
  const pct = total ? Math.round((doneCount / total) * 100) : 0;
  // Next letter = first one not yet completed (lessons unlock in order).
  const next = LESSONS.find((l) => !completed.includes(l.letter));
  const started = doneCount > 0;

  const courses: Course[] = [
    {
      level: 'Beginner',
      title: 'The FSL Alphabet',
      description: 'Learn each handshape from A to Z, then practice it with your camera.',
      badge: 'A–Z',
      lessons: total,
      done: doneCount,
      locked: false,
    },
    {
      level: 'Intermediate',
      title: 'Everyday Words',
      description: 'Common words and greetings used in daily conversation.',
      badge: 'Aa',
      lessons: 0,
      done: 0,
      locked: true,
      lockedNote: 'Unlocks after Beginner',
    },
    {
      level: 'Advanced',
      title: 'Phrases and Sentences',
      description: 'Put signs together into short phrases and sentences.',
      badge: '¶',
      lessons: 0,
      done: 0,
      locked: true,
      lockedNote: 'Unlocks after Intermediate',
    },
  ];

  return (
    <div className="flex min-h-screen flex-col bg-surface">
      <Header completed={doneCount} total={total} />

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
        {/* welcome */}
        <p className="text-sm font-extrabold uppercase tracking-[0.14em] text-teal-brand">My courses</p>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
          {started ? `Welcome back, ${firstName}!` : `Welcome, ${firstName}!`}
        </h1>
        <p className="mt-1 text-muted">
          {next ? 'Pick up where you left off, or choose a course below.' : 'You finished the alphabet. Great work!'}
        </p>

        {/* continue card */}
        <section
          aria-label="Continue learning"
          className="relative mt-6 overflow-hidden rounded-2xl bg-gradient-to-br from-[#082d5b] via-[#0a3d6e] to-[#07858a] p-5 text-white shadow-sm sm:p-7"
        >
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.14)_1px,transparent_1px)] [background-size:22px_22px] [mask-image:linear-gradient(to_bottom_left,black,transparent_70%)]"
          />
          <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <span className="grid size-16 shrink-0 place-items-center rounded-2xl bg-white text-3xl font-extrabold text-navy-900 sm:size-20 sm:text-4xl">
                {next?.letter ?? '✓'}
              </span>
              <div className="min-w-0">
                <p className="text-xs font-extrabold uppercase tracking-[0.14em] text-[#5dd9d3]">
                  {started ? 'Continue learning' : 'Start here'}
                </p>
                <h2 className="mt-1 text-xl font-extrabold sm:text-2xl">
                  {next ? `The FSL Alphabet · Letter “${next.letter}”` : 'The FSL Alphabet · Complete'}
                </h2>
                <div className="mt-3 flex items-center gap-3">
                  <div
                    className="h-1.5 w-40 overflow-hidden rounded-full bg-white/20 sm:w-56"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={pct}
                    aria-label="Beginner course progress"
                  >
                    <div className="h-full rounded-full bg-[#f8b934]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-sm font-bold text-white/80">
                    {doneCount}/{total} letters
                  </span>
                </div>
              </div>
            </div>
            <Link
              to={next ? `/learn?letter=${next.letter}` : '/learn'}
              className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg bg-[#f8b934] px-6 py-3 font-extrabold text-navy-900 hover:bg-[#ffc84f]"
            >
              {next ? (started ? 'Continue' : 'Start lesson') : 'Review lessons'} →
            </Link>
          </div>
        </section>

        {/* course list */}
        <section aria-labelledby="courses-title" className="mt-10">
          <div className="flex items-end justify-between gap-3">
            <h2 id="courses-title" className="text-lg font-extrabold text-navy-900 sm:text-xl">
              All courses
            </h2>
            <Link to="/progress" className="rounded text-sm font-bold text-teal-brand hover:brightness-90">
              View my progress →
            </Link>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => {
              const coursePct = c.lessons ? Math.round((c.done / c.lessons) * 100) : 0;
              return (
                <article
                  key={c.level}
                  className={`flex flex-col rounded-2xl border border-line bg-white p-5 shadow-sm ${c.locked ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span
                      className={`grid size-12 place-items-center rounded-xl text-lg font-extrabold ${
                        c.locked ? 'bg-slate-100 text-slate-400' : 'bg-teal-soft text-teal-brand'
                      }`}
                    >
                      {c.badge}
                    </span>
                    {c.locked ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-bold text-slate-500">
                        <LockIcon className="size-3" /> Locked
                      </span>
                    ) : (
                      <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-700">
                        {coursePct === 100 ? 'Completed' : started ? 'In progress' : 'Not started'}
                      </span>
                    )}
                  </div>

                  <p className="mt-4 text-[11px] font-bold uppercase tracking-widest text-teal-brand">{c.level}</p>
                  <h3 className="mt-1 text-lg font-extrabold text-navy-900">{c.title}</h3>
                  <p className="mt-1 flex-1 text-sm leading-6 text-muted">{c.description}</p>

                  {c.locked ? (
                    <p className="mt-5 flex items-center gap-1.5 border-t border-line pt-4 text-sm font-bold text-slate-400">
                      <LockIcon className="size-3.5" /> {c.lockedNote}
                    </p>
                  ) : (
                    <div className="mt-5 border-t border-line pt-4">
                      <div className="flex items-center justify-between text-xs font-bold text-muted">
                        <span>{c.lessons} lessons</span>
                        <span>{coursePct}%</span>
                      </div>
                      <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                        <div className="h-full rounded-full bg-teal-brand" style={{ width: `${coursePct}%` }} />
                      </div>
                      <Link
                        to={next ? `/learn?letter=${next.letter}` : '/learn'}
                        className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-800"
                      >
                        {coursePct === 100 ? 'Review' : started ? 'Continue' : 'Start course'}
                      </Link>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      </main>
    </div>
  );
}
