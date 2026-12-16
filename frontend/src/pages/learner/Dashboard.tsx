// Signer home after sign-in: welcome, "continue where you left off", and the fixed course list.
// Lessons unlock in order: each one opens once the previous lesson's practical exam is done.
import { Link } from 'react-router-dom';
import { useCourse } from '../../lib/useCourse';
import { ALPHABET_LESSON_ID } from '../../api/lessons';
import ExamProgressBar from '../../components/ExamProgressBar';
import ReviewCard from '../../components/ReviewCard';
import { getUser } from '../../lib/session';

type Course = {
  level: string;
  title: string;
  description: string;
  badge: string;
  lessons: number;
  done: number;
};

export default function Dashboard() {
  const { course, lessons: LESSONS, completed, exam, adaptive, loading, error } = useCourse();
  const user = getUser();
  const firstName = user?.name.trim().split(/\s+/)[0] || 'there';

  if (loading || error) {
    return (
      <div className="grid min-h-[60vh] place-items-center p-6 text-center font-bold text-muted">
        {error || 'Loading your courses…'}
      </div>
    );
  }

  if (LESSONS.length === 0) {
    return (
      <div className="flex flex-col">
        <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-10">
          <p className="text-sm font-extrabold uppercase tracking-[0.14em] text-teal-brand">My courses</p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-navy-900 sm:text-3xl">
            Welcome, {firstName}!
          </h1>
          <p className="mt-1 text-muted">The lessons aren't available yet. Please check back soon.</p>
        </main>
      </div>
    );
  }

  const total = LESSONS.length;
  const doneCount = LESSONS.filter((l) => completed.includes(l.letter)).length;
  // Progress counts strength, not just completion: 100% only when every letter is mastered.
  const pct = adaptive?.progress ?? 0;
  const mastered = adaptive?.mastered ?? 0;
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
    },
  ];

  return (
    <div className="flex flex-col">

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
                    aria-label="Beginner course mastery"
                  >
                    <div className="h-full rounded-full bg-[#f8b934]" style={{ width: `${pct}%` }} />
                  </div>
                  <span className="text-sm font-bold text-white/80">
                    {pct}% · {doneCount}/{total} learned · {mastered} mastered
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

        {/* review mode opens once the whole alphabet has been learned (the Learn pass places each letter in a box) */}
        {!next && <ReviewCard />}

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
              const allLearned = c.lessons > 0 && c.done === c.lessons;
              return (
                <article
                  key={c.level}
                  className="flex flex-col rounded-2xl border border-line bg-white p-5 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="grid size-12 place-items-center rounded-xl bg-teal-soft text-lg font-extrabold text-teal-brand">
                      {c.badge}
                    </span>
                    <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-bold text-amber-700">
                      {pct === 100 ? 'Mastered' : allLearned ? 'Learned' : started ? 'In progress' : 'Not started'}
                    </span>
                  </div>

                  <p className="mt-4 text-[11px] font-bold uppercase tracking-widest text-teal-brand">{c.level}</p>
                  <h3 className="mt-1 text-lg font-extrabold text-navy-900">{c.title}</h3>
                  <p className="mt-1 flex-1 text-sm leading-6 text-muted">{c.description}</p>

                  <div className="mt-5 border-t border-line pt-4">
                    <div className="flex items-center justify-between text-xs font-bold text-muted">
                      <span>{c.lessons} lessons</span>
                      <span>{pct}% mastered</span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line">
                      <div className="h-full rounded-full bg-teal-brand" style={{ width: `${pct}%` }} />
                    </div>
                    <ExamProgressBar exam={exam} unlocked={allLearned} className="mt-3" />
                    <Link
                      to={next ? `/learn?letter=${next.letter}` : '/learn'}
                      className="mt-4 inline-flex w-full items-center justify-center rounded-lg bg-navy-900 px-4 py-2.5 text-sm font-bold text-white hover:bg-navy-800"
                    >
                      {allLearned ? 'Review' : started ? 'Continue' : 'Start course'}
                    </Link>
                  </div>
                </article>
              );
            })}
            {course
              .filter((l) => l.id !== ALPHABET_LESSON_ID)
              .map((l, i, rest) => {
                const before = i === 0 ? 'the FSL Alphabet' : rest[i - 1].title;
                return (
                  <article
                    key={l.id}
                    aria-disabled
                    className="flex flex-col rounded-2xl border border-dashed border-line bg-white/60 p-5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <span className="grid size-12 place-items-center rounded-xl bg-surface text-lg text-muted" aria-hidden>
                        {l.locked ? '🔒' : '⏳'}
                      </span>
                      <span className="rounded-full bg-surface px-2.5 py-1 text-[11px] font-bold text-muted">
                        {l.locked ? 'Locked' : 'Coming soon'}
                      </span>
                    </div>
                    <p className="mt-4 text-[11px] font-bold uppercase tracking-widest text-muted">Beginner</p>
                    <h3 className="mt-1 text-lg font-extrabold text-navy-900">{l.title}</h3>
                    <p className="mt-1 flex-1 text-sm leading-6 text-muted">{l.description}</p>
                    <p className="mt-5 border-t border-line pt-4 text-xs font-bold text-muted">
                      {l.locked ? `Unlocks after you finish the ${before} exam.` : 'Lessons for this course are on the way.'}
                    </p>
                  </article>
                );
              })}
          </div>
        </section>

      </main>
    </div>
  );
}
