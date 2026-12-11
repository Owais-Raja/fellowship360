// How the applicant's profile reaches an application: it must be complete before applying, it seeds the draft,
// and officers see a snapshot frozen at submission (never bank details until approval).

import { describe, expect, it } from 'vitest';
import { as, createWorld, FILES, NFST_DOCUMENTS, USERS } from './helpers.js';

const officer = { id: USERS.officer.id, role: 'OFFICER' };
const REQUIRED = {
  personal: { dateOfBirth: '1998-01-20', gender: 'FEMALE', guardianName: 'Synthetic Guardian' },
  community: { category: 'ST', tribe: 'Synthetic Tribe', familyIncome: 120000 },
  address: { state: 'Odisha', district: 'Koraput', village: 'Synthetic Village', pin: '764001', line: 'Ward 3' },
  education: { qualification: 'PG', institution: 'Synthetic University', percentage: 78 }
};
const BANK = { accountHolder: 'Synthetic Applicant B', accountNumber: '123456789012', ifsc: 'SBIN0001234' };

function worldWithProfile(profile) {
  const accounts = { 'user-b': { _id: 'user-b', name: 'Synthetic Applicant B', email: 'applicant.b@example.test', phone: '9876543210', profile } };
  const world = createWorld({ loadProfile: async (id) => accounts[id] ?? null });
  return { ...world, accounts, client: as(world.app, 'b') };
}
const start = (client) => client.post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' });

async function submittedCase(world) {
  const created = (await start(world.client).expect(201)).body.data;
  for (const type of NFST_DOCUMENTS) {
    await world.client.upload(`/applications/${created.id}/documents`, { documentType: type, file: FILES.png(type) }).expect(201);
  }
  const current = (await world.client.get(`/applications/${created.id}`).expect(200)).body.data;
  const saved = (await world.client.patch(`/applications/${created.id}`, {
    expectedRevision: current.revision,
    declaredData: { academics: { pgPercent: 78 }, admission: { programLevel: 'PHD', mode: 'FULL_TIME' } }
  }).expect(200)).body.data;
  const submitted = (await world.client.post(`/applications/${created.id}/submit`, { expectedRevision: saved.revision }).expect(200)).body.data;
  return { id: created.id, revision: submitted.revision };
}

describe('profile and applications', () => {
  it('refuses to start an application until the required profile sections are filled', async () => {
    const world = worldWithProfile({ personal: REQUIRED.personal });
    const response = await start(world.client).expect(409);
    expect(response.body.error.code).toBe('PROFILE_INCOMPLETE');
    expect(response.body.error.message).toMatch(/profile/i);
    expect((await world.client.get('/applications/my').expect(200)).body.data).toEqual([]);
  });

  it('seeds the new draft with category, date of birth, income and qualification from the profile', async () => {
    const world = worldWithProfile(REQUIRED);
    const draft = (await start(world.client).expect(201)).body.data;
    expect(draft.declaredData.profile).toEqual({ category: 'ST', dateOfBirth: '1998-01-20', familyIncome: 120000 });
    expect(draft.declaredData.academics).toEqual({ qualificationLevel: 'PG' });
  });

  it('shows officers a submitted-time snapshot without bank details', async () => {
    const world = worldWithProfile({ ...REQUIRED, bank: BANK });
    const { id } = await submittedCase(world);
    const record = await world.applications.reviewPorts.getCase(id);
    expect(record.application.applicantProfile.contact).toEqual({ name: 'Synthetic Applicant B', email: 'applicant.b@example.test', phone: '9876543210' });
    expect(record.application.applicantProfile.address.pin).toBe('764001');
    expect(JSON.stringify(record)).not.toContain('123456789012');
    expect(record.application.bank).toBeNull();
  });

  it('keeps the snapshot when the applicant edits the profile afterwards', async () => {
    const world = worldWithProfile(REQUIRED);
    const { id } = await submittedCase(world);
    world.accounts['user-b'].profile = { ...REQUIRED, address: { ...REQUIRED.address, pin: '110001' } };
    const record = await world.applications.reviewPorts.getCase(id);
    expect(record.application.applicantProfile.address.pin).toBe('764001');
  });

  it('adds the current bank details only once the case is approved', async () => {
    const world = worldWithProfile({ ...REQUIRED, bank: BANK });
    const { id, revision } = await submittedCase(world);
    const ports = world.applications.reviewPorts;
    const review = await ports.transitionApplication({ applicationId: id, expectedRevision: revision, to: 'UNDER_REVIEW', actor: officer });
    world.accounts['user-b'].profile = { ...world.accounts['user-b'].profile, bank: { ...BANK, accountNumber: '999988887777' } };
    await ports.transitionApplication({ applicationId: id, expectedRevision: review.application.revision, to: 'APPROVED', actor: officer });
    const record = await ports.getCase(id);
    expect(record.application.bank).toEqual({ ...BANK, accountNumber: '999988887777' });
  });

  it('still lets deployments without a profile port start applications', async () => {
    const world = createWorld();
    const created = await as(world.app, 'a').post('/applications', { schemeCode: 'NFST', cycleId: 'NFST-2026-27' });
    expect(created.status).toBe(201);
  });
});
