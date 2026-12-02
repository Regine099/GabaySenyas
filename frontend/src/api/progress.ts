// progress, recommendations.
import { apiGet, apiPost, apiPut } from './client';

export type SignProgress = {
  sign_id: number;
  gloss: string;
  status: string;
  completed_at: string | null;
};

export function getMyProgress(signal?: AbortSignal) {
  return apiGet<SignProgress[]>('/progress/me', signal);
}

export function completeSign(signId: number) {
  return apiPost<{ sign_id: number; status: string }>(`/progress/me/signs/${signId}/complete`, {});
}
export type ExamResult = 'passed' | 'skipped';

export type ExamProgress = {
  lesson_id: number;
  /** The attempt in progress (or the last one finished): one result per word done. */
  results: ExamResult[];
  total_words: number | null;
  attempts_count: number;
  best_passed: number | null;
  last_finished_at: string | null;
};

export function getExamProgress(lessonId: number, signal?: AbortSignal) {
  return apiGet<ExamProgress>(`/progress/me/exams/${lessonId}`, signal);
}

export function saveExamProgress(lessonId: number, totalWords: number, results: ExamResult[]) {
  return apiPut<ExamProgress>(`/progress/me/exams/${lessonId}`, { total_words: totalWords, results });
}
