// Response shapes (DTOs). Storage keys, owner IDs of documents, officer IDs and
// other internal details never leave the server through applicant views.

export function documentView(doc) {
  return {
    id: doc.id,
    type: doc.type,
    currentVersion: doc.currentVersion,
    versions: doc.versions.map((version) => ({
      version: version.version,
      isCurrent: version.version === doc.currentVersion,
      mediaType: version.mediaType,
      sizeBytes: version.sizeBytes,
      uploadedAt: version.uploadedAt,
      verificationStatus: version.verificationStatus
    })),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt
  };
}

/** Applicant-safe deficiency: no officer identity or internal review data. */
export function applicantDeficiencyView(item) {
  return {
    id: item.id,
    status: item.status,
    target: { ...item.target },
    reason: item.reason,
    expectedAction: item.expectedAction ?? null,
    response: item.response
      ? { note: item.response.note ?? null, documentId: item.response.documentId ?? null,
        documentVersion: item.response.documentVersion ?? null, respondedAt: item.response.respondedAt }
      : null,
    createdAt: item.createdAt,
    resolvedAt: item.resolvedAt ?? null
  };
}

export function evaluationView(evaluation) {
  if (!evaluation) return null;
  return {
    outcome: evaluation.outcome,
    inputSource: evaluation.inputSource,
    schemeVersion: evaluation.schemeVersion,
    evaluatedAt: evaluation.evaluatedAt
  };
}

export function applicationSummaryView(app) {
  return {
    id: app.id,
    schemeCode: app.schemeCode,
    cycleId: app.cycleId,
    schemeVersion: app.schemeVersion,
    status: app.status,
    revision: app.revision,
    openDeficiencies: app.deficiencies.filter((item) => item.status === 'OPEN').length,
    createdAt: app.createdAt,
    updatedAt: app.updatedAt,
    submittedAt: app.submittedAt ?? null,
    // True once the applicant asked to delete it and an officer has not answered yet.
    deletionRequested: Boolean(app.withdrawalRequest),
    deletionRequestedAt: app.withdrawalRequest?.requestedAt ?? null
  };
}

/**
 * @param {object} app stored application
 * @param {object[]} documents stored documents of the application
 * @param {{ demoLabel: string, documentRequirements: object[] }} config M2 cycle configuration
 * @param {string[]} requiredFields declared field paths needed for submission
 * @param {string[]} editableFields declared field paths the applicant may change now
 */
export function applicationDetailView(app, documents, config, requiredFields, editableFields, notRequiredWhen = []) {
  const byType = new Map(documents.map((doc) => [doc.type, doc]));
  const qualificationLevel = app.declaredData?.academics?.qualificationLevel;
  return {
    ...applicationSummaryView(app),
    declaredData: app.declaredData,
    evaluation: evaluationView(app.evaluation),
    documents: documents.map(documentView),
    deficiencies: app.deficiencies.map(applicantDeficiencyView),
    timeline: app.timeline.map(({ at, from, to, actorRole, revision, reason }) => ({
      at, from: from ?? null, to, actorRole, revision, ...(to === 'REJECTED' && reason ? { reason } : {})
    })),
    requirements: {
      demoLabel: config.demoLabel,
      fields: requiredFields,
      notRequiredWhen: structuredClone(notRequiredWhen),
      documents: config.documentRequirements.map(({ type, label, required }) => {
        const doc = byType.get(type);
        const current = doc?.versions.find((version) => version.version === doc.currentVersion);
        const effectiveLabel = qualificationLevel === 'UG' && type === 'MARKSHEET' && /postgraduate/i.test(label)
          ? 'Undergraduate / qualifying marksheet'
          : label;
        return {
          type, label: effectiveLabel, required,
          documentId: doc?.id ?? null,
          currentVersion: doc?.currentVersion ?? null,
          verificationStatus: current?.verificationStatus ?? null
        };
      })
    },
    editableFields
  };
}
