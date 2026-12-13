import Header from '../../components/Header';
import Sidebar from '../../components/Sidebar';
import LessonView from '../../components/LessonView';
import PracticeView from '../../components/PracticeView';
import ExamProgressBar from '../../components/ExamProgressBar';
import AdaptiveResultPanel from '../../components/AdaptiveResultPanel';
import AdaptiveSession from '../../components/AdaptiveSession';
import type { ExamProgress } from '../../api/progress';
import type { AdaptiveState, AttemptDecision, Strength } from '../../api/adaptive';
import type { Lesson } from '../../data/lessons';
import type { AttemptStats } from '../../components/PracticeView';
import { useCourse } from '../../lib/useCourse';
import { useCallback, useMemo, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';

type Tab = 'lesson' | 'practice';
// The last accepted attempt in Learn, for the result panel (keyed by lesson id so it clears on a new letter).
type LastAttempt = { lessonId: number; stats: AttemptStats; decision: AttemptDecision | null; error: string };

export default function App() {
  const { lessons, completed, markCompleted, exam, adaptive, reloadAdaptive, loading, error } = useCourse();
  if (loading || error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center font-bold text-muted">
        {error || 'Loading lessons…'}
      </div>
    );
  }
  if (lessons.length === 0) return <Navigate to="/home" replace />; // no class joined yet
  return (
    <LearnContent
      lessons={lessons}
      completed={completed}
      markCompleted={markCompleted}
      exam={exam}
      adaptive={adaptive}
      reloadAdaptive={reloadAdaptive}
    />
  );
}

interface ContentProps {
  lessons: Lesson[];
  completed: string[];
  markCompleted: (letter: string, stats: AttemptStats) => Promise<AttemptDecision>;
  exam: ExamProgress | null;
  adaptive: AdaptiveState | null;
  reloadAdaptive: () => void;
}

