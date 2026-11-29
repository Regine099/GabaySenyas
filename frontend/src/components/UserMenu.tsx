// Signed-in user's name + Log out (with a confirmation dialog). Shows a Sign in link when nobody is signed in.
import { useRef } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { clearSession, getUser } from '../lib/session';

export default function UserMenu() {
  const navigate = useNavigate();
  const user = getUser();
  // Native <dialog>: showModal() gives the backdrop, focus trapping, and Esc-to-cancel for free.
  const confirmRef = useRef<HTMLDialogElement>(null);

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
    confirmRef.current?.close();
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
        onClick={() => confirmRef.current?.showModal()}
        className="whitespace-nowrap rounded-lg border border-line px-2.5 py-2 text-sm font-bold text-muted hover:bg-surface hover:text-navy-900 sm:px-3"
      >
        Log out
      </button>

      <dialog
        ref={confirmRef}
        aria-labelledby="logout-title"
        aria-describedby="logout-desc"
        // Clicking the dark backdrop (the dialog element itself, outside the panel) cancels.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-0 shadow-xl backdrop:bg-navy-950/50"
      >
        <div className="p-6">
          <h2 id="logout-title" className="text-lg font-extrabold text-navy-900">
            Log out?
          </h2>
          <p id="logout-desc" className="mt-2 text-sm text-muted">
            Are you sure you want to log out? You'll need to sign in again to continue your lessons.
          </p>
          <div className="mt-6 flex justify-end gap-3">
            <button
              type="button"
              autoFocus
              onClick={() => confirmRef.current?.close()}
              className="rounded-lg border border-line px-4 py-2 text-sm font-bold text-navy-900 hover:bg-surface"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={logOut}
              className="rounded-lg bg-[#d92d20] px-4 py-2 text-sm font-bold text-white hover:bg-[#b42318]"
            >
              Log out
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
