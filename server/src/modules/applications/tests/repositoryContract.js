// Behaviour every applications repository must have (memory and Mongoose).
// Not a test file itself: repository.*.test.js files call defineRepositoryContract.

import { expect, it } from 'vitest';

const at = (minute) => new Date(Date.UTC(2026, 11, 6, 10, minute));

export const sampleApplication = (overrides = {}) => ({
  id: 'app0000000000000000000001', ownerId: 'user-a', schemeCode: 'NFST', cycleId: 'NFST-2026-27',
  schemeVersion: 'demo-v1', configHash: `sha256:${'a'.repeat(64)}`, status: 'DRAFT', revision: 1,
  declaredData: { profile: {}, academics: {}, admission: {} }, evaluation: null, deficiencies: [],
  timeline: [{ at: at(0), from: null, to: 'DRAFT', actorRole: 'APPLICANT', revision: 1 }],
  submittedAt: null, createdAt: at(0), updatedAt: at(0), ...overrides
});

export const sampleDocument = (overrides = {}) => ({
  id: 'doc0000000000000000000001', applicationId: 'app0000000000000000000001', ownerId: 'user-a', type: 'MARKSHEET',
  currentVersion: 1,
  versions: [{ version: 1, storageKey: 'app0000000000000000000001/00000000-0000-4000-8000-000000000001.png', mediaType: 'image/png',
    sizeBytes: 10, uploadedAt: at(1), uploadedBy: 'user-a', verificationStatus: 'PENDING_REVIEW' }],
  createdAt: at(1), updatedAt: at(1), ...overrides
});

/**
 * @param {() => Promise<object>} createEmptyRepository returns a fresh, empty repository per test
 */
