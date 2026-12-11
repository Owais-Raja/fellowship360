import { ReviewError, declaredValueAt } from './review.mjs';

const present = (value) => value !== null && value !== undefined && value !== '';
const confirmedByField = (inputs) => new Map(inputs.map((input) => [input.field, input]));

export function currentConfirmedInput(input, documents) {
  if (!present(input.value) || !input.sourceDocumentId || !Number.isSafeInteger(input.sourceDocumentVersion) || input.sourceDocumentVersion < 1) return false;
  return documents.some((document) => document.id === input.sourceDocumentId
    && document.version === input.sourceDocumentVersion
    && document.isCurrent
    && document.verificationStatus === 'VERIFIED_BY_OFFICER');
}

/**
 * True when the applicant changed the declared value after the officer confirmed it. Confirmations made
 * before this check existed carry no snapshot and are left alone.
 */
export function declaredChangedSinceConfirmation(input, application) {
  if (!Object.hasOwn(input, 'declaredAtConfirmation')) return false;
  return !Object.is(declaredValueAt(application, input.field), input.declaredAtConfirmation ?? null);
}

export function approvalGate({ application, documentRequirements, documents, deficiencies, confirmedInputs, evaluateConfirmedEligibility }) {
  const reasons = [];
  if (application.status !== 'UNDER_REVIEW') reasons.push('Application is not under review');
  for (const requirement of documentRequirements.filter((item) => item.required)) {
    if (!documents.some((document) => document.type === requirement.type && document.isCurrent
      && document.verificationStatus === 'VERIFIED_BY_OFFICER')) {
      reasons.push(`Current ${requirement.type} document is not verified`);
    }
  }
  if (deficiencies.some((item) => item.status !== 'RESOLVED')) reasons.push('Unresolved deficiencies remain');
  if (!confirmedInputs.length || new Set(confirmedInputs.map((input) => input.field)).size !== confirmedInputs.length) {
    reasons.push('Confirmed inputs are missing or duplicated');
  }
  if (confirmedInputs.some((input) => !currentConfirmedInput(input, documents))) {
    reasons.push('Confirmed input references a missing, stale, or unverified document');
  }
  for (const input of confirmedInputs) {
    if (declaredChangedSinceConfirmation(input, application)) {
      reasons.push(`The applicant's declared value changed after ${input.field} was confirmed; confirm it again`);
    }
  }
  if (typeof evaluateConfirmedEligibility !== 'function') {
    reasons.push('Confirmed eligibility evaluation is unavailable');
  } else {
    const outcome = evaluateConfirmedEligibility(confirmedByField(confirmedInputs));
    if (outcome !== 'PASS') reasons.push(`Confirmed eligibility is ${outcome || 'UNKNOWN'}`);
  }
  return { pass: reasons.length === 0, reasons };
}

export function prepareDecision({ application, expectedRevision, decision, reason, actor, now, documentRequirements, documents, deficiencies, confirmedInputs, evaluateConfirmedEligibility }) {
  if (!actor || !['OFFICER', 'ADMIN'].includes(actor.role) || !actor.id) {
    throw new ReviewError('FORBIDDEN', 'Officer or admin access required');
  }
  if (application.revision !== expectedRevision) throw new ReviewError('STALE_REVISION', 'Application revision changed; refresh the review');
  if (application.status !== 'UNDER_REVIEW') throw new ReviewError('INVALID_STATE', 'Application must be under review');
  if (!['APPROVED', 'REJECTED'].includes(decision)) throw new ReviewError('INVALID_INPUT', 'Invalid decision');
  // Approval is backed by the gate below, so its note is optional; a rejection must say why.
  const note = typeof reason === 'string' ? reason.trim() : '';
  if (decision === 'REJECTED' && !note) throw new ReviewError('INVALID_INPUT', 'A reason is required to reject an application');
  if (decision === 'APPROVED') {
    const gate = approvalGate({ application, documentRequirements, documents, deficiencies, confirmedInputs, evaluateConfirmedEligibility });
    if (!gate.pass) throw new ReviewError('APPROVAL_BLOCKED', gate.reasons.join('; '));
  }
  const at = new Date(now);
  if (Number.isNaN(at.getTime())) throw new ReviewError('INVALID_INPUT', 'Invalid decision time');
  return { applicationId: application.id, expectedRevision, decision, reason: note, actorId: actor.id, at: at.toISOString() };
}

export function meritPreview({ cycleId, schemeVersion, strategy, applications, documentsByApplication, generatedAt }) {
  if (!strategy || strategy.inputSource !== 'OFFICER_CONFIRMED' || strategy.tieMethod !== 'COMPETITION'
    || !Array.isArray(strategy.sortKeys) || !strategy.sortKeys.length
    || strategy.sortKeys.some((key) => !['ASC', 'DESC'].includes(key.direction) || !key.field)) {
    throw new ReviewError('INVALID_INPUT', 'Unsupported merit strategy');
  }
  const at = new Date(generatedAt);
  if (Number.isNaN(at.getTime())) throw new ReviewError('INVALID_INPUT', 'Invalid generation time');
  const included = [];
  const excluded = [];
  for (const application of applications) {
    let exclusion = null;
    if (application.cycleId !== cycleId || application.schemeVersion !== schemeVersion) exclusion = 'Different cycle or scheme version';
    else if (application.status !== 'APPROVED') exclusion = 'Scrutiny is not approved';
    const documents = documentsByApplication[application.id] || [];
    const inputs = confirmedByField(application.confirmedInputs || []);
    const ranking = strategy.sortKeys.map(({ field }) => inputs.get(field));
    if (!exclusion && ranking.some((input) => !input || !currentConfirmedInput(input, documents)
      || declaredChangedSinceConfirmation(input, application)
      || typeof input.value !== 'number' || !Number.isFinite(input.value))) {
      exclusion = 'Incomplete or stale confirmed ranking inputs';
    }
    if (exclusion) excluded.push({ applicationId: application.id, reason: exclusion });
    else included.push({ applicationId: application.id, rankingInputs: ranking.map((input) => ({ ...input })) });
  }
  const compare = (left, right) => {
    for (let index = 0; index < strategy.sortKeys.length; index += 1) {
      const difference = left.rankingInputs[index].value - right.rankingInputs[index].value;
      if (difference) return strategy.sortKeys[index].direction === 'ASC' ? difference : -difference;
    }
    return left.applicationId.localeCompare(right.applicationId);
  };
  included.sort(compare);
  let previousRank = 0;
  const ranked = included.map((entry, index) => {
    const tied = index > 0 && strategy.sortKeys.every((_, keyIndex) =>
      entry.rankingInputs[keyIndex].value === included[index - 1].rankingInputs[keyIndex].value);
    const rank = tied ? previousRank : index + 1;
    previousRank = rank;
    return { ...entry, rank, tieReason: tied ? 'Exact confirmed ranking input tie' : null };
  });
  excluded.sort((a, b) => a.applicationId.localeCompare(b.applicationId));
  return { cycleId, schemeVersion, strategyId: strategy.id, label: 'Illustrative merit preview — not an award', generatedAt: at.toISOString(), ranked, excluded };
}
