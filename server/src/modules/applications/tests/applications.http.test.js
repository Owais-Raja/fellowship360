// M3 HTTP behaviour against the real router, service, M2 fixture schemes and the
// shared error envelope. Synthetic users and files only.

import { describe, expect, it } from 'vitest';
import { as, completeNfstDraft, createWorld, FILES, NFST_DECLARED } from './helpers.js';

const create = (client, schemeCode = 'NFST', cycleId = `${schemeCode}-2026-27`) => client.post('/applications', { schemeCode, cycleId });
const STORAGE_KEY = /^[0-9a-f]{24}\/[0-9a-f-]{36}\.(png|jpg|pdf)$/;

describe('create and list applications', () => {
  it('creates a DRAFT at revision 1 with the cycle\'s recorded scheme version and requirements', async () => {
    const { app, auditEvents } = createWorld();
    const res = await create(as(app, 'a')).expect(201);
    expect(res.headers['cache-control']).toBe('no-store');
    expect(res.body.meta.requestId).toBe(res.headers['x-request-id']);
    expect(res.body.data).toMatchObject({
      schemeCode: 'NFST', cycleId: 'NFST-2026-27', schemeVersion: 'demo-v1', status: 'DRAFT', revision: 1,
      declaredData: { profile: {}, academics: {}, admission: {} }, documents: [], deficiencies: [],
      timeline: [{ from: null, to: 'DRAFT', actorRole: 'APPLICANT', revision: 1 }]
    });
    expect(res.body.data.requirements.demoLabel).toBe('Demo configuration — official notification prevails.');
    expect(res.body.data.requirements.fields).toEqual(expect.arrayContaining(['profile.category', 'academics.qualificationLevel', 'admission.mode', 'academics.pgPercent']));
    expect(res.body.data.requirements.documents.map((d) => d.type)).toEqual(['PHOTO', 'DOB_PROOF', 'CATEGORY_CERTIFICATE', 'MARKSHEET', 'ADMISSION_LETTER']);
    expect(res.body.data).not.toHaveProperty('ownerId');
    expect(auditEvents).toEqual([expect.objectContaining({ actorId: 'user-a', entityType: 'APPLICATION', action: 'DRAFT_SAVED',
      changedFields: ['status'], reasonCode: 'APPLICANT_EDIT', revision: 1, requestId: res.headers['x-request-id'] })]);
  });

  it('derives NOS required fields from its own rules, including date of birth for the age rule', async () => {
    const { app } = createWorld();
    const res = await create(as(app, 'a'), 'NOS').expect(201);
    expect(res.body.data.requirements.fields).toEqual(expect.arrayContaining([
      'profile.category', 'profile.familyIncome', 'academics.qualifyingPercent', 'admission.programLevel', 'profile.dateOfBirth', 'admission.institutionQsRank'
    ]));
    expect(res.body.data.requirements.fields).not.toContain('derived.ageYears');
  });

  it('allows one application per applicant, scheme and cycle', async () => {
    const { app, auditEvents } = createWorld();
    await create(as(app, 'a')).expect(201);
    const duplicate = await create(as(app, 'a')).expect(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
    await create(as(app, 'b')).expect(201);
    await create(as(app, 'a'), 'NOS').expect(201);
    expect(auditEvents).toHaveLength(3);
  });

  it('rejects unknown, mismatched and closed cycles, officers and extra fields', async () => {
    const { app, schemeRepository } = createWorld();
    const client = as(app, 'a');
    expect((await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-1999' }).expect(404)).body.error.code).toBe('CYCLE_NOT_FOUND');
    expect((await client.post('/applications', { schemeCode: 'NOS', cycleId: 'NFST-2026-27' }).expect(400)).body.error.fields.cycleId).toBeTruthy();
    expect((await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27', status: 'APPROVED' }).expect(400)).body.error.code).toBe('VALIDATION_ERROR');
    await client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27', ownerId: 'user-b' }).expect(400);
    await client.post('/applications', { schemeCode: 'NFST' }).expect(400);
    await create(as(app, 'officer')).expect(403);
    await create(as(app)).expect(401);
    await schemeRepository.setCycleStatus('NOS-2026-27', 'CLOSED');
    await create(client, 'NOS').expect(409);
  });

  it('lists only the caller\'s own applications', async () => {
    const { app } = createWorld();
    const mine = (await create(as(app, 'a')).expect(201)).body.data.id;
    await create(as(app, 'b')).expect(201);
    const list = (await as(app, 'a').get('/applications/my').expect(200)).body.data;
    expect(list).toEqual([expect.objectContaining({ id: mine, status: 'DRAFT', revision: 1, openDeficiencies: 0 })]);
    await as(app, 'officer').get('/applications/my').expect(403);
    await as(app).get('/applications/my').expect(401);
  });
});

describe('read and save drafts', () => {
  it('denies other applicants and officers on applicant routes', async () => {
    const { app } = createWorld();
    const id = (await create(as(app, 'a'))).body.data.id;
    await as(app, 'b').get(`/applications/${id}`).expect(403);
    await as(app, 'b').patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } }).expect(403);
    await as(app, 'b').post(`/applications/${id}/submit`, { expectedRevision: 1 }).expect(403);
    await as(app, 'b').upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png() }).expect(403);
    await as(app, 'officer').get(`/applications/${id}`).expect(403);
    await as(app, 'a').get('/applications/aaaaaaaaaaaaaaaaaaaaaaaa').expect(404);
    await as(app, 'a').get('/applications/bad$id').expect(404);
    expect((await as(app, 'a').get(`/applications/${id}`)).body.data.revision).toBe(1);
  });

  it('saves declared data, increments revision, merges sections and clears with null', async () => {
    const { app, auditEvents } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    const first = (await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: NFST_DECLARED }).expect(200)).body.data;
    expect(first.revision).toBe(2);
    expect(first.declaredData).toEqual(NFST_DECLARED);
    const second = (await client.patch(`/applications/${id}`, { expectedRevision: 2, declaredData: { academics: { pgPercent: 80 }, profile: { dateOfBirth: null } } }).expect(200)).body.data;
    expect(second.revision).toBe(3);
    expect(second.declaredData.academics).toEqual({ qualificationLevel: 'PG', pgPercent: 80 });
    expect(second.declaredData.profile).toEqual({ category: 'ST' });
    const saves = auditEvents.filter((event) => event.action === 'DRAFT_SAVED' && event.revision > 1);
    expect(saves).toHaveLength(2);
    expect(JSON.stringify(auditEvents)).not.toMatch(/pgPercent|"78"|:78\b|:80\b|1998-01-20|PHD|FULL_TIME/);
  });

  it('returns the same revision for a save that changes nothing', async () => {
    const { app, auditEvents } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } }).expect(200);
    const again = await client.patch(`/applications/${id}`, { expectedRevision: 2, declaredData: { profile: { category: 'ST' } } }).expect(200);
    expect(again.body.data.revision).toBe(2);
    expect(auditEvents).toHaveLength(2);
  });

  it('rejects stale revisions with 409', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } }).expect(200);
    const stale = await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'PVTG' } } }).expect(409);
    expect(stale.body.error.code).toBe('CONFLICT');
    expect((await client.get(`/applications/${id}`)).body.data.declaredData.profile.category).toBe('ST');
  });

  it('rejects protected keys, derived values, unknown fields and wrong types', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    const bad = [
      { expectedRevision: 1, status: 'APPROVED' },
      { expectedRevision: 1, revision: 9, declaredData: {} },
      { expectedRevision: 1, ownerId: 'user-b', declaredData: {} },
      { expectedRevision: 1, declaredData: { derived: { ageYears: 20 } } },
      { expectedRevision: 1, declaredData: { profile: { secret: 'x' } } },
      { expectedRevision: 1, declaredData: { academics: { pgPercent: '78' } } },
      { expectedRevision: 1, declaredData: { academics: { pgPercent: 101 } } },
      { expectedRevision: 1, declaredData: { profile: { dateOfBirth: '2001-02-30' } } },
      { expectedRevision: 1, declaredData: { admission: { mode: 'REMOTE' } } },
      { expectedRevision: 1, deficiencyResponses: [{ deficiencyId: 'def-1', responseNote: 'done' }] },
      { declaredData: { profile: { category: 'ST' } } },
      { expectedRevision: 1 }
    ];
    for (const body of bad) {
      const res = await client.patch(`/applications/${id}`, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
    }
    const { body } = await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { academics: { pgPercent: '78' } } });
    expect(body.error.fields['declaredData.academics.pgPercent']).toBeTruthy();
    expect((await client.get(`/applications/${id}`)).body.data.revision).toBe(1);
  });
});

