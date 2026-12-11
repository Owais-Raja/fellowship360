// Display logic for the applicant screens: what to do next, how far each step is, the checklist of
// corrections, and the wording of a status. Pure functions of what the server returned. The server
// still decides what can be saved, uploaded or sent; this only tells the applicant what it will ask for.
import { daysUntil } from '../../lib/motion.js';
import { describeTarget, getPath, missingItems, openDeficiencies, requiredFieldPaths, toInputValue } from './fields.js';

/** The three steps of preparing an application, in order. Each has an address: ?step=details|documents|submit. */
export const STEPS = Object.freeze([
  { id: 'details', label: 'Your details' },
  { id: 'documents', label: 'Documents' },
  { id: 'submit', label: 'Review and submit' }
]);
export const stepFromParam = (value) => (STEPS.some((step) => step.id === value) ? value : null);

/** The sections of a sent application, which is read only. Each has an address: ?tab=summary|documents|history. */
export const READ_TABS = Object.freeze([
  { id: 'summary', label: 'Summary' },
  { id: 'documents', label: 'Documents' },
  { id: 'history', label: 'History' }
]);
export const readTabFromParam = (value) => (READ_TABS.some((tab) => tab.id === value) ? value : 'summary');

export const EDITABLE_STATUSES = ['DRAFT', 'NEEDS_CORRECTION'];

/**
 * What an applicant calls each status. "Scrutiny" is an officer's word, so an approval reads
 * "Approved after review". Everything else keeps the shared wording.
 */
const APPLICANT_LABELS = { APPROVED: 'Approved after review' };
export const applicantStatusLabel = (status, fallback) => APPLICANT_LABELS[status] ?? fallback ?? status;

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/** Closing date of the round this application belongs to, from the open-schemes list; null when it is not open any more. */
export function deadlineOf(application, schemes, now = new Date()) {
  const cycles = (Array.isArray(schemes) ? schemes : []).flatMap((scheme) => scheme.openCycles ?? []);
  const cycle = cycles.find((item) => item.id === application?.cycleId);
  if (!cycle?.closesOn) return null;
  const days = daysUntil(cycle.closesOn, now);
  if (days === null) return null;
  return { closesOn: cycle.closesOn, days };
}

export const daysLeftText = (days) => (days === 0 ? 'closes today' : `${plural(days, 'day')} left`);

/** How far each of the three steps is, for the note under its tab. */
export function stepNotes(application) {
  const editable = EDITABLE_STATUSES.includes(application.status);
  const required = requiredFieldPaths(application);
  const unanswered = required.filter((path) => toInputValue(getPath(application.declaredData, path)) === '').length;
  const documents = application.requirements?.documents ?? [];
  const uploaded = documents.filter((item) => item.documentId).length;
  const missing = missingItems(application);
  if (!editable) {
    return { details: 'Sent', documents: 'Sent', submit: 'Sent' };
  }
  if (application.status === 'NEEDS_CORRECTION') {
    const open = openDeficiencies(application);
    return {
      details: open.some((item) => item.target?.field) ? 'Correction needed' : 'Locked',
      documents: open.some((item) => item.target?.documentId) ? 'Correction needed' : 'Locked',
      submit: 'Send your corrections'
    };
  }
  return {
    details: unanswered === 0 ? `All ${required.length} answered` : `${required.length - unanswered} of ${required.length} answered`,
    documents: `${uploaded} of ${documents.length} uploaded`,
    submit: missing.length === 0 ? 'Ready to submit' : 'Not ready yet'
  };
}

/**
 * The corrections still to answer or already answered this round, as a checklist.
 * A correction is answered when the server says RESPONDED (a changed field, an uploaded file or a note).
 */
export function fixItems(application) {
  return application.deficiencies
    .filter((item) => item.status === 'OPEN' || item.status === 'RESPONDED')
    .map((item) => {
      const document = application.documents.find((candidate) => candidate.id === item.target?.documentId) ?? null;
      const response = item.response;
      const answered = item.status === 'RESPONDED';
      let status = 'Not answered yet.';
      if (answered) {
        const parts = [];
        if (response?.documentVersion) parts.push(`You uploaded version ${response.documentVersion}`);
        else if (item.target?.field) parts.push('You changed the answer');
        if (response?.note) parts.push(`note: “${response.note}”`);
        status = parts.length ? `${parts.join('; ')}.` : 'Answered.';
      }
      return {
        id: item.id,
        title: describeTarget(item.target, application),
        reason: item.reason,
        expectedAction: item.expectedAction ?? null,
        done: answered,
        status,
        field: item.target?.field ?? null,
        document,
        respondedAt: response?.respondedAt ?? null
      };
    });
}

export function fixSummary(application) {
  const items = fixItems(application);
  const left = items.filter((item) => !item.done).length;
  return {
    items,
    left,
    ready: items.length > 0 && left === 0,
    title: left === 0
      ? 'Send your corrections to the officer'
      : (items.length === left ? `Fix ${plural(left, 'thing')}, then send your corrections` : `Fix ${left} more ${left === 1 ? 'thing' : 'things'}, then send your corrections`)
  };
}

