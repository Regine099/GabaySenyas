// "Are you sure?" dialog for removing, deleting or logging out. Use it before every destructive action.
// Native <dialog>: showModal() gives the backdrop, focus trapping, and Esc-to-cancel for free.
import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
};

export default function ConfirmDialog({ open, title, message, confirmLabel, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-desc`}
      // Esc closes the dialog natively; report it so the parent's `open` stays in sync.
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      // Clicking the dark backdrop (the dialog element itself, outside the panel) cancels.
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
      className="w-[calc(100%-2rem)] max-w-sm rounded-2xl p-0 shadow-xl backdrop:bg-navy-950/50"
    >
      <div className="p-6">
        <h2 id={`${id}-title`} className="text-lg font-extrabold text-navy-900">
          {title}
        </h2>
        <p id={`${id}-desc`} className="mt-2 text-sm text-muted">
          {message}
        </p>
        <div className="mt-6 flex justify-end gap-3">
          {/* Cancel gets focus first, so a stray Enter never confirms. */}
          <button
            type="button"
            autoFocus
            onClick={onCancel}
            className="rounded-lg border border-line px-4 py-2 text-sm font-bold text-navy-900 hover:bg-surface"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="rounded-lg bg-[#d92d20] px-4 py-2 text-sm font-bold text-white hover:bg-[#b42318]"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </dialog>
  );
}
