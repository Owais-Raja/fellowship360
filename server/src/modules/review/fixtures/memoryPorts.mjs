import { ReviewError } from '../review.mjs';

// Synthetic adapter for contract tests and isolated UI development only.
// Production must use M3's transition service and persistent transaction.
export function createMemoryReviewPorts({ cases = [], cycles = [], analyses = [] } = {}) {
  const records = new Map(cases.map((record) => [record.application.id, structuredClone(record)]));
  const cycleRecords = new Map(cycles.map((cycle) => [cycle.id, structuredClone(cycle)]));
  const analysisRecords = new Map(analyses.map((analysis) => [analysis.id, structuredClone(analysis)]));
  const clone = (value) => value == null ? value : structuredClone(value);

  function findBy(predicate) {
    return clone([...records.values()].find(predicate));
  }

  return {
    listCases({ schemeCode, status } = {}) {
      return [...records.values()]
        .filter(({ application }) => (!schemeCode || application.schemeCode === schemeCode)
          && (!status || application.status === status))
        .map(({ application }) => ({ id: application.id, schemeCode: application.schemeCode,
          status: application.status, revision: application.revision }));
    },
    getCase(id) { return clone(records.get(id)); },
    getCaseByDocument(id) { return findBy(({ documents }) => documents.some((item) => item.id === id)); },
    getCaseByDeficiency(id) { return findBy(({ deficiencies }) => deficiencies.some((item) => item.id === id)); },
    getAnalysis(id) { return clone(analysisRecords.get(id)); },
    getCycleCases(id) {
      const cycle = cycleRecords.get(id);
      if (!cycle) return null;
      return { ...clone(cycle), cases: [...records.values()]
        .filter(({ application }) => application.cycleId === id).map(clone) };
    },
    evaluateConfirmed(record) { return record.syntheticEligibilityOutcome || 'UNKNOWN'; },
    apply(command) {
      const record = records.get(command.applicationId);
      if (!record) throw new ReviewError('NOT_FOUND', 'Review case not found');
      if (record.application.revision !== command.expectedRevision) {
        throw new ReviewError('STALE_REVISION', 'Application revision changed; refresh the review');
      }
      const next = clone(record);
      const { payload } = command;
      if (command.type !== 'START_REVIEW' && next.application.status !== 'UNDER_REVIEW') {
        throw new ReviewError('INVALID_STATE', 'Application must be under review');
      }
      switch (command.type) {
        case 'START_REVIEW':
          if (!['SUBMITTED', 'RESUBMITTED'].includes(next.application.status)) throw new ReviewError('INVALID_STATE', 'Invalid transition');
          next.application.status = 'UNDER_REVIEW';
          break;
        case 'REQUEST_CORRECTIONS':
          if (next.application.status !== 'UNDER_REVIEW') throw new ReviewError('INVALID_STATE', 'Invalid transition');
          for (const item of payload) {
            if (!item.aiProvenance) continue;
            const analysis = analysisRecords.get(item.aiProvenance.analysisId);
            if (!analysis || !analysis.current || analysis.applicationId !== command.applicationId
              || analysis.audience !== 'OFFICER' || analysis.sourceFingerprint !== item.aiProvenance.sourceFingerprint) {
              throw new ReviewError('STALE_ANALYSIS', 'AI analysis is unavailable or stale; refresh and re-analyse');
            }
          }
          payload.forEach((item, index) => next.deficiencies.push({ ...item, id: `def-fixture-${next.application.revision}-${index + 1}` }));
          next.application.status = 'NEEDS_CORRECTION';
          break;
        case 'VERIFY_DOCUMENT': {
          const document = next.documents.find((item) => item.id === payload.documentId && item.isCurrent);
          if (!document || document.version !== payload.documentVersion) throw new ReviewError('STALE_DOCUMENT', 'Document version changed');
          document.verificationStatus = payload.status;
          (next.review.verifications ||= []).push(payload);
          break;
        }
        case 'RESOLVE_DEFICIENCY': {
          const deficiency = next.deficiencies.find((item) => item.id === payload.deficiencyId);
          if (!deficiency || deficiency.status !== 'RESPONDED') throw new ReviewError('INVALID_STATE', 'Deficiency is not responded');
          Object.assign(deficiency, payload);
          break;
        }
        case 'CONFIRM_INPUTS':
          next.review.confirmedInputs = payload.confirmedInputs;
          next.review.eligibility = payload.eligibility;
          break;
        case 'DECIDE':
          if (next.application.status !== 'UNDER_REVIEW') throw new ReviewError('INVALID_STATE', 'Invalid transition');
          next.application.status = payload.decision;
          (next.review.decisions ||= []).push(payload);
          break;
        default: throw new ReviewError('INVALID_INPUT', 'Unknown review command');
      }
      next.application.revision += 1;
      (next.auditEvents ||= []).push({ type: command.type, actorId: command.actorId, at: command.at });
      records.set(command.applicationId, next);
      return clone(next);
    }
  };
}