describe('document uploads and content', () => {
  it('creates version 1, then a replacement as version 2 with the same ID and kept history', async () => {
    const { app, storage, auditEvents } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    const first = (await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.png('marks 72') }).expect(201)).body.data;
    expect(first.application).toEqual({ id, status: 'DRAFT', revision: 2 });
    expect(first.document).toMatchObject({ type: 'MARKSHEET', currentVersion: 1,
      versions: [{ version: 1, isCurrent: true, mediaType: 'image/png', verificationStatus: 'PENDING_REVIEW' }] });
    const second = (await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.pdf('marks 78'), filename: 'marks.pdf', contentType: 'application/pdf' }).expect(201)).body.data;
    expect(second.document.id).toBe(first.document.id);
    expect(second.document.currentVersion).toBe(2);
    expect(second.document.versions.map(({ version, isCurrent, mediaType }) => [version, isCurrent, mediaType]))
      .toEqual([[1, false, 'image/png'], [2, true, 'application/pdf']]);
    expect(second.application.revision).toBe(3);
    expect(JSON.stringify(second)).not.toMatch(/storageKey|uploads/);
    expect([...storage.files.keys()].every((key) => STORAGE_KEY.test(key))).toBe(true);
    expect(storage.files.size).toBe(2);
    expect(auditEvents.filter((event) => event.action === 'DOCUMENT_UPLOADED').map((event) => event.documentVersion)).toEqual([1, 2]);
  });

  it('checks real file bytes, not the name or browser Content-Type', async () => {
    const { app, storage } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    const exe = await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.exe(), filename: 'photo.png', contentType: 'image/png' }).expect(400);
    expect(exe.body.error.fields.file).toMatch(/JPG, PNG and PDF/);
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.html(), filename: 'photo.jpg', contentType: 'image/jpeg' }).expect(400);
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.jpg(), filename: 'scan.bin', contentType: 'application/octet-stream' }).expect(201);
    expect(storage.files.size).toBe(1);
  });

  it('ignores the client file name, so path traversal cannot pick a storage location', async () => {
    const { app, storage } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png(), filename: '../../etc/passwd.png' }).expect(201);
    const [key] = storage.files.keys();
    expect(key).toMatch(STORAGE_KEY);
    expect(key.startsWith(`${id}/`)).toBe(true);
  });

  it('rejects missing files, unknown or unrequested types, deficiency targets in a draft and oversized files', async () => {
    const { app, storage } = createWorld({ maxUploadBytes: 1024 });
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    expect((await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO' }).expect(400)).body.error.fields.file).toBeTruthy();
    await client.upload(`/applications/${id}/documents`, { documentType: 'PASSPORT', file: FILES.png() }).expect(400);
    await client.upload(`/applications/${id}/documents`, { file: FILES.png() }).expect(400);
    const notRequested = await client.upload(`/applications/${id}/documents`, { documentType: 'INCOME_CERTIFICATE', file: FILES.png() }).expect(400);
    expect(notRequested.body.error.fields.documentType).toBeTruthy();
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', targetDeficiencyId: 'def-1', file: FILES.png() }).expect(400);
    const large = await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png('x'.repeat(2048)) }).expect(413);
    expect(large.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    expect(storage.files.size).toBe(0);
    expect((await client.get(`/applications/${id}`)).body.data.revision).toBe(1);
  });

  it('serves exact versions to the owner, and to reviewers only once submitted, never publicly', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, documents } = await completeNfstDraft(client);
    const docId = documents.MARKSHEET;
    const replaced = await client.upload(`/applications/${id}/documents`, { documentType: 'MARKSHEET', file: FILES.png('marks 78') }).expect(201);

    // A draft stays private to its owner, like getCase/listCases for reviewers.
    await as(app, 'officer').get(`/documents/${docId}/content`).expect(404);
    await as(app, 'admin').get(`/documents/${docId}/content`).expect(404);
    await client.post(`/applications/${id}/submit`, { expectedRevision: replaced.body.data.application.revision }).expect(200);

    const current = await client.get(`/documents/${docId}/content?version=2&_=1733480000`).buffer(true).expect(200);
    expect(current.headers['content-type']).toBe('image/png');
    expect(current.headers['x-document-version']).toBe('2');
    expect(current.headers['cache-control']).toBe('no-store');
    expect(current.headers['content-disposition']).toBe('inline; filename="marksheet-v2.png"');
    expect(Buffer.compare(current.body, FILES.png('marks 78'))).toBe(0);
    const old = await as(app, 'officer').get(`/documents/${docId}/content?version=1`).buffer(true).expect(200);
    expect(Buffer.compare(old.body, FILES.png('MARKSHEET v1'))).toBe(0);
    await as(app, 'admin').get(`/documents/${docId}/content`).expect(200);

    await as(app, 'b').get(`/documents/${docId}/content`).expect(403);
    await as(app).get(`/documents/${docId}/content`).expect(401);
    await client.get(`/documents/${docId}/content?version=3`).expect(404);
    await client.get(`/documents/${docId}/content?version=0`).expect(400);
    await client.get(`/documents/${docId}/content?version=abc`).expect(400);
    await client.get('/documents/aaaaaaaaaaaaaaaaaaaaaaaa/content').expect(404);
    await client.get('/uploads/anything').expect(404);
  });
});

