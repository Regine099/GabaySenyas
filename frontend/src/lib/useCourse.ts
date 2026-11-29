import { useCallback, useEffect, useState } from 'react';
import type { Lesson } from '../data/lessons';
import { ALPHABET_LESSON_ID, getLessonSigns } from '../api/lessons';
import { completeSign, getMyProgress } from '../api/progress';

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

/** The alphabet lesson's signs and the letters this user has completed, from the backend. */
export function useCourse() {
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [completed, setCompleted] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const signs = await getLessonSigns(ALPHABET_LESSON_ID, controller.signal);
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

        setLessons(signs);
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
  }, []);

  // Show the letter as done right away, then save it. If saving fails, undo it.
  const markCompleted = useCallback(
    (letter: string) => {
      setCompleted((prev) => (prev.includes(letter) ? prev : [...prev, letter]));
      const sign = lessons.find((l) => l.letter === letter);
      if (!sign) return;
      completeSign(sign.id).catch(() => setCompleted((prev) => prev.filter((l) => l !== letter)));
    },
    [lessons],
  );

  return { lessons, completed, markCompleted, loading, error };
}