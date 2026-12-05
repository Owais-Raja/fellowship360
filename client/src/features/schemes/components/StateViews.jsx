export function LoadingState({ label = 'Loading…' }) {
  return (
    <div role="status" aria-live="polite" className="space-y-3 py-4">
      <span className="sr-only">{label}</span>
      <div aria-hidden="true" className="h-4 w-2/3 animate-pulse rounded bg-gray-200" />
      <div aria-hidden="true" className="h-4 w-1/2 animate-pulse rounded bg-gray-200" />
      <div aria-hidden="true" className="h-4 w-3/4 animate-pulse rounded bg-gray-200" />
    </div>
  );
}

export function ErrorState({ title = 'Something went wrong', error, onRetry }) {
  return (
    <div role="alert" className="rounded-md border border-red-300 bg-red-50 p-4 text-red-900">
      <p className="font-semibold">{title}</p>
      <p className="mt-1 text-sm">{error?.message ?? 'Please try again.'}</p>
      {error?.requestId ? <p className="mt-1 text-xs">Reference: {error.requestId}</p> : null}
      {onRetry ? (
        <button type="button" onClick={onRetry} className="mt-3 rounded-md bg-red-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-red-800">
          Try again
        </button>
      ) : null}
    </div>
  );
}

export function EmptyState({ title, children }) {
  return (
    <div className="rounded-md border border-dashed border-gray-300 p-6 text-center text-gray-700">
      <p className="font-medium">{title}</p>
      {children ? <div className="mt-2 text-sm">{children}</div> : null}
    </div>
  );
}
