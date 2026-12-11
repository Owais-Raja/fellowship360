// Display logic for the officer screens: which list a case belongs to, what to do next, how far a
// case has got, and what still blocks a decision. Pure functions of what the server returned.
// Nothing here decides anything: the server re-checks every rule when the officer acts
// (its approval gate is the authority; this only tells the officer what it will ask for).
import { documentLabel, getPath } from '../applications/fields.js';

export const TABS = ['overview', 'documents', 'corrections', 'decision'];
export const docVersionKey = (document) => `${document.id}:${document.version}`;

export const START_STATUSES = ['SUBMITTED', 'RESUBMITTED'];
export const ACTION_STATUSES = ['SUBMITTED', 'RESUBMITTED', 'UNDER_REVIEW'];
export const DECIDED_STATUSES = ['APPROVED', 'REJECTED'];

/** The three lists on the Cases page. */
export const CASE_GROUPS = Object.freeze({
  action: { label: 'Needs my action', statuses: ACTION_STATUSES },
  waiting: { label: 'Waiting on applicant', statuses: ['NEEDS_CORRECTION'] },
  decided: { label: 'Decided', statuses: DECIDED_STATUSES }
});

/** An applicant's deletion request needs the officer, so that case is in "Needs my action" whatever its status. */
export function groupOf(status, deletionRequested = false) {
  if (deletionRequested && !DECIDED_STATUSES.includes(status)) return 'action';
  return Object.keys(CASE_GROUPS).find((key) => CASE_GROUPS[key].statuses.includes(status)) ?? 'action';
}