describe('submit', () => {
  it('blocks a submission with missing fields and documents, listing each one, and writes nothing', async () => {
    const { app, auditEvents } = createWorld();
    const client = as(app, 'a');
    const id = (await create(client)).body.data.id;
    await client.patch(`/applications/${id}`, { expectedRevision: 1, declaredData: { profile: { category: 'ST' } } }).expect(200);
    const res = await client.post(`/applications/${id}/submit`, { expectedRevision: 2 }).expect(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.fields).toMatchObject({
      'declaredData.academics.qualificationLevel': expect.any(String),
      'declaredData.academics.pgPercent': expect.any(String),
      'documents.MARKSHEET': expect.any(String),
      'documents.PHOTO': expect.any(String)
    });
    expect(res.body.error.fields['declaredData.profile.category']).toBeUndefined();
    expect((await client.get(`/applications/${id}`)).body.data).toMatchObject({ status: 'DRAFT', revision: 2 });
    expect(auditEvents.some((event) => event.action === 'APPLICATION_SUBMITTED')).toBe(false);
  });

  it('submits once, records the rule result and timeline, and rejects a repeat without a second event', async () => {
    const { app, auditEvents } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client);
    const submitted = (await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(200)).body.data;
    expect(submitted).toMatchObject({ status: 'SUBMITTED', revision: revision + 1, evaluation: { outcome: 'PASS', inputSource: 'DECLARED', schemeVersion: 'demo-v1' } });
    expect(submitted.submittedAt).toBeTruthy();
    expect(submitted.timeline.at(-1)).toMatchObject({ from: 'DRAFT', to: 'SUBMITTED', actorRole: 'APPLICANT', revision: revision + 1 });
    expect(submitted.editableFields).toEqual([]);

    await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(409);
    await client.post(`/applications/${id}/submit`, { expectedRevision: revision + 1 }).expect(409);
    expect(auditEvents.filter((event) => event.action === 'APPLICATION_SUBMITTED')).toHaveLength(1);
    await client.patch(`/applications/${id}`, { expectedRevision: revision + 1, declaredData: { academics: { pgPercent: 70 } } }).expect(409);
    await client.upload(`/applications/${id}/documents`, { documentType: 'PHOTO', file: FILES.png() }).expect(409);
    await client.post(`/applications/${id}/resubmit`, { expectedRevision: revision + 1 }).expect(409);
  });

  it('rejects a stale revision on submit', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client);
    await client.post(`/applications/${id}/submit`, { expectedRevision: revision - 1 }).expect(409);
    await client.post(`/applications/${id}/submit`, {}).expect(400);
  });

  it('records FAIL eligibility for officers without blocking submission', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client, { declared: { ...NFST_DECLARED, admission: { programLevel: 'MASTERS', mode: 'PART_TIME' } } });
    const res = await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(200);
    expect(res.body.data).toMatchObject({ status: 'SUBMITTED', evaluation: { outcome: 'FAIL' } });
  });
});

