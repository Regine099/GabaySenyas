// A lesson's practical exam progress as a labelled bar: shown on the course card, inside the lesson and in My progress.
// The bar fills with the words done in the attempt in progress, or with the best score once an attempt is finished.
import type { ExamProgress } from '../api/progress';
import { EXAM_WORDS } from '../data/exam';

export function examStatus(exam: ExamProgress | null, unlocked: boolean) {
  const total = EXAM_WORDS.length;
  // Saved results for a different word list don't count toward the attempt in progress.
  const doing = exam && exam.total_words === total ? exam.results.length : 0;
  const inProgress = doing > 0 && doing < total;
  const best = exam?.best_passed ?? null;
  const bestTotal = exam?.total_words ?? total;

  if (!unlocked) return { text: 'Locked', pct: 0, inProgress: false, taken: false };
  if (inProgress) return { text: `${doing}/${total} words`, pct: Math.round((doing / total) * 100), inProgress, taken: false };
  if (best !== null) return { text: `Best ${best}/${bestTotal}`, pct: Math.round((best / bestTotal) * 100), inProgress, taken: true };
  return { text: 'Not taken', pct: 0, inProgress: false, taken: false };
}

export default function ExamProgressBar({
  exam,
  unlocked,
  className = '',
}: {
  exam: ExamProgress | null;
  unlocked: boolean;
  className?: string;
}) {
  const { text, pct, inProgress, taken } = examStatus(exam, unlocked);
  const label = inProgress || taken ? `${text} · ${pct}%` : text;
  return (
    <div className={className}>
      <div className="flex items-center justify-between text-xs font-bold text-muted">
        <span>Practical exam</span>
        <span>{label}</span>
      </div>
      <div
        className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-line"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-label={`Practical exam: ${label}`}
      >
        <div className="h-full rounded-full bg-[#f8b934]" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
