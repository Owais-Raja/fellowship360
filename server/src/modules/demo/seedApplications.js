// M6 D3 — installs the synthetic demo applications, documents and files.
//
// SYNTHETIC DATA ONLY. This module only ADDS. It never deletes or overwrites a
// record, and it never resets a database (the lead alone resets integration/demo).
//
// What it guarantees (D3 brief):
//  1. Files and database records are seeded together, per application. If the
//     database write fails, the files just written are removed again.
//  2. It refuses to run unless the connected database name is on the approved
//     list AND equals the confirmed name (same policy as scripts/seed.js).
//  3. The upload folder remembers which database it was seeded for
//     (".seed-manifest.json"). Pointing it at a different database is refused,
//     so records and files can never be mismatched.
//  4. It goes through Member 2's repository, not raw collection writes, so the
//     records have exactly the shape the real application code expects.
//  5. No AI report and no OCR result is seeded. Live runs create those
//     (mock output must never appear as a live success).
import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { APPLICATION_STATUS as S, DEFICIENCY_STATUS as DEF, DOCUMENT_VERIFICATION_STATUS as V } from '../../shared/enums.js';
import { DEMO_SCENARIOS } from './scenarios.js';

/** Same policy as server/scripts/seed.js (ALLOWED_SEED_DATABASES). */
export const SEED_DATABASE_POLICY = /^tribalscholar_(dev_[a-z0-9_]+|integration|demo)$/i;
export const SEED_MANIFEST_NAME = '.seed-manifest.json';

/** What this seed deliberately does NOT install, and why. Returned to the caller. */
export const SEED_NOT_INCLUDED = Object.freeze([
  'Review notes and officer decision records: owned by M5 (officer review). Confirmed merit inputs are installed only when the review repository is passed as `reviews`.',
  'OCR extractions: run OCR on the seeded documents so the result is real, not invented.',
  'AI reports: the mock reports in client/src/features/ai/mocks are never seeded as live results.',
  'Prompt-injection marksheet image: needs a rendered image; nfst-f-injection gets a text-free placeholder for now.'
]);

export class SeedGuardError extends Error {
  constructor(message) {
    super(message);
    this.name = 'SeedGuardError';
  }
}

/** Throws unless `databaseName` is approved and exactly equals the confirmed name. */
export function assertSeedTarget({ databaseName, confirmDb }) {
  if (!databaseName || !SEED_DATABASE_POLICY.test(databaseName)) {
    throw new SeedGuardError(`Database "${databaseName || '(none)'}" does not match the tribalscholar_* seed policy.`);
  }
  if (confirmDb !== databaseName) {
    throw new SeedGuardError(`Set SEED_CONFIRM_DB=${databaseName} to confirm seeding this database.`);
  }
}

/** The manifest lives in the upload folder, which is what ties files to one database. */
export function createDiskManifest(uploadDir) {
  const file = path.join(uploadDir, SEED_MANIFEST_NAME);
  return {
    async read() {
      try {
        return JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        if (error?.code === 'ENOENT') return null;
        throw error;
      }
    },
    async write(data) {
      await mkdir(uploadDir, { recursive: true });
      const temporary = `${file}.${randomBytes(4).toString('hex')}.tmp`;
      await writeFile(temporary, `${JSON.stringify(data, null, 2)}\n`);
      await rename(temporary, file);
    }
  };
}

// ----------------------------------------------------------------- pure helpers

const HOUR = 60 * 60 * 1000;
const OFFICER_STATUSES = new Set([S.UNDER_REVIEW, S.NEEDS_CORRECTION, S.APPROVED, S.REJECTED]);

/** The shortest legal route a real application takes to reach each status. */
export const STATUS_PATHS = Object.freeze({
  [S.DRAFT]: [S.DRAFT],
  [S.SUBMITTED]: [S.DRAFT, S.SUBMITTED],
  [S.UNDER_REVIEW]: [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW],
  [S.NEEDS_CORRECTION]: [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW, S.NEEDS_CORRECTION],
  [S.RESUBMITTED]: [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW, S.NEEDS_CORRECTION, S.RESUBMITTED],
  [S.APPROVED]: [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW, S.APPROVED],
  [S.REJECTED]: [S.DRAFT, S.SUBMITTED, S.UNDER_REVIEW, S.REJECTED]
});

/** { 'academics.pgPercent': 74 } -> { academics: { pgPercent: 74 } } (Member 2's declaredData shape). */
export function toDeclaredData(flat) {
  const nested = { profile: {}, academics: {}, admission: {} };
  for (const [dotted, value] of Object.entries(flat)) {
    const [group, key] = dotted.split('.');
    nested[group] ??= {};
    nested[group][key] = value;
  }
  return nested;
}

const FIELD_WORDS = { 'academics.pgPercent': 'postgraduate percentage', 'academics.qualifyingPercent': 'qualifying percentage' };

function deficiencyText(target) {
  const subject = FIELD_WORDS[target.field] ?? target.field ?? 'document';
  return {
    reason: `The declared ${subject} could not be matched with the ${target.documentType ? 'uploaded document' : 'application'}.`,
    expectedAction: 'Correct the declared value, or upload a clearer or corrected document.'
  };
}

