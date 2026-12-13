// Home card for spaced review: the letters the signer has the most trouble with and a link to the review in Learn.
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getAdaptiveState, type AdaptiveState } from '../api/adaptive';

export default function ReviewCard() {
  const [state, setState] = useState<AdaptiveState | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    // The card is extra: if it can't load, the rest of the home page still works, so just leave it out.
    getAdaptiveState(controller.signal).then(setState).catch(() => {});
    return () => controller.abort();
  }, []);

  if (!state || state.review.session === null) return null;
  const set = { ...state.review, trouble: state.trouble, completed: state.completed, mastered: state.mastered };

  return (
    <section aria-labelledby="review-title" className="mt-6 rounded-2xl border border-line bg-white p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 id="review-title" className="text-lg font-extrabold text-navy-900">
            Review
          </h2>
          <p className="mt-1 text-muted">
            {set.trouble.length > 0
              ? `Having trouble with ${set.trouble.join(', ')}. Today's review starts with these.`
              : `${set.signs.length} letters are due for review today.`}
          </p>
          <p className="mt-1 text-xs font-bold text-muted">
            {set.mastered} of {set.completed} letters mastered
          </p>
        </div>
        <Link
          to="/learn?review=1"
          className="inline-flex items-center justify-center whitespace-nowrap rounded-lg bg-teal-brand px-5 py-2.5 font-extrabold text-white hover:brightness-95"
        >
          Start review →
        </Link>
      </div>
    </section>
  );
}
