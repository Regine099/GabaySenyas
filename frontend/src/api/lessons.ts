// lessons, signs.
import { apiGet } from './client';
import type { Lesson } from '../data/lessons';

type ApiSign = {
  id: number;
  gloss: string;
  meaning_en: string;
  motion_type: 'static' | 'dynamic';
  demo_media_url: string | null;
  tip: string | null;
  order_index: number;
  steps: string[];
};

type ApiLessonDetail = { id: number; title: string; signs: ApiSign[] };

export const ALPHABET_LESSON_ID = 1;

/** Signs of one lesson, in the same shape the lesson/practice components already use. */
export async function getLessonSigns(lessonId: number, signal?: AbortSignal): Promise<Lesson[]> {
  const data = await apiGet<ApiLessonDetail>(`/lessons/${lessonId}`, signal);
  return data.signs.map((s) => ({
    id: s.id,
    letter: s.gloss,
    type: s.motion_type,
    steps: s.steps,
    tip: s.tip ?? undefined,
    image: s.demo_media_url ?? '',
  }));
}

/** One lesson of the fixed course with this signer's progress. A lesson unlocks once the previous one's exam is done. */
export type LessonSummary = {
  id: number;
  title: string;
  description: string;
  difficulty_level: number;
  signs_total: number;
  locked: boolean;
  signs_completed: number;
  signs_mastered: number;
  mastery: number; // 0-100 by strength; 100 only when every sign is mastered
};

export function listLessons(signal?: AbortSignal) {
  return apiGet<LessonSummary[]>('/lessons', signal);
}