function LearnContent({ lessons: LESSONS, completed, markCompleted, exam, adaptive, reloadAdaptive }: ContentProps) {
  // ?letter=G (from "Continue" on My courses) opens that letter, if it's unlocked.
  const [index, setIndex] = useState(() => {
    const wanted = new URLSearchParams(window.location.search).get('letter')?.toUpperCase();
    const i = LESSONS.findIndex((l) => l.letter === wanted);
    return i > 0 && completed.includes(LESSONS[i - 1].letter) ? i : 0;
  });
  const [tab, setTab] = useState<Tab>(new URLSearchParams(window.location.search).has('mock') ? 'practice' : 'lesson');
  // ?review=1 (from the home page's Review card) opens the spaced review.
  const [session, setSession] = useState<'checkpoint' | 'review' | null>(() =>
    new URLSearchParams(window.location.search).has('review') ? 'review' : null,
  );
  const [last, setLast] = useState<LastAttempt | null>(null);

  const lesson = LESSONS[index];
  const strengths = useMemo(
    () => Object.fromEntries((adaptive?.letters ?? []).map((l) => [l.gloss, l.strength])) as Record<string, Strength>,
    [adaptive],
  );
  const checkpoint = adaptive?.checkpoint ?? null;
  const review = adaptive?.review.session && adaptive.review.signs.length ? adaptive.review : null;

  // A letter unlocks after the previous one is completed (A is always open). While the system has a checkpoint
  // pending, new letters stay locked until it's done; letters already learned stay open.
  const isUnlocked = (i: number) =>
    i === 0 ||
    (completed.includes(LESSONS[i - 1].letter) && (completed.includes(LESSONS[i].letter) || !checkpoint));
  const nextLocked = index < LESSONS.length - 1 && !isUnlocked(index + 1);
  const checkpointBlocks = nextLocked && completed.includes(lesson.letter) && !!checkpoint;
  const allDone = LESSONS.every((l) => completed.includes(l.letter));

  const go = (i: number) => {
    if (!isUnlocked(i)) return;
    setSession(null);
    setIndex(i);
    setTab('lesson');
  };

  const onCompleted = useCallback(
    (letter: string, stats: AttemptStats) => {
      const lessonId = LESSONS.find((l) => l.letter === letter)?.id ?? -1;
      setLast({ lessonId, stats, decision: null, error: '' });
      markCompleted(letter, stats)
        .then((decision) => setLast((p) => (p?.lessonId === lessonId ? { ...p, decision } : p)))
        .catch(() =>
          setLast((p) => (p?.lessonId === lessonId ? { ...p, error: "Couldn't save this result. Check your connection." } : p)),
        );
    },
    [LESSONS, markCompleted],
  );


  const sessionSigns = session === 'checkpoint' ? checkpoint?.signs : session === 'review' ? review?.signs : undefined;
  const extraStep = checkpoint
    ? { label: `Checkpoint · ${checkpoint.signs.length} letters`, active: session === 'checkpoint', onSelect: () => setSession('checkpoint') }
    : allDone && review
      ? { label: `Review · ${review.signs.length} due`, active: session === 'review', onSelect: () => setSession('review') }
      : null;

  return (
    <div className="flex min-h-screen flex-col">
      <Header
        backTo="/home"
        progress={adaptive && { mastery: adaptive.progress, mastered: adaptive.mastered, total: adaptive.total }}
      />
      <div className="flex flex-1 flex-col lg:flex-row">
        <Sidebar
          letters={LESSONS.map((l) => l.letter)}
          activeIndex={session ? -1 : index}
          completed={completed}
          strengths={strengths}
          isUnlocked={isUnlocked}
          onSelect={go}
          extraStep={extraStep}
        />

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-5xl">
            {session && sessionSigns?.length ? (
              <AdaptiveSession
                key={session}
                mode={session}
                signs={sessionSigns}
                session={session === 'review' ? review?.session ?? undefined : undefined}
                lessons={LESSONS}
                onDone={() => {
                  setSession(null);
                  reloadAdaptive();
                }}
              />
            ) : (
            <>
            <div className="mb-5 flex flex-col gap-3 sm:mb-6 sm:flex-row sm:items-end sm:justify-between">
              <div>
                <p className="text-sm font-bold text-teal-brand">
                  Lesson {index + 1} of {LESSONS.length}
                </p>
                <h1 className="text-2xl font-extrabold sm:text-3xl">Signing the letter “{lesson.letter}”</h1>
              </div>
              <div role="tablist" className="flex w-full rounded-xl border border-line bg-white p-1 text-sm font-bold sm:w-auto">
                {(['lesson', 'practice'] as Tab[]).map((t) => (
                  <button
                    key={t}
                    role="tab"
                    aria-selected={tab === t}
                    onClick={() => setTab(t)}
                    className={`flex-1 rounded-lg px-4 py-2 capitalize sm:flex-none sm:py-1.5 ${tab === t ? 'bg-navy-900 text-white' : 'text-muted'}`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {tab === 'lesson' ? (
              <LessonView lesson={lesson} onContinue={() => setTab('practice')} />
            ) : (
              <PracticeView
                lesson={lesson}
                onCompleted={onCompleted}
                result={
                  last?.lessonId === lesson.id ? (
                    <AdaptiveResultPanel
                      letter={lesson.letter}
                      stats={last.stats}
                      decision={last.decision}
                      error={last.error}
                      lessons={LESSONS}
                      showCheckpointNote
                    />
                  ) : undefined
                }
              />
            )}

            <div className="mt-6 border-t border-line pt-5 sm:mt-8">
              <ExamProgressBar exam={exam} unlocked={allDone} className="mb-4" />
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  disabled={index === 0}
                  onClick={() => go(index - 1)}
                  className="whitespace-nowrap rounded-lg px-3 py-2.5 text-sm font-bold text-muted disabled:opacity-40"
                >
                  ‹ Previous
                </button>
                <div className="flex items-center gap-3">
                  {nextLocked && (
                    <span className="hidden text-xs font-bold text-muted sm:inline">
                      {checkpointBlocks
                        ? 'Finish the checkpoint to unlock the next letter'
                        : `Complete “${lesson.letter}” to unlock the next letter`}
                    </span>
                  )}
                  {checkpointBlocks ? (
                    <button
                      type="button"
                      onClick={() => setSession('checkpoint')}
                      className="whitespace-nowrap rounded-lg bg-amber-brand px-5 py-2.5 text-sm font-extrabold text-navy-900 hover:brightness-95"
                    >
                      Start checkpoint ›
                    </button>
                  ) : index < LESSONS.length - 1 ? (
                    <button
                      type="button"
                      disabled={nextLocked}
                      onClick={() => go(index + 1)}
                      className="whitespace-nowrap rounded-lg bg-teal-brand px-5 py-2.5 text-sm font-extrabold text-white hover:brightness-95 disabled:opacity-40"
                    >
                      Next letter ›
                    </button>
                  ) : allDone ? (
                    // The practical exam lives at the end of the lessons, unlocked once every letter is complete.
                    <Link
                      to="/exam"
                      className="whitespace-nowrap rounded-lg bg-teal-brand px-5 py-2.5 text-sm font-extrabold text-white hover:brightness-95"
                    >
                      Practical exam ›
                    </Link>
                  ) : (
                    <span className="whitespace-nowrap rounded-lg bg-teal-brand px-5 py-2.5 text-sm font-extrabold text-white opacity-40">
                      Practical exam ›
                    </span>
                  )}
                </div>
              </div>
              {nextLocked && (
                <p className="mt-2 text-right text-xs font-bold text-muted sm:hidden">
                  {checkpointBlocks
                    ? 'Finish the checkpoint to unlock the next letter'
                    : `Complete “${lesson.letter}” to unlock the next letter`}
                </p>
              )}
            </div>
            </>
            )}
          </div>
        </main>
      </div>
    </div>
  );
}