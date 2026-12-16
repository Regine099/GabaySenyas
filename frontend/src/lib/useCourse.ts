import { useCallback, useEffect, useState } from 'react';
import type { Lesson } from '../data/lessons';
import { ALPHABET_LESSON_ID, getLessonSigns, listLessons, type LessonSummary } from '../api/lessons';
import { completeSign, getExamProgress, getMyProgress, type ExamProgress } from '../api/progress';
import { getAdaptiveState, recordAttempt, type AdaptiveState, type AttemptDecision } from '../api/adaptive';
import type { AttemptStats } from '../components/PracticeView';

// Progress was saved in the browser before it moved to the database.
const OLD_KEY = 'gabaysenyas.completed';

function readOldProgress(): string[] {
  try {
    const raw = localStorage.getItem(OLD_KEY);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function clearOldProgress() {
  try {
    localStorage.removeItem(OLD_KEY);
  } catch {
    /* storage blocked: nothing to clear */
  }
}

/** The fixed course (every lesson, locked or not), the alphabet lesson's signs, the letters this user has completed
 * and their practical exam progress, from the backend. */
export function useCourse() {
  const [course, setCourse] = useState<LessonSummary[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [completed, setCompleted] = useState<string[]>([]);
  const [exam, setExam] = useState<ExamProgress | null>(null);
  // Letter strengths, sections, the quiz due and the review set. null if it couldn't load (Learn still works without it).
  const [adaptive, setAdaptive] = useState<AdaptiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [version, setVersion] = useState(0);
  const reload = useCallback(() => setVersion((v) => v + 1), []);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const available = await listLessons(controller.signal);
        const hasAlphabet = available.some((l) => l.id === ALPHABET_LESSON_ID);
        const [signs, examProgress] = hasAlphabet
          ? await Promise.all([
              getLessonSigns(ALPHABET_LESSON_ID, controller.signal),
              getExamProgress(ALPHABET_LESSON_ID, controller.signal),
            ])
          : [[], null];
        let progress = await getMyProgress(controller.signal);

        // One-time move of browser-saved progress into the database.
        const old = readOldProgress();
        const missing = signs.filter(
          (s) => old.includes(s.letter) && !progress.some((p) => p.sign_id === s.id),
        );
        if (missing.length > 0) {
          await Promise.all(missing.map((s) => completeSign(s.id)));
          progress = await getMyProgress(controller.signal);
        }
        clearOldProgress();

        setCourse(available);
        setLessons(signs);
        setExam(examProgress);
        setAdaptive(signs.length ? await getAdaptiveState(controller.signal).catch(() => null) : null);
        setCompleted(
          progress
            .filter((p) => p.status === 'mastered')
            .sort((a, b) => (a.completed_at ?? '').localeCompare(b.completed_at ?? ''))
            .map((p) => p.gloss),
        );
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
        setError(e instanceof Error ? e.message : 'Could not load the lessons.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    })();
    return () => controller.abort();
  }, [version]);

  const reloadAdaptive = useCallback(() => {
    getAdaptiveState().then(setAdaptive).catch(() => {});
  }, []);

  // Show the letter as done right away, then save it. If saving fails, undo it.
  // The attempt is recorded too and the system's decision is returned (the first Learn attempt places the letter,
  // later ones move it up or down). Rejects if the attempt couldn't be saved.
  const markCompleted = useCallback(
    async (letter: string, stats: AttemptStats): Promise<AttemptDecision> => {
      setCompleted((prev) => (prev.includes(letter) ? prev : [...prev, letter]));
      const sign = lessons.find((l) => l.letter === letter);
      if (!sign) throw new Error('Unknown letter.');
      try {
        await completeSign(sign.id);
      } catch (e) {
        setCompleted((prev) => prev.filter((l) => l !== letter));
        throw e;
      }
      const decision = await recordAttempt(sign.id, 'learn', true, stats);
      reloadAdaptive();
      return decision;
    },
    [lessons, reloadAdaptive],
  );

  return { course, lessons, completed, markCompleted, exam, setExam, adaptive, reloadAdaptive, loading, error, reload };
}