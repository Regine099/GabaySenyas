// progress, recommendations.
import { apiGet, apiPost } from './client';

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