/** The next thing for the applicant to do with one application, for Home and the application page. null when nothing is theirs to do. */
export function nextAction(application) {
  if (application.status === 'NEEDS_CORRECTION') {
    const { left, ready } = fixSummary(application);
    return ready
      ? { tone: 'go', title: 'Send your corrections to the officer', text: 'Everything the officer asked about is answered. Review what you changed, then send.', button: 'Send your corrections', step: null }
      : { tone: 'act', title: `Fix ${plural(left, 'thing')} the officer asked about`, text: 'You can change only what the officer asked about. Everything else stays as you submitted it.', button: 'Fix these now', step: null };
  }
  if (application.status !== 'DRAFT') return null;
  const missing = missingItems(application);
  const fields = missing.filter((item) => item.key.startsWith('field:'));
  const documents = missing.filter((item) => item.key.startsWith('document:'));
  if (fields.length > 0) {
    return {
      tone: 'go', step: 'details', button: 'Continue your details',
      title: `Answer ${plural(fields.length, 'more question')}`,
      text: `Still missing: ${fields.map((item) => item.text).join(', ')}. Your draft is saved only when you press Save.`
    };
  }
  if (documents.length > 0) {
    return {
      tone: 'go', step: 'documents', button: 'Upload the next one',
      title: `Upload ${plural(documents.length, 'more document')}`,
      text: `${documents.map((item) => item.text).join(' and ')} ${documents.length === 1 ? 'is' : 'are'} still needed. Everything else is in.`
    };
  }
  return {
    tone: 'go', step: 'submit', button: 'Go to review',
    title: 'Check your answers, then submit',
    text: 'Everything required is in. After you submit you cannot change anything unless an officer asks for a correction.'
  };
}

/** What a sent application's status means, with the officer's reason on a rejection. null for a draft or a correction. */
export function statusMessage(application) {
  const rejection = [...(application.timeline ?? [])].reverse().find((entry) => entry.to === 'REJECTED');
  switch (application.status) {
    case 'SUBMITTED':
      return { tone: 'info', title: 'It is waiting for an officer to start.', text: 'You do not need to do anything. Nothing can be changed now.' };
    case 'UNDER_REVIEW':
      return { tone: 'info', title: 'An officer is reviewing it.', text: 'You do not need to do anything. We show it here if the officer asks for a correction. Nothing can be changed now.' };
    case 'RESUBMITTED':
      return { tone: 'info', title: 'Your corrections were sent.', text: 'An officer will check them. You do not need to do anything.' };
    case 'APPROVED':
      return { tone: 'success', title: 'An officer checked and approved your application.', text: 'This is not a scholarship award. Any ranking is a separate preview, and official scheme notifications decide.' };
    case 'REJECTED':
      return {
        tone: 'error', title: 'Your application was not approved.',
        text: rejection?.reason ? 'The officer gave this reason:' : 'Review is complete. Contact the scheme team if you have questions.',
        reason: rejection?.reason ?? null
      };
    default:
      return null;
  }
}

/** One line for a list row: what is going on with this application, from the list summary alone. */
export function listMessage(item) {
  if (item.deletionRequested) return 'You asked to delete it. Waiting for the officer to answer.';
  switch (item.status) {
    case 'DRAFT': return 'Not sent yet. Only you can see it.';
    case 'NEEDS_CORRECTION': return item.openDeficiencies > 0 ? `${plural(item.openDeficiencies, 'correction')} waiting for you.` : 'Corrections answered. Send them to the officer.';
    case 'SUBMITTED': return 'Waiting for an officer to start.';
    case 'UNDER_REVIEW': return 'An officer is reviewing it.';
    case 'RESUBMITTED': return 'Corrections sent. An officer will check them.';
    case 'APPROVED': return 'Review complete. This is not a scholarship award.';
    case 'REJECTED': return 'Review complete.';
    default: return '';
  }
}

/**
 * What the main button of a scheme card does for this applicant, so it never leads to a duplicate-application error:
 * start one, or carry on with the one they already have for this round.
 */
export function startAction(cycle, mine) {
  const existing = (Array.isArray(mine) ? mine : []).find((item) => item.cycleId === cycle.id);
  if (!existing) return { label: 'Start application', to: `/applications/new?cycleId=${encodeURIComponent(cycle.id)}`, primary: true };
  const to = `/applications/${encodeURIComponent(existing.id)}`;
  if (existing.status === 'DRAFT') return { label: 'Continue your draft', to, primary: false };
  if (existing.status === 'NEEDS_CORRECTION') {
    const open = existing.openDeficiencies ?? 0;
    return { label: open > 0 ? `Continue: fix ${open} ${open === 1 ? 'thing' : 'things'}` : 'Continue: send your corrections', to, primary: true };
  }
  return { label: 'View your application', to, primary: false };
}
