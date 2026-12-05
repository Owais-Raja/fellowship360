/** The demo-policy label. Text always comes from the API (scheme.demoLabel / result.demoLabel). */
export function DemoPolicyBanner({ label }) {
  if (!label) return null;
  return (
    <p role="note" className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
      {label}
    </p>
  );
}
