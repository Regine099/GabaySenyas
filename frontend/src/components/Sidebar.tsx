import { useEffect, useRef } from 'react';
import { STRENGTH_LABEL, type Strength } from '../api/adaptive';

// Finished-letter tiles are colored by the strength the adaptive system gives them.
const STRENGTH_TILE: Record<Strength, string> = {
  weak: 'border-red-300 bg-red-50 text-red-700',
  learning: 'border-amber-300 bg-amber-50 text-amber-800',
  mastered: 'border-navy-900/40 bg-navy-900/10 text-navy-900',
};
const STRENGTH_DOT: Record<Strength, string> = {
  weak: 'bg-red-500',
  learning: 'bg-amber-500',
  mastered: 'bg-navy-900',
};

interface Props {
  letters: string[];
  // -1 when the extra step (a section quiz or review) is open.
  activeIndex: number;
  completed: string[];
  strengths: Record<string, Strength>;
  isUnlocked: (index: number) => boolean;
  // Why a locked letter is locked (its tooltip).
  lockReason: (index: number) => string;
  onSelect: (index: number) => void;
  // A section quiz or review step the system added to the path.
  extraStep?: { label: string; active: boolean; onSelect: () => void } | null;
}

export default function Sidebar({ letters, activeIndex, completed, strengths, isUnlocked, lockReason, onSelect, extraStep }: Props) {
  const stripRef = useRef<HTMLDivElement>(null);

  // On phones the letters are a horizontal strip: keep the active letter centered in view.
  // Scrolls only the strip (not the page), and does nothing on desktop where the grid doesn't scroll.
  useEffect(() => {
    const strip = stripRef.current;
    const btn = strip?.children[activeIndex] as HTMLElement | undefined;
    if (!strip || !btn || strip.scrollWidth <= strip.clientWidth) return;
    strip.scrollTo({ left: btn.offsetLeft - strip.clientWidth / 2 + btn.offsetWidth / 2, behavior: 'smooth' });
  }, [activeIndex]);

  return (
    <aside className="w-full shrink-0 border-b border-line bg-white px-4 py-3 lg:w-[230px] lg:border-b-0 lg:border-r lg:p-5">
      <p className="text-[11px] font-bold uppercase tracking-widest text-teal-brand">Beginner course</p>
      <h2 className="mt-1 text-lg font-extrabold text-navy-900 lg:text-xl">The FSL Alphabet</h2>
      <p className="mt-1 hidden text-sm leading-snug text-muted lg:block">
        Learn each handshape, then practice it with your camera.
      </p>

      <div className="mt-3 hidden items-center justify-between text-sm font-bold lg:mt-6 lg:flex">
        <span>{letters.length} letter lessons</span>
        <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-700">Basics</span>
      </div>

      <div
        ref={stripRef}
        className="relative -mx-4 mt-2 flex gap-2 overflow-x-auto px-4 py-1.5 [scrollbar-width:none] lg:mx-0 lg:mt-3 lg:grid lg:grid-cols-5 lg:overflow-visible lg:p-0 [&::-webkit-scrollbar]:hidden"
      >
        {letters.map((letter, i) => {
          const active = i === activeIndex;
          const done = completed.includes(letter);
          const strength = done ? strengths[letter] : undefined;
          const locked = !isUnlocked(i);
          return (
            <button
              key={letter}
              type="button"
              onClick={() => onSelect(i)}
              disabled={locked}
              title={locked ? lockReason(i) : strength ? STRENGTH_LABEL[strength] : undefined}
              aria-label={`Letter ${letter}${strength ? `, ${STRENGTH_LABEL[strength]}` : done ? ', completed' : locked ? ', locked' : ''}`}
              aria-current={active ? 'true' : undefined}
              className={[
                'relative grid h-10 w-10 shrink-0 place-items-center rounded-lg border text-sm font-bold transition lg:h-9 lg:w-9',
                active
                  ? 'border-navy-900 bg-navy-900 text-white'
                  : done
                    ? STRENGTH_TILE[strength ?? 'weak']
                    : locked
                      ? 'cursor-not-allowed border-line bg-slate-50 text-slate-300'
                      : 'border-line bg-white text-navy-900 hover:border-navy-800',
              ].join(' ')}
            >
              {letter}
              {locked && (
                <svg
                  aria-hidden
                  viewBox="0 0 16 16"
                  className="absolute -right-1 -top-1 h-3.5 w-3.5 rounded-full bg-white p-0.5 text-slate-400"
                  fill="currentColor"
                >
                  <path d="M8 1a3 3 0 0 0-3 3v2H4a1 1 0 0 0-1 1v7a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V7a1 1 0 0 0-1-1h-1V4a3 3 0 0 0-3-3Zm-1.5 5V4a1.5 1.5 0 1 1 3 0v2h-3Z" />
                </svg>
              )}
              {done && !active && (
                <span className={`absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full ${STRENGTH_DOT[strength ?? 'weak']}`} />
              )}
            </button>
          );
        })}
      </div>

      {extraStep && (
        <button
          type="button"
          onClick={extraStep.onSelect}
          aria-current={extraStep.active ? 'true' : undefined}
          className={`mt-3 w-full rounded-lg border px-3 py-2 text-left text-sm font-extrabold ${
            extraStep.active ? 'border-navy-900 bg-navy-900 text-white' : 'border-amber-300 bg-amber-50 text-amber-800 hover:border-amber-500'
          }`}
        >
          ✦ {extraStep.label}
        </button>
      )}

      {/* Strength legend: what the tile colors mean. */}
      <ul className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-bold text-muted">
        {(Object.keys(STRENGTH_LABEL) as Strength[]).map((s) => (
          <li key={s} className="flex items-center gap-1">
            <span className={`h-2 w-2 rounded-full ${STRENGTH_DOT[s]}`} aria-hidden />
            {STRENGTH_LABEL[s]}
          </li>
        ))}
      </ul>

      <div className="mt-6 hidden gap-2 rounded-xl bg-teal-soft p-3 text-xs leading-snug text-muted lg:flex">
        <span aria-hidden className="font-bold text-teal-brand">ⓘ</span>
        <span>Letter samples come from the collected FSL alphabet dataset and may vary in lighting and skin tone.</span>
      </div>
    </aside>
  );
}
