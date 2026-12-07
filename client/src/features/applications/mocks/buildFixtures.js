// Builds the client's application fixtures by running the real M3 server code
// (router, service, M2 demo schemes) through the demo scenarios. Node only:
// used by tests/mocks.contract.test.js, which fails if applicationFixtures.json
// drifts from what the server returns. Never bundled into the app.
//
// Regenerate: node client/src/features/applications/mocks/writeFixtures.mjs

import { as, completeNfstDraft, createWorld, FILES } from '../../../../../server/src/modules/applications/tests/helpers.js';

const REQUEST_ID = 'mock-request-id';

/** Deterministic, readable IDs in creation order (the server normally uses random hex). */
function sequentialIds() {
  let counter = 0;
  return () => `0000000000000000000000${String((counter += 1)).padStart(2, '0')}`;
}

const body = (res) => ({ ...res.body, meta: { requestId: REQUEST_ID } });

export async function buildApplicationFixtures() {
  const world = createWorld({ newId: sequentialIds() });
  const applicant = as(world.app, 'b');
  const officer = { id: 'officer-1', role: 'OFFICER' };

  const createdNos = await applicant.post('/applications', { schemeCode: 'NOS', cycleId: 'NOS-2026-27' });
  const duplicate = await applicant.post('/applications', { schemeCode: 'NOS', cycleId: 'NOS-2026-27' });
  const submitMissing = await applicant.post(`/applications/${createdNos.body.data.id}/submit`, { expectedRevision: 1 });

  const draft = await completeNfstDraft(applicant);
  const stale = await applicant.patch(`/applications/${draft.id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } });
  const draftComplete = await applicant.get(`/applications/${draft.id}`);
  const submitted = await applicant.post(`/applications/${draft.id}/submit`, { expectedRevision: draft.revision });

  const ports = world.applications.reviewPorts;
  let review = await ports.transitionApplication({ applicationId: draft.id, expectedRevision: submitted.body.data.revision, to: 'UNDER_REVIEW', actor: officer });
  review = await ports.transitionApplication({
    applicationId: draft.id, expectedRevision: review.application.revision, to: 'NEEDS_CORRECTION', actor: officer,
    deficiencies: [{
      target: { field: 'academics.pgPercent', documentId: draft.documents.MARKSHEET, documentVersion: 1 },
      reason: 'The declared percentage differs from the marksheet.',
      expectedAction: 'Upload a clear marksheet and confirm the percentage.'
    }]
  });
  const needsCorrection = await applicant.get(`/applications/${draft.id}`);
  const correctionUpload = await applicant.upload(`/applications/${draft.id}/documents`, {
    documentType: 'MARKSHEET', targetDeficiencyId: review.deficiencies[0].id, file: FILES.png('synthetic marksheet v2')
  });
  const responded = await applicant.get(`/applications/${draft.id}`);
  const myList = await applicant.get('/applications/my');

  return {
    'POST /applications': { response201: body(createdNos), response409: body(duplicate) },
    'GET /applications/my': { response200: body(myList) },
    'GET /applications/:id': {
      draftComplete: body(draftComplete),
      submitted: body(submitted),
      needsCorrection: body(needsCorrection),
      responded: body(responded)
    },
    'PATCH /applications/:id': { response409Stale: body(stale) },
    'POST /applications/:id/submit': { response400Missing: body(submitMissing), response200: body(submitted) },
    'POST /applications/:id/documents': { response201Correction: body(correctionUpload) }
  };
}
