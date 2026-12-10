import { FileText } from 'lucide-react';
import { Alert } from './Alert.jsx';
import { Button } from './Button.jsx';

/**
 * A skeleton shaped like a card while data loads, with a shimmer that runs only while
 * loading (and not under reduced motion). Announces `label` to screen readers.
 */
export function LoadingState({ label = 'Loading…' }) {
  return (
    <div role="status" aria-live="polite" className="space-y-4 rounded-xl border border-line bg-surface p-5">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="skeleton h-5 w-[55%]" />
      <div aria-hidden="true" className="skeleton h-3.5 w-[35%]" />
      <div aria-hidden="true" className="skeleton h-12 w-full" />
      <div aria-hidden="true" className="skeleton h-3.5 w-[80%]" />
    </div>
  );
}

/** A failed load: what failed, the server's message, a reference for support and an optional retry. */
export function ErrorState({ title = 'Something went wrong', error, onRetry }) {
  return (
    <Alert
      tone="error"
      title={title}
      actions={onRetry ? <Button variant="secondary" size="sm" onClick={onRetry}>Try again</Button> : null}
    >
      <p>{error?.message ?? 'Please try again.'}</p>
      {error?.requestId ? <p className="text-ink-muted">Reference: <span className="font-mono">{error.requestId}</span></p> : null}
    </Alert>
  );
}

/** Nothing to show yet. `children` explains why and offers the next step. */
export function EmptyState({ title, children }) {
  return (
    <div className="grid justify-items-center gap-2.5 rounded-xl border border-dashed border-line-strong bg-surface px-5 py-8 text-center text-ink">
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-2xl bg-primary-subtle text-primary">
        <FileText className="size-6" />
      </span>
      <p className="text-lg font-semibold">{title}</p>
      {children ? <div className="text-sm text-ink-muted">{children}</div> : null}
    </div>
  );
}