export function defineRepositoryContract(createEmptyRepository) {
  it('round-trips applications and ignores non-string lookups', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    expect(await repo.findApplication('app0000000000000000000001')).toEqual(sampleApplication());
    expect(await repo.findApplicationForOwner({ ownerId: 'user-a', schemeCode: 'NFST', cycleId: 'NFST-2026-27' })).toMatchObject({ id: 'app0000000000000000000001' });
    expect(await repo.findApplication('missing')).toBeNull();
    expect(await repo.findApplication({ $ne: null })).toBeNull();
    expect(await repo.findApplicationForOwner({ ownerId: { $ne: null }, schemeCode: 'NFST', cycleId: 'NFST-2026-27' })).toBeNull();
    expect(await repo.findDocument({ $ne: null })).toBeNull();
  });

  it('allows one application per owner, scheme and cycle', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    await expect(repo.createApplication(sampleApplication({ id: 'app0000000000000000000002' })))
      .rejects.toMatchObject({ statusCode: 409, code: 'CONFLICT' });
    await repo.createApplication(sampleApplication({ id: 'app0000000000000000000003', ownerId: 'user-b' }));
    await repo.createApplication(sampleApplication({ id: 'app0000000000000000000004', schemeCode: 'NOS', cycleId: 'NOS-2026-27' }));
    expect((await repo.listApplicationsByOwner('user-a')).map((app) => app.id).sort())
      .toEqual(['app0000000000000000000001', 'app0000000000000000000004']);
  });

  it('saves only when the revision still matches and never changes fixed fields', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    const next = sampleApplication({ revision: 2, status: 'SUBMITTED', ownerId: 'user-x', schemeVersion: 'demo-v9', updatedAt: at(5),
      declaredData: { profile: { category: 'ST' }, academics: {}, admission: {} } });
    expect(await repo.updateApplication(next, { expectedRevision: 3 })).toBeNull();
    const saved = await repo.updateApplication(next, { expectedRevision: 1 });
    expect(saved).toMatchObject({ revision: 2, status: 'SUBMITTED', ownerId: 'user-a', schemeVersion: 'demo-v1', declaredData: { profile: { category: 'ST' } } });
    expect(await repo.updateApplication({ ...next, revision: 3 }, { expectedRevision: 1 })).toBeNull();
  });

  it('keeps the profile snapshot taken at submission', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    const profileSnapshot = { capturedAt: at(5), contact: { name: 'Synthetic', phone: '9876543210' }, address: { pin: '764001' } };
    await repo.updateApplication(sampleApplication({ revision: 2, status: 'SUBMITTED', updatedAt: at(5), profileSnapshot }), { expectedRevision: 1 });
    expect(await repo.findApplication('app0000000000000000000001')).toMatchObject({ profileSnapshot });
  });

  it('stores documents with one stable ID per type and version-checked updates', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    await repo.createDocument(sampleDocument());
    await expect(repo.createDocument(sampleDocument({ id: 'doc0000000000000000000002' }))).rejects.toMatchObject({ statusCode: 409 });
    expect(await repo.findDocumentByType('app0000000000000000000001', 'MARKSHEET')).toEqual(sampleDocument());
    const v2 = { version: 2, storageKey: 'app0000000000000000000001/00000000-0000-4000-8000-000000000002.png', mediaType: 'image/png',
      sizeBytes: 12, uploadedAt: at(3), uploadedBy: 'user-a', verificationStatus: 'PENDING_REVIEW' };
    const next = { ...sampleDocument(), currentVersion: 2, versions: [...sampleDocument().versions, v2], updatedAt: at(3) };
    expect(await repo.updateDocument(next, { expectedVersion: 2 })).toBeNull();
    expect((await repo.updateDocument(next, { expectedVersion: 1 })).versions.map((entry) => entry.version)).toEqual([1, 2]);
    expect(await repo.listDocuments('app0000000000000000000001')).toHaveLength(1);
  });

  it('finds an application by deficiency and filters case lists', async () => {
    const repo = await createEmptyRepository();
    const deficiency = { id: 'def0000000000000000000001', status: 'OPEN', target: { field: 'academics.pgPercent' }, reason: 'Check',
      response: null, createdAt: at(2), createdBy: 'officer-1' };
    await repo.createApplication(sampleApplication({ status: 'NEEDS_CORRECTION', deficiencies: [deficiency] }));
    await repo.createApplication(sampleApplication({ id: 'app0000000000000000000002', ownerId: 'user-b' }));
    expect((await repo.findApplicationByDeficiency('def0000000000000000000001')).id).toBe('app0000000000000000000001');
    expect(await repo.findApplicationByDeficiency('def-missing')).toBeNull();
    expect((await repo.listApplications({ statuses: ['NEEDS_CORRECTION'] })).map((app) => app.id)).toEqual(['app0000000000000000000001']);
    expect(await repo.listApplications({ schemeCode: 'NOS', statuses: ['DRAFT', 'NEEDS_CORRECTION'] })).toEqual([]);
  });

  it('deletes an application only at the revision it was read, and returns the removed documents', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    await repo.createDocument(sampleDocument());
    expect(await repo.deleteApplication('app0000000000000000000001', { expectedRevision: 2 })).toBe(false);
    expect(await repo.findApplication('app0000000000000000000001')).not.toBeNull();
    const removed = await repo.deleteDocuments('app0000000000000000000001');
    expect(removed.map((doc) => doc.id)).toEqual(['doc0000000000000000000001']);
    expect(await repo.listDocuments('app0000000000000000000001')).toEqual([]);
    expect(await repo.deleteApplication('app0000000000000000000001', { expectedRevision: 1 })).toBe(true);
    expect(await repo.findApplication('app0000000000000000000001')).toBeNull();
    expect(await repo.deleteApplication('app0000000000000000000001', { expectedRevision: 1 })).toBe(false);
  });

  it('rolls back every write in a failed transaction', async () => {
    const repo = await createEmptyRepository();
    await repo.createApplication(sampleApplication());
    await expect(repo.withTransaction(async (session) => {
      await repo.createDocument(sampleDocument(), { session });
      await repo.updateApplication(sampleApplication({ revision: 2 }), { expectedRevision: 1, session });
      throw new Error('synthetic failure after writes');
    })).rejects.toThrow('synthetic failure after writes');
    expect((await repo.findApplication('app0000000000000000000001')).revision).toBe(1);
    expect(await repo.findDocument('doc0000000000000000000001')).toBeNull();
    expect(await repo.withTransaction(async () => 'committed value')).toBe('committed value');
  });
}
