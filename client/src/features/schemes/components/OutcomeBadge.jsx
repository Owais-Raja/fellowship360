const STYLES = {
  PASS: { icon: '✓', text: 'Met', className: 'bg-green-100 text-green-900 ring-green-300' },
  FAIL: { icon: '✕', text: 'Not met', className: 'bg-red-100 text-red-900 ring-red-300' },
  UNKNOWN: { icon: '?', text: 'Not checked', className: 'bg-amber-100 text-amber-900 ring-amber-300' },
};

/** Outcome shown as icon + text + colour (never colour alone). */
export function OutcomeBadge({ outcome }) {
  const style = STYLES[outcome] ?? STYLES.UNKNOWN;
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${style.className}`}>
      <span aria-hidden="true">{style.icon}</span>
      {style.text}
    </span>
  );
}