/** "NFST-60804": the scheme and the last five characters of the id. A label for people; the full id is the address. */
export function shortRef(item) {
  const id = String(item?.id ?? item?.applicationId ?? '');
  const scheme = item?.schemeCode ?? '';
  return `${scheme}-${id.slice(-5).toUpperCase()}`.replace(/^-/, '');
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days since the case was submitted; null when unknown. */
export function daysSince(value, now = new Date()) {
  const time = value ? new Date(value).getTime() : NaN;
  if (Number.isNaN(time)) return null;
  return Math.max(0, Math.floor((now.getTime() - time) / DAY_MS));
}

export function waitingLabel(days) {
  if (days === null) return '';
  if (days === 0) return 'Today';
  return days === 1 ? '1 day' : `${days} days`;
}

const plural = (count, one, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * One line saying what the officer should do with a case, from the queue summary alone.
 * `cta` is the button's label: "Start review" when the next action is to start, otherwise "Open".
 */
export function nextStep(item) {
  const { status } = item;
  if (item.deletionRequestedAt && !DECIDED_STATUSES.includes(status)) {
    return { label: 'Applicant asked to delete this application', cta: 'Open', needsMe: true };
  }
  if (START_STATUSES.includes(status)) {
    return { label: status === 'RESUBMITTED' ? 'Check the applicant’s corrections' : 'Start the review', cta: 'Start review', needsMe: true };
  }
  if (status === 'NEEDS_CORRECTION') return { label: 'Waiting for the applicant', cta: 'Open', needsMe: false };
  if (DECIDED_STATUSES.includes(status)) return { label: status === 'APPROVED' ? 'Approved' : 'Rejected', cta: 'Open', needsMe: false };
  const replies = item.respondedDeficiencies ?? 0;
  if (replies > 0) return { label: `Check ${plural(replies, 'applicant reply', 'applicant replies')}`, cta: 'Open', needsMe: true };
  const total = item.documentsTotal;
  const verified = item.documentsVerified;
  if (Number.isFinite(total) && Number.isFinite(verified) && verified < total) {
    return { label: `Verify ${plural(total - verified, 'document')}`, cta: 'Open', needsMe: true };
  }
  return { label: 'Confirm values and decide', cta: 'Open', needsMe: true };
}

/** Free-text search over what officers can see in the table: reference, id, applicant name, scheme. */
export function matchesSearch(item, text) {
  const needle = text.trim().toLowerCase();
  if (!needle) return true;
  return [shortRef(item), item.id, item.applicantName, item.schemeCode]
    .some((part) => String(part ?? '').toLowerCase().includes(needle));
}

const submittedTime = (item) => {
  const time = item.submittedAt ? new Date(item.submittedAt).getTime() : NaN;
  return Number.isNaN(time) ? Number.MAX_SAFE_INTEGER : time;
};

export const SORTS = Object.freeze({
  oldest: { label: 'Waiting longest first', compare: (a, b) => submittedTime(a) - submittedTime(b) },
  newest: { label: 'Newest first', compare: (a, b) => submittedTime(b) - submittedTime(a) },
  reference: { label: 'Reference A to Z', compare: (a, b) => shortRef(a).localeCompare(shortRef(b)) }
});

// ---------------------------------------------------------------------------------------------
// One case
// ---------------------------------------------------------------------------------------------

const currentDocs = (review) => (review.documents ?? []).filter((doc) => doc.isCurrent);
const isVerified = (doc) => doc?.verificationStatus === 'VERIFIED_BY_OFFICER';

/** Required document types of the scheme, each with its current document (if uploaded) and whether it is verified. */
export function requiredDocuments(review) {
  const current = currentDocs(review);
  const requirements = review.documentRequirements?.length
    ? review.documentRequirements.filter((item) => item.required)
    // An older server sends no requirement list: fall back to the documents that exist.
    : [...new Set(current.map((doc) => doc.type))].map((type) => ({ type, required: true }));
  const pending = new Set(fieldsToConfirm(review));
  return requirements.map(({ type }) => {
    const document = current.find((doc) => doc.type === type) ?? null;
    const verified = isVerified(document);
    // A document is finished when it is verified AND the values it shows are confirmed: one reading of the file.
    const valuesOk = document ? !fieldsForDocument(review, document).some((field) => pending.has(field)) : false;
    return { type, label: documentLabel(type), document, verified, valuesOk, done: verified && valuesOk };
  });
}

/** True when the applicant changed the declared value after the officer confirmed it (the server refuses these too). */
export function confirmationIsStale(input, review) {
  if (!Object.hasOwn(input, 'declaredAtConfirmation')) return false;
  const now = getPath(review.declared ?? {}, input.field) ?? null;
  return !Object.is(now, input.declaredAtConfirmation ?? null);
}

/**
 * Which ranking/eligibility details each kind of document supplies. Used to offer those values right where
 * the officer verifies the document, so reading the file once settles both. A convenience only: the server
 * still requires every confirmed value to come from a verified current document of the officer's choosing.
 */
export const DOCUMENT_FIELDS = Object.freeze({
  CATEGORY_CERTIFICATE: ['profile.category'],
  DOB_PROOF: ['profile.dateOfBirth'],
  INCOME_CERTIFICATE: ['profile.familyIncome'],
  MARKSHEET: ['academics.qualificationLevel', 'academics.pgPercent', 'academics.qualifyingPercent'],
  ADMISSION_LETTER: ['admission.programLevel', 'admission.mode', 'admission.institutionQsRank']
});

/** The details this document should confirm: the ones it supplies that this scheme asks officers to confirm. */
export function fieldsForDocument(review, document) {
  const wanted = review.allowedConfirmedInputFields ?? [];
  return (DOCUMENT_FIELDS[document?.type] ?? []).filter((field) => wanted.includes(field));
}

/** The current document that supplies this detail (where its value is confirmed), if one was uploaded. */
export function documentForField(review, field) {
  return currentDocs(review).find((doc) => fieldsForDocument(review, doc).includes(field)) ?? null;
}

/** The first current document that still has a detail to confirm: where "Confirm ranking values" should lead. */
export function documentToConfirm(review) {
  const pending = new Set(fieldsToConfirm(review));
  return currentDocs(review).find((doc) => fieldsForDocument(review, doc).some((field) => pending.has(field))) ?? null;
}

/** Fields that still need a confirmed value: never confirmed, source no longer verified/current, or declared value changed since. */
export function fieldsToConfirm(review) {
  const confirmed = review.review?.confirmedInputs ?? [];
  const docs = currentDocs(review);
  const usable = (field) => {
    const input = confirmed.find((item) => item.field === field);
    if (!input) return false;
    const source = docs.find((doc) => doc.id === input.sourceDocumentId && doc.version === input.sourceDocumentVersion);
    return isVerified(source) && !confirmationIsStale(input, review);
  };
  const wanted = review.allowedConfirmedInputFields ?? [];
  const missing = wanted.filter((field) => !usable(field));
  // Confirmed values the scheme no longer lists still have to be valid.
  const extra = confirmed.map((item) => item.field).filter((field) => !wanted.includes(field) && !usable(field));
  return [...new Set([...missing, ...extra])];
}

function unresolvedCorrections(review) {
  const open = (review.deficiencies ?? []).filter((item) => item.status === 'OPEN');
  const replied = (review.deficiencies ?? []).filter((item) => item.status === 'RESPONDED');
  return { open, replied };
}

function formatDay(value) {
  if (!value) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? ''
    : new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' }).format(date);
}

function reviewStartedAt(review) {
  const entry = [...(review.timeline ?? [])].reverse().find((item) => item.to === 'UNDER_REVIEW');
  return entry?.at ?? null;
}

/**
 * The "Ready to decide?" checklist. Each item says whether it is done and, if not, exactly what is missing,
 * and which tab fixes it. `ready` is true only when the case is under review and every item is done.
 */
export function readiness(review) {
  const started = !START_STATUSES.includes(review.status);
  const decided = DECIDED_STATUSES.includes(review.status);
  const docs = requiredDocuments(review);
  const unfinished = docs.filter((doc) => !doc.done);
  const { open, replied } = unresolvedCorrections(review);
  const toConfirm = fieldsToConfirm(review);
  const confirmedCount = (review.review?.confirmedInputs ?? []).length;
  const valuesDone = confirmedCount > 0 && toConfirm.length === 0;
  const outcome = review.review?.eligibility ?? null;
  const eligibilityDone = valuesDone && outcome === 'PASS';
  const why = (doc) => {
    if (!doc.document) return `${doc.label} (not uploaded)`;
    if (!doc.verified) return doc.label;
    return `${doc.label} (confirm its values)`;
  };

  const items = [
    {
      key: 'started', tab: 'overview', done: started,
      label: 'Review started',
      detail: started ? (formatDay(reviewStartedAt(review)) ? `Started ${formatDay(reviewStartedAt(review))}` : 'Started') : 'Start the review first.'
    },
    {
      // One step per file: verifying it and confirming the values it shows are the same reading of the file.
      key: 'documents', tab: 'documents', doc: unfinished.find((doc) => doc.document)?.document.id ?? null, done: unfinished.length === 0,
      label: unfinished.length === 0 ? 'All required documents checked' : `Check ${plural(unfinished.length, 'document')}`,
      detail: unfinished.length === 0
        ? `${docs.length} of ${docs.length} verified, values confirmed`
        : unfinished.map(why).join(', ')
    },
    {
      key: 'corrections', tab: 'corrections', done: open.length === 0 && replied.length === 0,
      label: open.length + replied.length === 0 ? 'No corrections outstanding' : `Resolve ${plural(open.length + replied.length, 'correction')}`,
      detail: open.length + replied.length === 0
        ? 'Nothing is waiting.'
        : [replied.length ? `${plural(replied.length, 'reply', 'replies')} to check` : '', open.length ? `${open.length} waiting on the applicant` : ''].filter(Boolean).join(' · ')
    },
    {
      key: 'eligibility', tab: 'overview', anchor: 'eligibility-check', done: eligibilityDone,
      label: 'Eligibility on confirmed values',
      detail: eligibilityDone
        ? 'All rules met'
        : (!valuesDone ? 'Checked once every document is checked.' : `Result is ${String(outcome ?? 'not available').toLowerCase()}; every rule must be met.`)
    }
  ];

  const remaining = items.filter((item) => !item.done);
  return {
    items,
    remaining: remaining.length,
    ready: review.status === 'UNDER_REVIEW' && remaining.length === 0,
    decided,
    blockedReason: remaining.length
      ? `Approve switches on when every step is done. ${plural(remaining.length, 'step')} left.`
      : ''
  };
}

/** The four-step strip at the top of a case. `state` is done, active, todo or locked. */
export function progressSteps(review) {
  const check = readiness(review);
  const byKey = Object.fromEntries(check.items.map((item) => [item.key, item]));
  const docs = requiredDocuments(review);
  const finished = docs.filter((doc) => doc.done).length;
  const { open, replied } = unresolvedCorrections(review);
  const decided = DECIDED_STATUSES.includes(review.status);

  const steps = [
    { key: 'start', label: 'Start review', fraction: byKey.started.done ? 1 : 0, state: byKey.started.done ? 'done' : 'active', detail: byKey.started.done ? 'Done' : 'Not started' },
    {
      key: 'documents', label: 'Check documents', fraction: docs.length ? finished / docs.length : 0,
      state: byKey.documents.done ? 'done' : 'active', detail: `${finished} of ${docs.length} checked`
    },
    {
      key: 'corrections', label: 'Corrections', fraction: byKey.corrections.done ? 1 : 0.5,
      state: byKey.corrections.done ? 'done' : 'active',
      detail: byKey.corrections.done ? 'None outstanding' : (replied.length ? `${plural(replied.length, 'reply', 'replies')} to check` : `${open.length} with applicant`)
    },
    {
      key: 'decide', label: 'Decide', fraction: decided ? 1 : 0,
      state: decided ? 'done' : (check.ready ? 'active' : 'locked'),
      detail: decided ? (review.status === 'APPROVED' ? 'Approved' : 'Rejected') : (check.ready ? 'Ready' : 'Locked')
    }
  ];
  // Before the review starts, nothing after "Start review" is open yet.
  if (!byKey.started.done) for (const step of steps.slice(1)) { step.state = 'locked'; step.detail = step.key === 'decide' ? 'Locked' : 'After you start'; step.fraction = 0; }
  return steps;
}

/** Counts shown on the case tabs. */
export function tabCounts(review) {
  return {
    documents: currentDocs(review).length,
    corrections: (review.deficiencies ?? []).filter((item) => item.status !== 'RESOLVED').length
  };
}

/** The decision gate in the server's own words, as a list. Kept so the page can show why a decision was refused. */
export function splitReasons(message) {
  return String(message ?? '').split(';').map((part) => part.trim()).filter(Boolean);
}
