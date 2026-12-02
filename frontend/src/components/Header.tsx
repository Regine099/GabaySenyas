import { useState } from 'react';
import { Link } from 'react-router-dom';
import UserMenu from './UserMenu';
import { getUser, homePathFor } from '../lib/session';

interface Props {
  completed: number;
  total: number;
}

// backTo: shows a back arrow linking there (omitted on the My courses page itself).
// Course progress is shown only when completed/total are given (learner pages, not admin pages).
export default function Header({ completed, total, backTo }: Partial<Props> & { backTo?: string }) {
  const progress = completed !== undefined && total !== undefined ? { completed, total } : null;
  const [logoOk, setLogoOk] = useState(true);
  const user = getUser();
  const homePath = user ? homePathFor(user) : '/';
  return (
    <header className="border-b border-line bg-white">
      <div className="flex items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2 sm:gap-3">
          {backTo && (
            <Link
              to={backTo}
              aria-label="Back to my courses"
              className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line text-muted hover:bg-surface"
            >
              ←
            </Link>
          )}
          <Link to={homePath} aria-label="Home" className="min-w-0 rounded-lg">
            {logoOk ? (
              <img src="/logo.png" alt="GabaySenyas" className="h-8 sm:h-9" onError={() => setLogoOk(false)} />
            ) : (
              <span className="truncate text-lg font-extrabold text-navy-800">
                Gabay<span className="text-teal-brand">Senyas</span>
              </span>
            )}
          </Link>
        </div>
        <div className="flex shrink-0 items-center gap-3 sm:gap-6">
          {progress && <CourseProgress {...progress} className="hidden w-44 sm:block md:w-56" />}
          <div className={progress ? 'sm:border-l sm:border-line sm:pl-6' : undefined}>
            <UserMenu />
          </div>
        </div>
      </div>
      {/* Phones: progress gets its own row so the top bar doesn't overflow. */}
      {progress && <CourseProgress {...progress} className="px-4 pb-3 sm:hidden" />}
    </header>
  );
}

function CourseProgress({ completed, total, className }: Props & { className: string }) {
  return (
    <div className={className}>
      <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-widest text-muted">
        <span>Course progress</span>
        <span className="text-sm normal-case tracking-normal text-navy-900">
          {completed}/{total}
        </span>
      </div>
      <div className="h-1.5 rounded-full bg-line" role="progressbar" aria-valuenow={completed} aria-valuemax={total}>
        <div className="h-full rounded-full bg-teal-brand transition-all" style={{ width: `${(completed / total) * 100}%` }} />
      </div>
    </div>
  );
}
