// Small status badge used by both panels. Always icon + text, never colour alone,
// so the meaning survives for colour-blind users and screen readers.

const TONES = {
  success: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  warning: 'bg-amber-50 text-amber-900 ring-amber-200',
  danger: 'bg-rose-50 text-rose-800 ring-rose-200',
  info: 'bg-sky-50 text-sky-800 ring-sky-200',
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200'
};

export function StatusPill({ tone = 'neutral', icon, children }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset ${TONES[tone] ?? TONES.neutral}`}>
      {icon ? <span aria-hidden="true">{icon}</span> : null}
      {children}
    </span>
  );
}

const OUTCOMES = {
  PASS: { tone: 'success', icon: '✓', text: 'Met' },
  FAIL: { tone: 'danger', icon: '✕', text: 'Not met' },
  UNKNOWN: { tone: 'warning', icon: '?', text: 'Not determined' }
};

/** Deterministic rule outcome from the backend (PASS / FAIL / UNKNOWN). */
export function OutcomePill({ outcome }) {
  const style = OUTCOMES[outcome] ?? OUTCOMES.UNKNOWN;
  return <StatusPill tone={style.tone} icon={style.icon}>{style.text}</StatusPill>;
}

const PRIORITIES = {
  REVIEW: { tone: 'warning', icon: '!', text: 'Needs review' },
  INFO: { tone: 'info', icon: 'i', text: 'For information' }
};

/** AI finding priority. Deliberately no score or probability. */
export function PriorityPill({ priority }) {
  const style = PRIORITIES[priority] ?? PRIORITIES.INFO;
  return <StatusPill tone={style.tone} icon={style.icon}>{style.text}</StatusPill>;
}

const FLAGS = {
  VALUE_MISMATCH: { tone: 'danger', icon: '≠', text: 'Value mismatch' },
  LOW_CONFIDENCE: { tone: 'warning', icon: '!', text: 'Low confidence' }
};

/** OCR flag computed by the server (the panel never recomputes it). */
export function FlagPill({ flag }) {
  const style = FLAGS[flag] ?? { tone: 'neutral', icon: '•', text: flag };
  return <StatusPill tone={style.tone} icon={style.icon}>{style.text}</StatusPill>;
}
