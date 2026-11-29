// Signed-in user's name + Log out. Shows a Sign in link when nobody is signed in.
import { Link, useNavigate } from 'react-router-dom';
import { clearSession, getUser } from '../lib/session';

export default function UserMenu() {
  const navigate = useNavigate();
  const user = getUser();

  if (!user) {
    return (
      <Link
        to="/login"
        className="rounded-lg bg-teal-brand px-4 py-2 text-sm font-bold text-white hover:opacity-90"
      >
        Sign in
      </Link>
    );
  }

  function logOut() {
    // Tokens are stateless JWTs: dropping them from storage signs the user out of this browser.
    clearSession();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex items-center gap-3">
      <span
        aria-hidden
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal-soft text-sm font-extrabold text-teal-brand"
      >
        {user.name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="max-w-[10rem] truncate text-sm font-bold text-navy-900" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        onClick={logOut}
        className="rounded-lg border border-line px-3 py-2 text-sm font-bold text-muted hover:bg-surface hover:text-navy-900"
      >
        Log out
      </button>
    </div>
  );
}