describe('undergraduate applicants and the postgraduate percentage', () => {
  const undergraduate = { ...NFST_DECLARED, academics: { qualificationLevel: 'UG' } };

  it('does not require the postgraduate percentage when the highest qualification is undergraduate', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client, { declared: undergraduate });
    const detail = (await client.get(`/applications/${id}`).expect(200)).body.data;
    // The field list stays complete so the form can show the field again if the applicant switches back to postgraduate;
    // the condition tells the form and the submit check when it is not needed.
    expect(detail.requirements.fields).toContain('academics.pgPercent');
    expect(detail.requirements.notRequiredWhen).toEqual([{ field: 'academics.pgPercent', when: { field: 'academics.qualificationLevel', equals: 'UG' } }]);
    const res = await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(200);
    // Not eligible under the rules, but that is recorded for the officer, never a hard block (PROJECT-CONTEXT §5).
    expect(res.body.data).toMatchObject({ status: 'SUBMITTED', evaluation: { outcome: 'FAIL' } });
  });

  it('still requires the postgraduate percentage for a postgraduate qualification', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client, { declared: { ...NFST_DECLARED, academics: { qualificationLevel: 'PG' } } });
    expect((await client.get(`/applications/${id}`)).body.data.requirements.fields).toContain('academics.pgPercent');
    const res = await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(400);
    expect(res.body.error.fields['declaredData.academics.pgPercent']).toEqual(expect.any(String));
  });

  it('still requires the qualification level itself, and the percentage while the level is unanswered', async () => {
    const { app } = createWorld();
    const client = as(app, 'a');
    const { id, revision } = await completeNfstDraft(client, { declared: { ...NFST_DECLARED, academics: {} } });
    const res = await client.post(`/applications/${id}/submit`, { expectedRevision: revision }).expect(400);
    expect(Object.keys(res.body.error.fields)).toEqual(expect.arrayContaining(['declaredData.academics.qualificationLevel', 'declaredData.academics.pgPercent']));
  });
});
