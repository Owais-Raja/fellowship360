// Where an application is in its journey, and how to name it. Display only:
// the server owns every status change.

export const JOURNEY_STAGES = Object.freeze([
  { id: 'prepare', label: 'Prepare' },
  { id: 'submitted', label: 'Submitted' },
  { id: 'review', label: 'Under review' },
  { id: 'outcome', label: 'Outcome' }
]);

/**
 * Maps an application status to its journey stage.
 * "Correction needed" is not a stage of its own: it is an action on "Under review".
 * @returns {{ stage: string, index: number, action?: string, outcome?: 'success' | 'error', note: string }}
 */
export function stageForStatus(status) {
  switch (status) {
    case 'DRAFT': return { stage: 'prepare', index: 0, note: 'Not sent yet' };
    case 'SUBMITTED': return { stage: 'submitted', index: 1, note: 'Waiting for an officer' };
    case 'UNDER_REVIEW': return { stage: 'review', index: 2, note: 'An officer is reviewing it' };
    case 'NEEDS_CORRECTION': return { stage: 'review', index: 2, action: 'Correction needed', note: 'Your action is needed' };
    case 'RESUBMITTED': return { stage: 'review', index: 2, note: 'Corrections sent' };
    case 'APPROVED': return { stage: 'outcome', index: 3, outcome: 'success', note: 'Scrutiny complete' };
    case 'REJECTED': return { stage: 'outcome', index: 3, outcome: 'error', note: 'Scrutiny complete' };
    default: return { stage: 'prepare', index: 0, note: '' };
  }
}

/** "NFST-2026-27" -> "2026–27 cycle"; the id itself when it has no year. */
export function cycleLabel(cycleId) {
  const match = typeof cycleId === 'string' ? /(\d{4})-(\d{2})$/.exec(cycleId) : null;
  if (match) return `${match[1]}–${match[2]} cycle`;
  return cycleId ?? '';
}

/**
 * Readable title of an application: the scheme's published name when known
 * (from GET /schemes), otherwise its code. `meta` keeps the code and cycle.
 * @param {{ schemeCode: string, cycleId?: string }} application
 * @param {(code: string) => string | undefined} [schemeName]
 */
export function applicationTitle(application, schemeName) {
  const name = schemeName?.(application.schemeCode);
  const cycle = cycleLabel(application.cycleId);
  return {
    title: name ?? `${application.schemeCode} application`,
    meta: [application.schemeCode, cycle].filter(Boolean).join(' · ')
  };
}

/** The main thing an applicant can do with an application in this status. */
export function applicationAction(status) {
  if (status === 'DRAFT') return { label: 'Continue application', primary: true };
  if (status === 'NEEDS_CORRECTION') return { label: 'Make corrections', primary: true };
  return { label: 'View application', primary: false };
}
