// Adaptive learning: rule-based Leitner boxes. See backend/src/modules/adaptive.
import { apiGet, apiPost } from './client';
import type { AttemptStats } from '../components/PracticeView';

export type AttemptMode = 'learn' | 'checkpoint' | 'review';
export type AttemptOutcome = 'easy' | 'struggled' | 'failed';
export type Strength = 'weak' | 'learning' | 'mastered';

export type AdaptiveCard = { sign_id: number; gloss: string; box: number; strength: Strength };

export type AdaptiveState = {
  /** Every completed letter with its box and strength. */
  letters: (AdaptiveCard & { confused_with: string | null })[];
  /** Letters learned since the last checkpoint. */
  new_since_checkpoint: number;
  /** A required checkpoint (letters not mastered yet), or null when none is due. */
  checkpoint: { signs: AdaptiveCard[] } | null;
  /** The next spaced-review session; session is null when nothing is completed or all are mastered. */
  review: { session: number | null; signs: AdaptiveCard[] };
  /** Signs in the learner's visible lessons. */
  total: number;
  /** Course progress by strength, 0-100: each learned letter counts box/3; 100 only when all are mastered. */
  progress: number;
  /** Up to three letters the signer has the most trouble with. */
  trouble: string[];
  completed: number;
  mastered: number;
};

/** What the system decided after one attempt. */
export type AttemptDecision = {
  sign_id: number;
  outcome: AttemptOutcome;
  /** True when this was the first Learn attempt, which placed the letter. */
  placed: boolean;
  box_before: number | null;
  box: number;
  strength_before: Strength | null;
  strength: Strength;
  confused_with: string | null;
  new_since_checkpoint: number;
  checkpoint_every: number;
  checkpoint: { signs: AdaptiveCard[] } | null;
};

export function getAdaptiveState(signal?: AbortSignal) {
  return apiGet<AdaptiveState>('/adaptive/state', signal);
}

export function recordAttempt(
  signId: number,
  mode: AttemptMode,
  accepted: boolean,
  stats: AttemptStats,
  reviewSession?: number,
) {
  return apiPost<AttemptDecision>('/adaptive/attempts', {
    sign_id: signId,
    mode,
    review_session: mode === 'review' ? reviewSession : null,
    accepted,
    time_ms: Math.min(Math.max(0, Math.round(stats.timeMs)), 600_000),
    resets: Math.min(stats.resets, 100),
    avg_confidence: stats.avgConfidence,
    confused_with: stats.confusedWith,
    hint_used: stats.hintUsed,
  });
}

export const STRENGTH_LABEL: Record<Strength, string> = {
  weak: 'Weak',
  learning: 'Learning',
  mastered: 'Mastered',
};

export const OUTCOME_LABEL: Record<AttemptOutcome, string> = {
  easy: 'Easy',
  struggled: 'Struggled',
  failed: 'Not yet',
};
