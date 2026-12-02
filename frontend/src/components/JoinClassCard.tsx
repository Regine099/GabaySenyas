// Signer: a placeholder card in the course grid. Clicking it opens a class-code form in the same card.
import { useState, type FormEvent } from 'react';
import { ApiError } from '../api/client';
import { joinClass } from '../api/classes';

// Same footprint as a course card, so it lines up in the grid (and keeps that size when it's alone).
const CARD = 'flex min-h-[18rem] flex-col rounded-2xl border-2 border-dashed p-5';

// onJoined is called after joining, so the page can reload the lessons the new class unlocked.
export default function JoinClassCard({ onJoined }: { onJoined: () => void }) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [joinedName, setJoinedName] = useState('');

  function close() {
    setOpen(false);
    setCode('');
    setError('');
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const trimmed = code.trim();
    if (!trimmed) {
      setError('Enter the class code from your teacher.');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const joined = await joinClass(trimmed);
      setJoinedName(joined.name);
      close();
      onJoined();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not join the class. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setJoinedName('');
          setOpen(true);
        }}
        className={`${CARD} items-center justify-center gap-3 border-[#b9d3d8] bg-white/60 text-center transition hover:border-teal-brand hover:bg-teal-soft/50`}
      >
        <span className="grid size-12 place-items-center rounded-full bg-teal-soft text-2xl font-bold text-teal-brand" aria-hidden>
          +
        </span>
        <span className="text-lg font-extrabold text-navy-900">Join class</span>
        <span className="max-w-[16rem] text-sm text-muted">
          {joinedName ? `You joined ${joinedName}. Join another with a class code.` : 'Enter a class code from your FSL Teacher.'}
        </span>
      </button>
    );
  }

  return (
    <form onSubmit={handleSubmit} noValidate className={`${CARD} border-teal-brand bg-white`}>
      <h3 className="text-lg font-extrabold text-navy-900">Join class</h3>
      <p className="mt-1 text-sm text-muted">Enter the code your FSL Teacher gave you.</p>

      <label className="mt-5 text-sm font-bold text-navy-900">
        Class code
        <input
          autoFocus
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === 'Escape' && close()}
          maxLength={20}
          autoComplete="off"
          placeholder="e.g. 7ZFB2K"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? 'join-class-error' : undefined}
          className="mt-1.5 block w-full rounded-lg border border-line bg-white px-3 py-2.5 font-mono font-bold tracking-[0.2em] text-navy-900 placeholder:font-sans placeholder:font-normal placeholder:tracking-normal placeholder:text-slate-400 focus:border-teal-brand focus:outline-none"
        />
      </label>
      {error && (
        <p id="join-class-error" role="alert" className="mt-2 text-sm font-semibold text-[#b42318]">
          {error}
        </p>
      )}

      <div className="mt-auto flex gap-2 pt-5">
        <button
          type="button"
          onClick={close}
          className="flex-1 rounded-lg border border-line px-4 py-2.5 text-sm font-bold text-muted hover:bg-surface hover:text-navy-900"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={submitting}
          className="flex-1 rounded-lg bg-teal-brand px-4 py-2.5 text-sm font-bold text-white transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? 'Joining…' : 'Join'}
        </button>
      </div>
    </form>
  );
}
