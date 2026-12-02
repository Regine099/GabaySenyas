// Signed-in user's name + Log out (with a confirmation dialog). Shows a Sign in link when nobody is signed in.
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearSession, getUser } from '../lib/session';
import ConfirmDialog from './ConfirmDialog';

export default function UserMenu() {
  const navigate = useNavigate();
  const user = getUser();
  const [confirming, setConfirming] = useState(false);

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
    setConfirming(false);
    clearSession();
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex items-center gap-2 sm:gap-3">
      <span
        aria-hidden
        title={user.name}
        className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-teal-soft text-sm font-extrabold text-teal-brand"
      >
        {user.name.trim().charAt(0).toUpperCase() || '?'}
      </span>
      <span className="hidden max-w-[10rem] truncate text-sm font-bold text-navy-900 md:inline" title={user.email}>
        {user.name}
      </span>
      <button
        type="button"
        onClick={() => setConfirming(true)}
        className="whitespace-nowrap rounded-lg border border-line px-2.5 py-2 text-sm font-bold text-muted hover:bg-surface hover:text-navy-900 sm:px-3"
      >
        Log out
      </button>

      <ConfirmDialog
        open={confirming}
        title="Log out?"
        message="Are you sure you want to log out? You'll need to sign in again to continue."
        confirmLabel="Log out"
        onConfirm={logOut}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
