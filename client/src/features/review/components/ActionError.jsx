import { CircleAlert } from 'lucide-react';

/** A failed action's message, shown next to the action (textContent is the message only). */
export function ActionError({ message }) {
  return (
    <div className="flex gap-2 rounded-lg border border-error-line bg-error-subtle px-3 py-2 text-sm text-ink">
      <CircleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-error" />
      <p role="alert">{message}</p>
    </div>
  );
}
