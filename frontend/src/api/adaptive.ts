// Adaptive learning: rule-based Leitner boxes. See backend/src/modules/adaptive.
import { apiGet, apiPost } from './client';
import type { AttemptStats } from '../components/PracticeView';

export type AttemptMode = 'learn' | 'quiz' | 'review';
export type AttemptOutcome = 'easy' | 'struggled' | 'failed';
export type Strength = 'weak' | 'learning' | 'mastered';

export type AdaptiveCard = { sign_id: number; gloss: string; box: number; strength: Strength };

/** Sections of about five letters, in course order. A section's quiz must be passed to unlock the next one. */
export type Section = { glosses: string[]; passed: boolean };
/** The section quiz that is due: each letter must be signed right `needed` more times (extras from earlier
 * sections need 1). */
export type Quiz = { section: number; signs: (AdaptiveCard & { needed: number })[] };

export type AdaptiveState = {
  /** Every completed letter with its box and strength. */
  letters: (AdaptiveCard & { confused_with: string | null })[];
  sections: Section[];
  /** The first section whose letters are all learned but whose quiz isn't passed yet, or null. */
  quiz: Quiz | null;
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
  sections: Section[];
  quiz: Quiz | null;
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