// ----------------------------------------------------------------- the seed

/**
 * @param {object} deps
 * @param {string} deps.databaseName  name of the database the repository writes to
 * @param {string} deps.confirmDb     value of SEED_CONFIRM_DB; must equal databaseName
 * @param {object} deps.repository    Member 2's applications repository
 * @param {object} deps.storage       Member 2's storage ({ save, remove }), rooted at the upload folder
 * @param {object} deps.schemes       schemes service (getCycleConfiguration, evaluateForCycle)
 * @param {object} deps.users         { applicantId(email) -> id, officerId() -> id }
 * @param {object} deps.files         from loadSyntheticFiles()
 * @param {object} deps.manifest      { read(), write(data) }, usually createDiskManifest(uploadDir)
 * @param {object} [deps.reviews]     Member 4's review repository ({ save }). When given, the officer-confirmed merit
 *                                    inputs of each scenario are installed too; without it they are reported in notIncluded
 * @param {Array}  [deps.scenarios]
 * @param {() => Date} [deps.now]
 * @param {() => string} [deps.newId]
 * @param {(line: string) => void} [deps.log]
 */
export async function seedDemoApplications({
  databaseName, confirmDb, repository, storage, schemes, users, files, manifest, reviews = null,
  scenarios = DEMO_SCENARIOS, now = () => new Date(), newId = () => randomBytes(12).toString('hex'), log = () => {}
}) {
  assertSeedTarget({ databaseName, confirmDb });
  const existing = await manifest.read();
  if (existing && existing.databaseName !== databaseName) {
    throw new SeedGuardError(
      `This upload folder was seeded for database "${existing.databaseName}", not "${databaseName}". Use a separate upload folder per database.`
    );
  }

  const officerId = await users.officerId();
  const created = [];
  const skipped = [];
  let documentCount = 0;
  let fileCount = 0;

  for (const scenario of scenarios) {
    const ownerId = await users.applicantId(scenario.applicant);
    if (await repository.findApplicationForOwner({ ownerId, schemeCode: scenario.schemeCode, cycleId: scenario.cycleId })) {
      skipped.push(scenario.id);
      log(`[seed] ${scenario.id}: already present, left unchanged`);
      continue;
    }

    const savedKeys = [];
    try {
      const built = await buildScenario({ scenario, ownerId, officerId, schemes, files, storage, savedKeys, now, newId });
      await repository.withTransaction(async (session) => {
        await repository.createApplication(built.application, { session });
        for (const document of built.documents) await repository.createDocument(document, { session });
        const review = reviews ? toReviewRecord({ scenario, built, officerId }) : null;
        if (review) await reviews.save(review, { session });
      });
      created.push(scenario.id);
      documentCount += built.documents.length;
      fileCount += savedKeys.length;
      log(`[seed] ${scenario.id}: ${built.application.status}, ${built.documents.length} documents, ${savedKeys.length} files`);
    } catch (error) {
      // Records and files are installed together or not at all.
      await Promise.all(savedKeys.map((key) => storage.remove(key).catch(() => {})));
      throw error;
    }
  }

  await manifest.write({
    databaseName,
    seededAt: now().toISOString(),
    scenarioIds: [...new Set([...(existing?.scenarioIds ?? []), ...created, ...skipped])]
  });
  return { databaseName, created, skipped, documents: documentCount, files: fileCount, notIncluded: SEED_NOT_INCLUDED };
}

/**
 * The officer-confirmed ranking inputs of one scenario, in Member 4's review record shape.
 * Each input points at the CURRENT, officer-verified version of its source document, which is
 * what the merit preview requires; a scenario without confirmed inputs gets no review record.
 */
export function toReviewRecord({ scenario, built, officerId }) {
  if (!scenario.confirmedInputs?.length) return null;
  const at = built.application.updatedAt.toISOString();
  return {
    applicationId: built.application.id,
    confirmedInputs: scenario.confirmedInputs.map((input) => {
      const document = built.documents.find((item) => item.type === input.sourceDocumentType);
      if (!document) throw new Error(`Scenario ${scenario.id}: no ${input.sourceDocumentType} document to confirm ${input.field} from`);
      return {
        field: input.field,
        value: input.value,
        sourceDocumentId: document.id,
        sourceDocumentVersion: document.currentVersion,
        ocrOverrideReason: null,
        confirmed: { actorId: officerId, at }
      };
    }),
    eligibility: null,
    verifications: [],
    resolutions: [],
    decisions: [],
    reviewNotes: [],
    updatedAt: built.application.updatedAt
  };
}

