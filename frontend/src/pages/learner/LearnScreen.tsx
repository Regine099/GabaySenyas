import Header from '../../components/Header';
import Sidebar from '../../components/Sidebar';
import LessonView from '../../components/LessonView';
import PracticeView from '../../components/PracticeView';
import ExamProgressBar from '../../components/ExamProgressBar';
import type { ExamProgress } from '../../api/progress';
import type { Lesson } from '../../data/lessons';
import { useCourse } from '../../lib/useCourse';
import { useState } from 'react';
import { Link, Navigate } from 'react-router-dom';

type Tab = 'lesson' | 'practice';

export default function App() {
  const { lessons, completed, markCompleted, exam, loading, error } = useCourse();
  if (loading || error) {
    return (
      <div className="grid min-h-screen place-items-center p-6 text-center font-bold text-muted">
        {error || 'Loading lessons…'}
      </div>
    );
  }
  if (lessons.length === 0) return <Navigate to="/home" replace />; // no class joined yet
  return <LearnContent lessons={lessons} completed={completed} markCompleted={markCompleted} exam={exam} />;
}

interface ContentProps {
  lessons: Lesson[];
  completed: string[];
  markCompleted: (letter: string) => void;
  exam: ExamProgress | null;
}

function LearnContent({ lessons: LESSONS, completed, markCompleted, exam }: ContentProps) {
  // ?letter=G (from "Continue" on My courses) opens that letter, if it's unlocked.
  const [index, setIndex] = useState(() => {
    const wanted = new URLSearchParams(window.location.search).get('letter')?.toUpperCase();
    const i = LESSONS.findIndex((l) => l.letter === wanted);
    return i > 0 && completed.includes(LESSONS[i - 1].letter) ? i : 0;
  });
  const [tab, setTab] = useState<Tab>(new URLSearchParams(window.location.search).has('mock') ? 'practice' : 'lesson');

  const lesson = LESSONS[index];

  // A letter unlocks only after the previous letter is completed (A is always open).
  const isUnlocked = (i: number) => i === 0 || completed.includes(LESSONS[i - 1].letter);
  const nextLocked = index < LESSONS.length - 1 && !isUnlocked(index + 1);
  const allDone = LESSONS.every((l) => completed.includes(l.letter));

  const go = (i: number) => {
    if (!isUnlocked(i)) return;
    setIndex(i);
    setTab('lesson');
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header backTo="/home" completed={completed.length} total={LESSONS.length} />
      <div className="flex flex-1 flex-col lg:flex-row">
        <Sidebar
          letters={LESSONS.map((l) => l.letter)}
          activeIndex={index}
          completed={completed}
          isUnlocked={isUnlocked}
          onSelect={go}
        />

        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <div className="mx-auto max-w-5xl">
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
              <PracticeView lesson={lesson} onCompleted={markCompleted} />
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
                      Complete “{lesson.letter}” to unlock the next letter
                    </span>
                  )}
                  {index < LESSONS.length - 1 ? (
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
                  Complete “{lesson.letter}” to unlock the next letter
                </p>
              )}
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}