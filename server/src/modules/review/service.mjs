import {
  ReviewError, officerReviewSnapshot, prepareConfirmedInputs, prepareDeficiencies,
  prepareResolution, prepareStartReview, prepareVerification
} from './review.mjs';
import { meritPreview, prepareDecision } from './decisions.mjs';
import { APPLICATION_STATUS, SCHEME_CODES } from '../../shared/enums.js';

const requireOfficer = (actor) => {
  if (!actor || !['OFFICER', 'ADMIN'].includes(actor.role) || !actor.id) {
    throw new ReviewError('FORBIDDEN', 'Officer or admin access required');
  }
};

const requiredCase = async (value) => {
  const record = await value;
  if (!record) throw new ReviewError('NOT_FOUND', 'Review case not found');
  return record;
};

// Port contract: read methods never mutate. apply(command) must atomically
// recheck expectedRevision/documentVersion, persist audit + review changes, and
// delegate application status transitions to the M3 transition service.
export function createReviewService({ ports, clock = () => new Date() }) {
  for (const name of ['listCases', 'getCase', 'getCaseByDocument', 'getCaseByDeficiency',
    'getCycleCases', 'getAnalysis', 'evaluateConfirmed', 'apply']) {
    if (typeof ports?.[name] !== 'function') {
      throw new ReviewError('INVALID_INPUT', `Missing review port: ${name}`);
    }
  }
  const now = () => clock().toISOString();
  const apply = (type, record, expectedRevision, payload, actor, at) => ports.apply({
    type, applicationId: record.application.id, expectedRevision, payload,
    actorId: actor.id, actorRole: actor.role, at
  });

  return {
    async queue({ actor, schemeCode, status }) {
      requireOfficer(actor);
      // Unknown filter values are a client error, not an empty queue.
      if (schemeCode !== undefined && !Object.values(SCHEME_CODES).includes(schemeCode)) {
        throw new ReviewError('INVALID_INPUT', 'schemeCode is not a known scheme');
      }
      if (status !== undefined && !Object.values(APPLICATION_STATUS).includes(status)) {
        throw new ReviewError('INVALID_INPUT', 'status is not a known application status');
      }
      return ports.listCases({ schemeCode, status });
    },
    async review({ actor, applicationId }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCase(applicationId));
      return officerReviewSnapshot(record);
    },
    async start({ actor, applicationId, expectedRevision }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCase(applicationId));
      const at = now();
      const payload = prepareStartReview({ application: record.application, expectedRevision, actor, now: at });
      return apply('START_REVIEW', record, expectedRevision, payload, actor, at);
    },
    async requestDeficiencies({ actor, applicationId, expectedRevision, items }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCase(applicationId));
      for (const item of items || []) {
        if (item?.target?.field && !record.allowedFieldTargets?.includes(item.target.field)) {
          throw new ReviewError('INVALID_INPUT', 'Field target is not allowed for this case');
        }
      }
      const checked = new Map();
      const at = now();
      for (const item of items || []) {
        const provenance = item?.aiProvenance;
        if (!provenance) continue;
        const analysis = await ports.getAnalysis(provenance.analysisId);
        checked.set(provenance.analysisId, Boolean(analysis
          && analysis.applicationId === applicationId
          && analysis.audience === 'OFFICER'
          && analysis.sourceFingerprint === provenance.sourceFingerprint
          && analysis.current === true));
      }
      const payload = prepareDeficiencies({
        application: record.application, documents: record.documents, items,
        expectedRevision, actor, now: at,
        validateAnalysis: ({ analysisId }) => checked.get(analysisId) === true
      });
      return apply('REQUEST_CORRECTIONS', record, expectedRevision, payload, actor, at);
    },
    async verify({ actor, documentId, documentVersion, status, method, reason, evidenceRef }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCaseByDocument(documentId));
      const document = record.documents.find((item) => item.id === documentId && item.isCurrent);
      if (!document) throw new ReviewError('NOT_FOUND', 'Document not found');
      const at = now();
      const payload = prepareVerification({ application: record.application, document,
        documentVersion, status, method, reason, evidenceRef, actor, now: at });
      return apply('VERIFY_DOCUMENT', record, record.application.revision, payload, actor, at);
    },
    async resolve({ actor, deficiencyId, expectedRevision, resolutionNote }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCaseByDeficiency(deficiencyId));
      const deficiency = record.deficiencies.find((item) => item.id === deficiencyId);
      if (!deficiency) throw new ReviewError('NOT_FOUND', 'Deficiency not found');
      const at = now();
      const payload = prepareResolution({ application: record.application,
        deficiency: { ...deficiency, applicationId: deficiency.applicationId ?? record.application.id },
        documents: record.documents, expectedRevision, resolutionNote, actor, now: at });
      return apply('RESOLVE_DEFICIENCY', record, expectedRevision, payload, actor, at);
    },
    async confirm({ actor, applicationId, expectedRevision, confirmedInputs }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCase(applicationId));
      for (const input of confirmedInputs || []) {
        if (!record.allowedConfirmedInputFields?.includes(input.field)) {
          throw new ReviewError('INVALID_INPUT', 'Confirmed input field is not configured for this case');
        }
      }
      const at = now();
      const payload = prepareConfirmedInputs({ application: record.application,
        documents: record.documents, confirmedInputs, expectedRevision, actor, now: at });
      const eligibility = await ports.evaluateConfirmed(record, payload);
      return apply('CONFIRM_INPUTS', record, expectedRevision, {
        confirmedInputs: payload, eligibility,
        schemeVersion: record.application.schemeVersion, evaluatedAt: at
      }, actor, at);
    },
    async decide({ actor, applicationId, expectedRevision, decision, reason }) {
      requireOfficer(actor);
      const record = await requiredCase(ports.getCase(applicationId));
      const eligibility = decision === 'APPROVED'
        ? await ports.evaluateConfirmed(record, record.review.confirmedInputs || []) : null;
      const at = now();
      const payload = prepareDecision({ application: record.application, expectedRevision,
        decision, reason, actor, now: at, documentRequirements: record.documentRequirements,
        documents: record.documents, deficiencies: record.deficiencies,
        confirmedInputs: record.review.confirmedInputs || [],
        evaluateConfirmedEligibility: decision === 'APPROVED' ? () => eligibility : undefined });
      return apply('DECIDE', record, expectedRevision, payload, actor, at);
    },
    async merit({ actor, cycleId }) {
      requireOfficer(actor);
      const cycle = await ports.getCycleCases(cycleId);
      if (!cycle) throw new ReviewError('NOT_FOUND', 'Cycle not found');
      return meritPreview({ cycleId, schemeVersion: cycle.schemeVersion,
        strategy: cycle.meritStrategy,
        applications: cycle.cases.map(({ application, review }) => ({
          ...application, confirmedInputs: review.confirmedInputs || []
        })),
        documentsByApplication: Object.fromEntries(cycle.cases.map(({ application, documents }) => [application.id, documents])),
        generatedAt: now() });
    }
  };
}