async function buildScenario({ scenario, ownerId, officerId, schemes, files, storage, savedKeys, now, newId }) {
  const route = STATUS_PATHS[scenario.status];
  if (!route) throw new Error(`Scenario ${scenario.id} has an unsupported status ${scenario.status}`);
  const config = await schemes.getCycleConfiguration(scenario.cycleId);
  if (config.schemeCode !== scenario.schemeCode) throw new Error(`Scenario ${scenario.id}: cycle ${scenario.cycleId} is not a ${scenario.schemeCode} cycle`);

  const revision = Math.max(route.length, scenario.revision ?? 0);
  const endAt = scenario.updatedAt ? new Date(scenario.updatedAt) : now();
  const timeAt = (index) => new Date(endAt.getTime() - (route.length - 1 - index) * 2 * HOUR);
  const timeOf = (status) => timeAt(route.lastIndexOf(status));
  const applicationId = newId();

  const timeline = route.map((to, index) => ({
    at: timeAt(index),
    from: index === 0 ? null : route[index - 1],
    to,
    actorRole: OFFICER_STATUSES.has(to) ? 'OFFICER' : 'APPLICANT',
    revision: index === route.length - 1 ? revision : index + 1
  }));

  // Documents: every version gets its own file, and nothing is inherited between versions.
  const documents = [];
  const documentIds = {};
  const reviewedAt = route.includes(S.UNDER_REVIEW) ? new Date(timeOf(S.UNDER_REVIEW).getTime() + HOUR / 4) : null;
  const correctionAt = route.includes(S.NEEDS_CORRECTION) ? timeOf(S.NEEDS_CORRECTION) : null;
  const deficiencyIds = scenario.deficiencies.map(() => newId());

  for (const spec of scenario.documents) {
    const documentId = newId();
    documentIds[spec.type] = documentId;
    const versionSpecs = [...(spec.history ?? []), { version: spec.currentVersion, verificationStatus: spec.verificationStatus, ocrFixture: spec.ocrFixture }];
    const versions = [];
    const targetIndex = scenario.deficiencies.findIndex((d) => d.target.documentType === spec.type);
    for (const versionSpec of versionSpecs) {
      const file = files.fileFor({ type: spec.type, ocrFixture: versionSpec.ocrFixture });
      const storageKey = await storage.save({ applicationId, buffer: file.buffer, extension: file.extension });
      savedKeys.push(storageKey);
      const reviewed = versionSpec.verificationStatus !== V.PENDING_REVIEW;
      const replacesFirst = versionSpec.version > 1;
      versions.push({
        version: versionSpec.version,
        storageKey,
        mediaType: file.mediaType,
        sizeBytes: file.buffer.length,
        uploadedAt: replacesFirst ? new Date((correctionAt ?? endAt).getTime() + HOUR) : new Date(timeAt(0).getTime() + HOUR / 6),
        uploadedBy: ownerId,
        verificationStatus: versionSpec.verificationStatus,
        ...(reviewed && reviewedAt ? { verifiedAt: reviewedAt, verifiedBy: officerId } : {}),
        // A replacement answers the first deficiency that targets this document.
        ...(replacesFirst && targetIndex >= 0 ? { targetDeficiencyId: deficiencyIds[targetIndex] } : {})
      });
    }
    const first = versions[0].uploadedAt;
    documents.push({
      id: documentId, applicationId, ownerId, type: spec.type, currentVersion: spec.currentVersion, versions,
      createdAt: first, updatedAt: versions.at(-1).uploadedAt
    });
  }

  const deficiencies = scenario.deficiencies.map((spec, index) => {
    const documentId = spec.target.documentType ? documentIds[spec.target.documentType] : undefined;
    const current = documents.find((document) => document.id === documentId);
    const { reason, expectedAction } = deficiencyText(spec.target);
    const responded = spec.status !== DEF.OPEN;
    return {
      id: deficiencyIds[index],
      status: spec.status,
      target: {
        ...(spec.target.field ? { field: spec.target.field } : {}),
        ...(documentId ? { documentId, documentVersion: spec.target.documentVersion } : {})
      },
      reason,
      expectedAction,
      ...(documentId ? { sourceDocumentVersion: spec.target.documentVersion } : {}),
      response: responded
        ? { note: 'Synthetic response.', ...(current ? { documentId, documentVersion: current.currentVersion } : {}), respondedAt: route.includes(S.RESUBMITTED) ? timeOf(S.RESUBMITTED) : endAt, revision }
        : null,
      createdAt: correctionAt ?? endAt,
      createdBy: officerId,
      ...(spec.status === DEF.RESOLVED ? { resolvedAt: endAt, resolvedBy: officerId } : {})
    };
  });

  const declaredData = toDeclaredData(scenario.declared);
  const evaluation = scenario.status === S.DRAFT ? null : structuredClone(await schemes.evaluateForCycle({
    cycleId: scenario.cycleId, schemeVersion: config.schemeVersion, inputs: structuredClone(declaredData), inputSource: 'DECLARED'
  }));

  return {
    application: {
      id: applicationId, ownerId, schemeCode: config.schemeCode, cycleId: config.cycleId,
      schemeVersion: config.schemeVersion, configHash: config.configHash, status: scenario.status, revision,
      declaredData, evaluation, deficiencies, timeline,
      submittedAt: route.includes(S.SUBMITTED) ? timeOf(S.SUBMITTED) : null,
      createdAt: timeAt(0), updatedAt: endAt
    },
    documents
  };
}
