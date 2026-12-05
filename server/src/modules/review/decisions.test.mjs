import assert from 'node:assert/strict';
import test from 'node:test';
import { approvalGate, meritPreview, prepareDecision } from './decisions.mjs';
import { ReviewError } from './review.mjs';

const now = '2026-01-01T00:00:00.000Z';
const actor = { id: 'officer-synthetic-1', role: 'officer' };
const required = [{ type: 'MARKSHEET', required: true }];
const verified = { id: 'doc-1', type: 'MARKSHEET', version: 2, isCurrent: true, verificationStatus: 'VERIFIED_BY_OFFICER' };
const input = { field: 'academics.pgPercent', value: 78, sourceDocumentId: 'doc-1', sourceDocumentVersion: 2 };
const application = { id: 'app-1', cycleId: 'cycle-1', schemeVersion: 1, status: 'UNDER_REVIEW', revision: 7 };
const base = { application, documentRequirements: required, documents: [verified], deficiencies: [{ status: 'RESOLVED' }], confirmedInputs: [input], evaluateConfirmedEligibility: () => 'PASS' };
const errorCode = (fn, code) => assert.throws(fn, (error) => error instanceof ReviewError && error.code === code);

test('approval requires verified current documents, resolved deficiencies and confirmed PASS', () => {
  assert.equal(approvalGate(base).pass, true);
  assert.equal(approvalGate({ ...base, documents: [{ ...verified, version: 3, verificationStatus: 'PENDING_REVIEW' }] }).pass, false);
  assert.equal(approvalGate({ ...base, deficiencies: [{ status: 'RESPONDED' }] }).pass, false);
  assert.equal(approvalGate({ ...base, evaluateConfirmedEligibility: () => 'FAIL' }).pass, false);
  assert.equal(approvalGate({ ...base, evaluateConfirmedEligibility: undefined }).pass, false);
  assert.equal(approvalGate({ ...base, confirmedInputs: [] }).pass, false);
});

test('approved decision is gated, rejection requires a reason, and actor is recorded', () => {
  const args = { ...base, expectedRevision: 7, decision: 'APPROVED', reason: 'All checks pass.', actor, now };
  assert.equal(prepareDecision(args).actorId, actor.id);
  errorCode(() => prepareDecision({ ...args, evaluateConfirmedEligibility: () => 'UNKNOWN' }), 'APPROVAL_BLOCKED');
  errorCode(() => prepareDecision({ ...args, expectedRevision: 6 }), 'STALE_REVISION');
  assert.equal(prepareDecision({ ...args, decision: 'REJECTED', evaluateConfirmedEligibility: undefined }).decision, 'REJECTED');
  errorCode(() => prepareDecision({ ...args, decision: 'REJECTED', reason: '' }), 'INVALID_INPUT');
});

test('NFST merit sorts descending with exact competition ties and exclusions', () => {
  const strategy = { id: 'NFST_PG_PERCENT_DESC', inputSource: 'OFFICER_CONFIRMED', tieMethod: 'COMPETITION', sortKeys: [{ field: input.field, direction: 'DESC' }] };
  const approved = (id, value, version = 2) => ({ ...application, id, status: 'APPROVED', confirmedInputs: [{ ...input, value, sourceDocumentVersion: version }] });
  const applications = [approved('a4', 70), approved('a2', 80), approved('a3', 80), approved('a1', 90), approved('excluded', 99, 1)];
  const documentsByApplication = Object.fromEntries(applications.map(({ id }) => [id, [verified]]));
  const args = { cycleId: 'cycle-1', schemeVersion: 1, strategy, applications, documentsByApplication, generatedAt: now };
  const result = meritPreview(args);
  assert.deepEqual(result.ranked.map(({ applicationId, rank }) => [applicationId, rank]), [['a1', 1], ['a2', 2], ['a3', 2], ['a4', 4]]);
  assert.deepEqual(result.excluded.map(({ applicationId }) => applicationId), ['excluded']);
  assert.deepEqual(meritPreview(args), result);
});

test('NOS merit sorts ascending QS rank then descending percentage', () => {
  const strategy = { id: 'NOS_QS_RANK_ASC_PERCENT_DESC', inputSource: 'OFFICER_CONFIRMED', tieMethod: 'COMPETITION', sortKeys: [
    { field: 'admission.institutionQsRank', direction: 'ASC' },
    { field: 'academics.qualifyingPercent', direction: 'DESC' }
  ] };
  const make = (id, rank, percent) => ({ ...application, id, status: 'APPROVED', confirmedInputs: [
    { ...input, field: strategy.sortKeys[0].field, value: rank },
    { ...input, field: strategy.sortKeys[1].field, value: percent }
  ] });
  const applications = [make('a', 200, 80), make('b', 100, 70), make('c', 100, 75)];
  const documentsByApplication = Object.fromEntries(applications.map(({ id }) => [id, [verified]]));
  assert.deepEqual(meritPreview({ cycleId: 'cycle-1', schemeVersion: 1, strategy, applications, documentsByApplication, generatedAt: now }).ranked.map(({ applicationId }) => applicationId), ['c', 'b', 'a']);
});
