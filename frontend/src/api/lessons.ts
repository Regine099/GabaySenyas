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

/** A lesson package: one lesson and all of its signs. */
export type LessonSummary = {
  id: number;
  title: string;
  description: string;
  difficulty_level: number;
  signs_total: number;
};

export function listLessons(signal?: AbortSignal) {
  return apiGet<LessonSummary[]>('/lessons', signal);
}