// M3 business logic: applicant drafts, versioned documents, submit/resubmit,
// the revision-checked transition service for M5 and read-only ports for M4.
//
// Rules enforced here (PROJECT-CONTEXT §5, §7, §16):
// - One application per applicant, scheme and cycle; cycleId and schemeVersion are fixed at creation.
// - Every applicant or officer write increments `revision` and is conditional on the revision read.
// - Status moves only along ALLOWED_APPLICATION_TRANSITIONS; anything else is 409.
// - In NEEDS_CORRECTION the applicant may change only fields and documents named by open corrections.
// - A replacement creates a new document version, PENDING_REVIEW, with nothing inherited.
// - Each mutation and its audit event share one transaction; audit events carry no values.

import { randomBytes } from 'node:crypto';
import {
  ALLOWED_APPLICATION_TRANSITIONS,
  APPLICATION_STATUS,
  DEFICIENCY_STATUS,
  DOCUMENT_VERIFICATION_STATUS,
  ERROR_CODES,
  ROLES
} from '../../shared/enums.js';
import {
  AppError,
  createConflictError,
  createForbiddenError,
  createNotFoundError,
  createValidationError
} from '../../shared/errors.js';
import { assertEntityAccess } from '../auth/access.js';
import { bankOf, completeness, declaredDefaults, profileSnapshot } from '../profile/profile.js';
import { SchemeError } from '../schemes/index.js';
import { detectFileType, extensionFor } from '../documents/fileType.js';
import {
  DECLARED_FIELD_PATHS,
  DECLARED_SECTIONS,
  ID_PATTERN,
  contentQuerySchema,
  createApplicationSchema,
  deficiencyInputSchema,
  patchApplicationSchema,
  revisionSchema,
  uploadFieldsSchema
} from './applications.schemas.js';
import { DUPLICATE_APPLICATION_MESSAGE } from './applications.repository.rules.js';
import {
  applicationDetailView,
  applicationSummaryView,
  documentView
} from './applications.views.js';

const S = APPLICATION_STATUS;
const REVIEWER_ROLES = [ROLES.OFFICER, ROLES.ADMIN];
const APPLICANT_EDITABLE = [S.DRAFT, S.NEEDS_CORRECTION];
// Before an officer has opened it, the applicant may delete an application outright.
const DELETE_NOW = [S.DRAFT, S.SUBMITTED];
// Once an officer has started on it, deleting needs the officer's agreement.
const DELETE_ASKS_OFFICER = [S.UNDER_REVIEW, S.NEEDS_CORRECTION, S.RESUBMITTED];
const OFFICER_TARGETS = [S.UNDER_REVIEW, S.NEEDS_CORRECTION, S.APPROVED, S.REJECTED];
const ACTIVE_DEFICIENCY = [DEFICIENCY_STATUS.OPEN, DEFICIENCY_STATUS.RESPONDED];
const AUDIT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const STALE_MESSAGE = 'This application changed since you loaded it. Reload and try again.';

const defaultNewId = () => randomBytes(12).toString('hex');
const emptyDeclared = () => ({ profile: {}, academics: {}, admission: {} });
const unique = (values) => [...new Set(values)];
const isMissing = (value) => value === undefined || value === null || (typeof value === 'string' && value.trim() === '');

function getPath(source, path) {
  return path.split('.').reduce((value, key) => (value != null && Object.hasOwn(value, key) ? value[key] : undefined), source);
}

function setPath(target, path, value) {
  const [section, key] = path.split('.');
  target[section] ??= {};
  if (value === null) delete target[section][key];
  else target[section][key] = value;
}

/** Declared-data input as [{ path, value }] for every key the client sent. */
function flattenDeclared(declaredData = {}) {
  return DECLARED_SECTIONS.flatMap((section) => Object.entries(declaredData[section] ?? {})
    .map(([key, value]) => ({ path: `${section}.${key}`, value })));
}

function assertTransition(from, to) {
  if (!ALLOWED_APPLICATION_TRANSITIONS[from]?.includes(to)) {
    throw createConflictError(`An application cannot move from ${from} to ${to}`);
  }
}

function assertRevision(app, expectedRevision) {
  if (app.revision !== expectedRevision) throw createConflictError(STALE_MESSAGE);
}

/** M2 throws its own SchemeError, which the shared handler does not know: rethrow as AppError. */
async function fromSchemes(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SchemeError) {
      throw new AppError({ statusCode: error.status, code: error.code, message: error.message, fields: error.fields ?? null });
    }
    throw error;
  }
}

/**
 * @param {object} deps
 * @param {object} deps.repository memory or Mongoose applications repository
 * @param {object} deps.storage disk or memory document storage
 * @param {object} deps.schemes M2 schemes service (getCycleConfiguration, getRuleSources, evaluateForCycle)
 * @param {Function} deps.appendAudit shared audit writer
 * @param {number} deps.maxUploadBytes env.maxUploadBytes
 * @param {() => Date} [deps.now]
 * @param {() => string} [deps.newId]
 * @param {(userId: string) => Promise<object|null>} [deps.loadProfile] the applicant's account with profile; when given, a complete profile is required to apply
 * @param {(applicationId: string) => Promise<object[]>} [deps.loadReviewNotes] M5 internal notes for loadCase (officer AI only)
 */
export function createApplicationsService({
  repository, storage, schemes, appendAudit, maxUploadBytes,
  now = () => new Date(), newId = defaultNewId, loadReviewNotes = async () => [],
  loadProfile = null, purgeRelated = async () => {}
}) {
  for (const [name, value] of Object.entries({ repository, storage, schemes, appendAudit })) {
    if (!value) throw new TypeError(`createApplicationsService needs ${name}`);
  }
  if (!Number.isInteger(maxUploadBytes) || maxUploadBytes <= 0) throw new TypeError('createApplicationsService needs maxUploadBytes');

  const inTransaction = (session, work) => (session ? work(session) : repository.withTransaction(work));

  function audit(event, session, requestId) {
    const safeRequestId = typeof requestId === 'string' && AUDIT_ID.test(requestId) ? { requestId } : {};
    return appendAudit({ ...event, ...safeRequestId }, { session: session?.memory ? undefined : session });
  }

  const cycleConfig = (cycleId) => fromSchemes(() => schemes.getCycleConfiguration(cycleId));

  /** Declared fields the scheme's rules and merit strategy read; derived age needs the date of birth. */
  async function requiredFieldsFor(cycleId, config) {
    const sources = await fromSchemes(() => schemes.getRuleSources(cycleId));
    const paths = [
      ...sources.checks.filter((check) => check.kind === 'CONDITION').map((check) => check.field),
      ...(config.meritStrategy?.sortKeys ?? []).map((key) => key.field)
    ].map((path) => (path === 'derived.ageYears' ? 'profile.dateOfBirth' : path));
    return unique(paths).filter((path) => DECLARED_FIELD_PATHS.includes(path));
  }

  /**
   * Fields that only apply to some answers. An undergraduate has no postgraduate percentage to declare, so it is not
   * required of them. The rule check still runs on submit and records FAIL for the officer; it never blocks (PROJECT-CONTEXT §5).
   * The detail view sends these conditions so the form applies the same rule while the applicant is still typing.
   */
  const NOT_REQUIRED_WHEN = Object.freeze([
    Object.freeze({ field: 'academics.pgPercent', when: Object.freeze({ field: 'academics.qualificationLevel', equals: 'UG' }) })
  ]);
  function applicableRequiredFields(app, requiredFields) {
    const skipped = new Set(NOT_REQUIRED_WHEN.filter((rule) => getPath(app.declaredData, rule.when.field) === rule.when.equals).map((rule) => rule.field));
    return requiredFields.filter((path) => !skipped.has(path));
  }

  function editableFields(app) {
    if (app.status === S.DRAFT) return [...DECLARED_FIELD_PATHS];
    if (app.status !== S.NEEDS_CORRECTION) return [];
    return unique(app.deficiencies.filter((item) => ACTIVE_DEFICIENCY.includes(item.status) && item.target.field)
      .map((item) => item.target.field));
  }

  async function loadOwned(user, id) {
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw createNotFoundError('Application not found');
    const app = await repository.findApplication(id);
    if (!app) throw createNotFoundError('Application not found');
    assertEntityAccess({ user, ownerId: app.ownerId });
    return app;
  }

  async function save(app, next, session) {
    const saved = await repository.updateApplication(next, { expectedRevision: app.revision, session });
    if (!saved) throw createConflictError(STALE_MESSAGE);
    return saved;
  }

  // `reason` is the officer's reason for a rejection, the only decision note an applicant is shown.
  const timelineEntry = (at, from, to, actorRole, revision, reason) => ({
    at, from, to, actorRole, revision, ...(reason ? { reason } : {})
  });

  async function detail(app) {
    const [documents, config] = await Promise.all([repository.listDocuments(app.id), cycleConfig(app.cycleId)]);
    const requiredFields = await requiredFieldsFor(app.cycleId, config);
    const conditions = NOT_REQUIRED_WHEN.filter((rule) => requiredFields.includes(rule.field));
    return applicationDetailView(app, documents, config, requiredFields, editableFields(app), conditions);
  }

  async function assertComplete(app, config) {
    const fields = {};
    for (const path of applicableRequiredFields(app, await requiredFieldsFor(app.cycleId, config))) {
      if (isMissing(getPath(app.declaredData, path))) fields[`declaredData.${path}`] = 'Required before submission';
    }
    const uploaded = new Set((await repository.listDocuments(app.id)).map((doc) => doc.type));
    for (const requirement of config.documentRequirements) {
      if (requirement.required && !uploaded.has(requirement.type)) fields[`documents.${requirement.type}`] = 'Upload this document before submission';
    }
    if (Object.keys(fields).length > 0) throw createValidationError('Complete the required fields and documents before submitting', fields);
  }

  /** Records the deterministic rule result. FAIL and UNKNOWN never block submission; officers review them. */
  async function evaluateDeclared(app) {
    const result = await fromSchemes(() => schemes.evaluateForCycle({
      cycleId: app.cycleId, schemeVersion: app.schemeVersion, inputs: structuredClone(app.declaredData), inputSource: 'DECLARED'
    }));
    return structuredClone(result);
  }

  async function changeStatusAsApplicant({ user, requestId }, app, to, action, reasonCode) {
    const config = await cycleConfig(app.cycleId);
    if (to === S.SUBMITTED && config.cycleStatus !== 'OPEN') throw createConflictError('This application cycle is closed');
    await assertComplete(app, config);
    const evaluation = await evaluateDeclared(app);
    const at = now();
    const next = structuredClone(app);
    Object.assign(next, { status: to, revision: app.revision + 1, updatedAt: at, evaluation });
    if (to === S.SUBMITTED) next.submittedAt = at;
    if (loadProfile) next.profileSnapshot = profileSnapshot(await loadProfile(app.ownerId), at);
    next.timeline.push(timelineEntry(at, app.status, to, user.role, next.revision));
    const saved = await repository.withTransaction(async (session) => {
      const result = await save(app, next, session);
      await audit({ actorId: user.id, actorRole: user.role, entityType: 'APPLICATION', entityId: app.id, action,
        changedFields: ['status'], reasonCode, revision: next.revision }, session, requestId);
      return result;
    });
    return detail(saved);
  }

  // ---------------------------------------------------------------- applicant HTTP operations

  async function createApplication({ user, requestId }, body) {
    if (user?.role !== ROLES.APPLICANT) throw createForbiddenError('Only applicants can start an application');
    const input = createApplicationSchema.parse(body);
    const config = await cycleConfig(input.cycleId);
    if (config.schemeCode !== input.schemeCode) {
      throw createValidationError('Check the highlighted fields', { cycleId: 'This cycle does not belong to the selected scheme' });
    }
    if (config.cycleStatus !== 'OPEN') throw createConflictError('This application cycle is not open');
    const account = loadProfile ? await loadProfile(user.id) : null;
    if (loadProfile && !completeness(account).complete) {
      throw createConflictError('Complete your profile before you apply. It is on the My profile page.', 'PROFILE_INCOMPLETE');
    }
    if (await repository.findApplicationForOwner({ ownerId: user.id, schemeCode: input.schemeCode, cycleId: input.cycleId })) {
      throw createConflictError(DUPLICATE_APPLICATION_MESSAGE);
    }
    const at = now();
    const app = {
      id: newId(), ownerId: user.id, schemeCode: config.schemeCode, cycleId: config.cycleId,
      schemeVersion: config.schemeVersion, configHash: config.configHash, status: S.DRAFT, revision: 1,
      declaredData: account ? declaredDefaults(account) : emptyDeclared(), evaluation: null, deficiencies: [],
      timeline: [timelineEntry(at, null, S.DRAFT, user.role, 1)], submittedAt: null, createdAt: at, updatedAt: at
    };
    await repository.withTransaction(async (session) => {
      await repository.createApplication(app, { session });
      await audit({ actorId: user.id, actorRole: user.role, entityType: 'APPLICATION', entityId: app.id, action: 'DRAFT_SAVED',
        changedFields: ['status'], reasonCode: 'APPLICANT_EDIT', revision: 1 }, session, requestId);
    });
    return detail(app);
  }

  async function listMyApplications({ user }) {
    if (user?.role !== ROLES.APPLICANT) throw createForbiddenError('Only applicants have their own applications');
    return (await repository.listApplicationsByOwner(user.id)).map(applicationSummaryView);
  }

  async function getApplication({ user }, id) {
    return detail(await loadOwned(user, id));
  }

  async function updateApplication({ user, requestId }, id, body) {
    const input = patchApplicationSchema.parse(body);
    const app = await loadOwned(user, id);
    if (!APPLICANT_EDITABLE.includes(app.status)) throw createConflictError(`An application in ${app.status} cannot be edited`);
    assertRevision(app, input.expectedRevision);

    const changes = flattenDeclared(input.declaredData)
      .filter(({ path, value }) => (getPath(app.declaredData, path) ?? null) !== (value ?? null));
    const responses = input.deficiencyResponses ?? [];
    const correcting = app.status === S.NEEDS_CORRECTION;

    if (!correcting && responses.length > 0) {
      throw createValidationError('Check the highlighted fields', { deficiencyResponses: 'There are no corrections to respond to' });
    }
    if (correcting) {
      const allowed = new Set(editableFields(app));
      const fields = Object.fromEntries(changes.filter(({ path }) => !allowed.has(path))
        .map(({ path }) => [`declaredData.${path}`, 'This field is not open for correction']));
      if (Object.keys(fields).length > 0) throw createValidationError('Only the fields named in a correction request can be changed', fields);
    }
    if (changes.length === 0 && responses.length === 0) return detail(app); // nothing to save: no new revision

    const at = now();
    const next = structuredClone(app);
    next.revision = app.revision + 1;
    next.updatedAt = at;
    for (const { path, value } of changes) setPath(next.declaredData, path, value);

    const responseErrors = {};
    const respond = (item, response) => {
      item.status = DEFICIENCY_STATUS.RESPONDED;
      item.response = { ...(item.response ?? {}), ...response, respondedAt: at, revision: next.revision };
    };
    for (const { deficiencyId, responseNote } of responses) {
      const item = next.deficiencies.find((candidate) => candidate.id === deficiencyId);
      if (!item || !ACTIVE_DEFICIENCY.includes(item.status)) {
        responseErrors[`deficiencyResponses.${deficiencyId}`] = 'Unknown or already resolved correction request';
      } else {
        respond(item, { note: responseNote });
      }
    }
    if (Object.keys(responseErrors).length > 0) throw createValidationError('Check the highlighted fields', responseErrors);
    // Changing a requested field is itself a response to that correction.
    const changedPaths = new Set(changes.map(({ path }) => path));
    let autoResponded = 0;
    for (const item of next.deficiencies) {
      if (item.status === DEFICIENCY_STATUS.OPEN && item.target.field && changedPaths.has(item.target.field)) {
        respond(item, {});
        autoResponded += 1;
      }
    }

    const deficienciesChanged = responses.length > 0 || autoResponded > 0;
    const changedFields = [changes.length > 0 && 'declaredData', deficienciesChanged && 'deficiencies'].filter(Boolean);
    const saved = await repository.withTransaction(async (session) => {
      const result = await save(app, next, session);
      await audit({ actorId: user.id, actorRole: user.role, entityType: 'APPLICATION', entityId: app.id,
        action: correcting ? 'CORRECTION_RESPONDED' : 'DRAFT_SAVED', changedFields,
        reasonCode: correcting ? 'CORRECTION_RESPONSE' : 'APPLICANT_EDIT', revision: next.revision }, session, requestId);
      return result;
    });
    return detail(saved);
  }

  async function submitApplication(ctx, id, body) {
    const { expectedRevision } = revisionSchema.parse(body);
    const app = await loadOwned(ctx.user, id);
    assertTransition(app.status, S.SUBMITTED); // a repeated submit is 409 and writes nothing
    assertRevision(app, expectedRevision);
    return changeStatusAsApplicant(ctx, app, S.SUBMITTED, 'APPLICATION_SUBMITTED', 'APPLICANT_EDIT');
  }

  async function resubmitApplication(ctx, id, body) {
    const { expectedRevision } = revisionSchema.parse(body);
    const app = await loadOwned(ctx.user, id);
    assertTransition(app.status, S.RESUBMITTED);
    assertRevision(app, expectedRevision);
    const open = app.deficiencies.filter((item) => item.status === DEFICIENCY_STATUS.OPEN);
    if (open.length > 0) {
      throw createValidationError('Respond to every correction request before resubmitting',
        Object.fromEntries(open.map((item) => [`deficiencies.${item.id}`, 'Respond to this correction request'])));
    }
    return changeStatusAsApplicant(ctx, app, S.RESUBMITTED, 'APPLICATION_RESUBMITTED', 'CORRECTION_RESPONSE');
  }

  /**
   * Removes the application, its documents and their files, and the review, OCR and AI records kept for it.
   * The audit event records that it happened and by whom, never any of the applicant's values.
   */
  async function removeApplication(app, { actor, action, reasonCode, requestId, session }) {
    const documents = await repository.deleteDocuments(app.id, { session });
    const removed = await repository.deleteApplication(app.id, { expectedRevision: app.revision, session });
    if (!removed) throw createConflictError(STALE_MESSAGE);
    await audit({ actorId: actor.id, actorRole: actor.role, entityType: 'APPLICATION', entityId: app.id, action,
      changedFields: ['status'], reasonCode, revision: app.revision }, session, requestId);
    return documents;
  }

  /** Files and side records go after the database commit. A leftover is harmless: nothing points at it any more. */
  async function cleanUpAfterDelete(app, documents) {
    for (const doc of documents) {
      for (const entry of doc.versions) await storage.remove(entry.storageKey).catch(() => {});
    }
    await Promise.resolve().then(() => purgeRelated(app.id)).catch(() => {});
  }

  /**
   * The applicant's "Delete application".
   * - Draft, or submitted but not yet opened by an officer: deleted at once.
   * - Under review, in correction or resubmitted: only a request is recorded; the officer decides.
   * - Approved or rejected: refused.
   */
  async function deleteApplication({ user, requestId }, id, query = {}) {
    const { expectedRevision } = revisionSchema.parse({ expectedRevision: Number(query.expectedRevision) });
    const app = await loadOwned(user, id);
    assertRevision(app, expectedRevision);
    if (DELETE_NOW.includes(app.status)) {
      const documents = await repository.withTransaction((session) => removeApplication(app, {
        actor: user, action: 'APPLICATION_DELETED', reasonCode: 'APPLICANT_EDIT', requestId, session
      }));
      await cleanUpAfterDelete(app, documents);
      return { outcome: 'DELETED', application: null };
    }
    if (!DELETE_ASKS_OFFICER.includes(app.status)) {
      throw createConflictError(app.status === S.APPROVED
        ? 'An approved application cannot be deleted.'
        : 'A rejected application is kept as a record and cannot be deleted.');
    }
    if (app.withdrawalRequest) throw createConflictError('You already asked to delete this application. An officer will answer.');
    const at = now();
    const next = structuredClone(app);
    Object.assign(next, { revision: app.revision + 1, updatedAt: at, withdrawalRequest: { requestedAt: at, requestedBy: user.id } });
    const saved = await repository.withTransaction(async (session) => {
      const result = await save(app, next, session);
      await audit({ actorId: user.id, actorRole: user.role, entityType: 'APPLICATION', entityId: app.id, action: 'DELETION_REQUESTED',
        changedFields: ['withdrawal'], reasonCode: 'APPLICANT_EDIT', revision: next.revision }, session, requestId);
      return result;
    });
    return { outcome: 'REQUESTED', application: await detail(saved) };
  }

  /** An officer answers an applicant's deletion request: DELETE removes the application, KEEP clears the request. */
  async function answerDeletionRequest({ user, requestId }, id, body = {}) {
    requireReviewer(user);
    const { expectedRevision } = revisionSchema.parse({ expectedRevision: body.expectedRevision });
    if (!['DELETE', 'KEEP'].includes(body.decision)) {
      throw createValidationError('Check the highlighted fields', { decision: 'Choose DELETE or KEEP' });
    }
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) throw createNotFoundError('Application not found');
    const app = await repository.findApplication(id);
    if (!app || app.status === S.DRAFT) throw createNotFoundError('Application not found');
    assertRevision(app, expectedRevision);
    if (!app.withdrawalRequest || !DELETE_ASKS_OFFICER.includes(app.status)) {
      throw createConflictError('The applicant has not asked to delete this application.');
    }
    if (body.decision === 'DELETE') {
      const documents = await repository.withTransaction((session) => removeApplication(app, {
        actor: user, action: 'APPLICATION_DELETED', reasonCode: 'OFFICER_REVIEW', requestId, session
      }));
      await cleanUpAfterDelete(app, documents);
      return { outcome: 'DELETED' };
    }
    const next = structuredClone(app);
    Object.assign(next, { revision: app.revision + 1, updatedAt: now(), withdrawalRequest: null });
    await repository.withTransaction(async (session) => {
      await save(app, next, session);
      await audit({ actorId: user.id, actorRole: user.role, entityType: 'APPLICATION', entityId: app.id, action: 'DELETION_KEPT',
        changedFields: ['withdrawal'], reasonCode: 'OFFICER_REVIEW', revision: next.revision }, session, requestId);
    });
    return { outcome: 'KEPT' };
  }

  async function uploadDocument({ user, requestId }, id, fields, file) {
    const raw = { ...fields };
    if (raw.targetDeficiencyId === '') delete raw.targetDeficiencyId;
    const input = uploadFieldsSchema.parse(raw);
    if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length === 0) {
      throw createValidationError('Check the highlighted fields', { file: 'Choose a file to upload' });
    }
    const app = await loadOwned(user, id);
    if (!APPLICANT_EDITABLE.includes(app.status)) throw createConflictError(`Documents cannot be changed while the application is ${app.status}`);
    if (file.buffer.length > maxUploadBytes) {
      throw new AppError({ statusCode: 413, code: ERROR_CODES.PAYLOAD_TOO_LARGE, message: 'Uploaded file exceeds the maximum allowed size' });
    }
    const detected = detectFileType(file.buffer);
    if (!detected) throw createValidationError('Upload a JPG, PNG or PDF file', { file: 'Only JPG, PNG and PDF files are accepted' });

    const config = await cycleConfig(app.cycleId);
    if (!config.documentRequirements.some((requirement) => requirement.type === input.documentType)) {
      throw createValidationError('Check the highlighted fields', { documentType: 'This scheme does not ask for this document' });
    }
    const existing = await repository.findDocumentByType(app.id, input.documentType);

    let deficiency = null;
    if (app.status === S.DRAFT && input.targetDeficiencyId) {
      throw createValidationError('Check the highlighted fields', { targetDeficiencyId: 'There are no corrections to respond to' });
    }
    if (app.status === S.NEEDS_CORRECTION) {
      deficiency = app.deficiencies.find((item) => item.id === input.targetDeficiencyId && ACTIVE_DEFICIENCY.includes(item.status));
      if (!input.targetDeficiencyId || !deficiency) {
        throw createValidationError('Check the highlighted fields', { targetDeficiencyId: 'Choose the open correction this upload responds to' });
      }
      if (!existing || deficiency.target.documentId !== existing.id) {
        throw createValidationError('Check the highlighted fields', { targetDeficiencyId: 'This correction does not ask for this document' });
      }
    }

    // Write the file first under a generated key; remove it again if the database write fails.
    const storageKey = await storage.save({ applicationId: app.id, buffer: file.buffer, extension: detected.extension });
    const at = now();
    try {
      return await repository.withTransaction(async (session) => {
        const version = {
          version: (existing?.currentVersion ?? 0) + 1, storageKey, mediaType: detected.mediaType,
          sizeBytes: file.buffer.length, uploadedAt: at, uploadedBy: user.id,
          verificationStatus: DOCUMENT_VERIFICATION_STATUS.PENDING_REVIEW,
          ...(deficiency ? { targetDeficiencyId: deficiency.id } : {})
        };
        let doc;
        if (existing) {
          doc = await repository.updateDocument({ ...existing, currentVersion: version.version, versions: [...existing.versions, version], updatedAt: at },
            { expectedVersion: existing.currentVersion, session });
          if (!doc) throw createConflictError('This document changed since you loaded it. Reload and try again.');
        } else {
          doc = await repository.createDocument({ id: newId(), applicationId: app.id, ownerId: app.ownerId, type: input.documentType,
            currentVersion: 1, versions: [version], createdAt: at, updatedAt: at }, { session });
        }

        const next = structuredClone(app);
        next.revision = app.revision + 1;
        next.updatedAt = at;
        if (deficiency) {
          const item = next.deficiencies.find((candidate) => candidate.id === deficiency.id);
          item.status = DEFICIENCY_STATUS.RESPONDED;
          item.response = { ...(item.response ?? {}), documentId: doc.id, documentVersion: version.version, respondedAt: at, revision: next.revision };
        }
        const saved = await save(app, next, session);

        const reasonCode = deficiency ? 'CORRECTION_RESPONSE' : 'APPLICANT_EDIT';
        await audit({ actorId: user.id, actorRole: user.role, entityType: 'DOCUMENT', entityId: doc.id, action: 'DOCUMENT_UPLOADED',
          changedFields: ['documentVersion'], reasonCode, revision: next.revision, documentVersion: version.version }, session, requestId);
        if (deficiency) {
          await audit({ actorId: user.id, actorRole: user.role, entityType: 'DEFICIENCY', entityId: deficiency.id, action: 'CORRECTION_RESPONDED',
            changedFields: ['deficiencies'], reasonCode, revision: next.revision, documentVersion: version.version }, session, requestId);
        }
        return { document: documentView(doc), application: { id: saved.id, status: saved.status, revision: saved.revision } };
      });
    } catch (error) {
      await removeIfUnreferenced(app.id, input.documentType, storageKey);
      throw error;
    }
  }

  /**
   * After a failed upload transaction, delete the new file only if no saved version points to it.
   * A commit can succeed even when the client sees an error (e.g. a lost commit acknowledgement).
   */
  async function removeIfUnreferenced(applicationId, documentType, storageKey) {
    try {
      const saved = await repository.findDocumentByType(applicationId, documentType);
      if (saved?.versions.some((entry) => entry.storageKey === storageKey)) return;
      await storage.remove(storageKey);
    } catch {
      // Keep the file when its state cannot be confirmed: an orphan is safer than a broken version.
    }
  }

  /** Cheap checks before the upload body is buffered: valid ID, owner and an editable status. */
  async function assertCanUpload({ user }, id) {
    const app = await loadOwned(user, id);
    if (!APPLICANT_EDITABLE.includes(app.status)) throw createConflictError(`Documents cannot be changed while the application is ${app.status}`);
  }

  /** Owner, officer or admin. Access is checked on every read; there is no public uploads URL. */
  async function getDocumentContent({ user }, documentId, query = {}) {
    if (typeof documentId !== 'string' || !ID_PATTERN.test(documentId)) throw createNotFoundError('Document not found');
    const { version } = contentQuerySchema.parse({ ...query });
    const doc = await repository.findDocument(documentId);
    if (!doc) throw createNotFoundError('Document not found');
    const app = await repository.findApplication(doc.applicationId);
    if (!app) throw createNotFoundError('Document not found');
    assertEntityAccess({ user, ownerId: app.ownerId, allowReviewers: true });
    // Reviewers see submitted cases only, matching getCase/listCases: a draft stays private to its owner.
    if (app.status === S.DRAFT && user.id !== app.ownerId) throw createNotFoundError('Document not found');
    const entry = doc.versions.find((candidate) => candidate.version === (version ?? doc.currentVersion));
    if (!entry) throw createNotFoundError('Document version not found');
    return {
      buffer: await storage.read(entry.storageKey),
      mediaType: entry.mediaType,
      version: entry.version,
      fileName: `${doc.type.toLowerCase()}-v${entry.version}.${extensionFor(entry.mediaType)}`
    };
  }

  // ---------------------------------------------------------------- M5: officer transition service

  function requireReviewer(actor) {
    if (!actor || typeof actor.id !== 'string' || !REVIEWER_ROLES.includes(actor.role)) {
      throw createForbiddenError('Only officers and admins can perform review actions');
    }
  }

  function requireRevision(expectedRevision) {
    if (!Number.isInteger(expectedRevision) || expectedRevision < 1) {
      throw createValidationError('Check the highlighted fields', { expectedRevision: 'Required' });
    }
  }

  /**
   * The single application state machine for officer actions. Call it inside M5's transaction
   * (pass `session`) so the review record, its audit event and this status change commit together.
   * M3 does not write an audit event here: M5 writes REVIEW_STARTED / CORRECTION_REQUESTED /
   * SCRUTINY_APPROVED / SCRUTINY_REJECTED in the same session.
   */
  async function transitionApplication({ applicationId, expectedRevision, to, actor, deficiencies, reason, session }) {
    requireReviewer(actor);
    requireRevision(expectedRevision);
    if (!OFFICER_TARGETS.includes(to)) throw createConflictError(`Officers cannot move an application to ${String(to)}`);
    return inTransaction(session, async (tx) => {
      const app = await repository.findApplication(applicationId, { session: tx });
      if (!app) throw createNotFoundError('Application not found');
      assertTransition(app.status, to);
      assertRevision(app, expectedRevision);
      const at = now();
      const next = structuredClone(app);
      Object.assign(next, { status: to, revision: app.revision + 1, updatedAt: at });
      // An approved application is final, so a pending deletion request no longer applies.
      if (to === S.APPROVED || to === S.REJECTED) next.withdrawalRequest = null;
      next.timeline.push(timelineEntry(at, app.status, to, actor.role, next.revision,
        to === S.REJECTED && typeof reason === 'string' ? reason.trim().slice(0, 2000) : undefined));

      if (to === S.NEEDS_CORRECTION) {
        if (!Array.isArray(deficiencies) || deficiencies.length === 0 || deficiencies.length > 20) {
          throw createValidationError('Check the highlighted fields', { deficiencies: 'Request between 1 and 20 corrections' });
        }
        const documents = await repository.listDocuments(app.id, { session: tx });
        deficiencies.forEach((raw, index) => {
          const parsed = deficiencyInputSchema.safeParse(raw);
          if (!parsed.success) {
            throw createValidationError('Check the highlighted fields', Object.fromEntries(parsed.error.issues
              .map((issue) => [['deficiencies', index, ...issue.path].join('.'), issue.message])));
          }
          const input = parsed.data;
          const doc = input.target.documentId ? documents.find((candidate) => candidate.id === input.target.documentId) : null;
          if (input.target.documentId && !doc) {
            throw createValidationError('Check the highlighted fields', { [`deficiencies.${index}.target.documentId`]: 'Unknown document for this application' });
          }
          if (doc && input.target.documentVersion !== undefined && input.target.documentVersion !== doc.currentVersion) {
            throw createConflictError('The document has a newer version. Reload the review and try again.');
          }
          next.deficiencies.push({
            id: newId(), status: DEFICIENCY_STATUS.OPEN,
            target: {
              ...(input.target.field ? { field: input.target.field } : {}),
              ...(doc ? { documentId: doc.id, documentVersion: doc.currentVersion } : {})
            },
            reason: input.reason,
            ...(input.expectedAction ? { expectedAction: input.expectedAction } : {}),
            ...(doc ? { sourceDocumentVersion: doc.currentVersion } : {}),
            response: null, createdAt: at, createdBy: actor.id
          });
        });
      } else if (deficiencies !== undefined) {
        throw createValidationError('Check the highlighted fields', { deficiencies: 'Corrections can only be sent with NEEDS_CORRECTION' });
      }
      if (to === S.APPROVED && next.deficiencies.some((item) => ACTIVE_DEFICIENCY.includes(item.status))) {
        throw createConflictError('Resolve every correction request before approving');
      }
      return buildReviewCase(await save(app, next, tx), tx);
    });
  }

  /** Officer marks a RESPONDED correction RESOLVED. The application is found from the deficiency, never from the client. */
  async function resolveDeficiency({ deficiencyId, expectedRevision, actor, session }) {
    requireReviewer(actor);
    requireRevision(expectedRevision);
    return inTransaction(session, async (tx) => {
      const app = await repository.findApplicationByDeficiency(deficiencyId, { session: tx });
      if (!app) throw createNotFoundError('Correction request not found');
      if (app.status !== S.UNDER_REVIEW) throw createConflictError('Corrections are resolved during review');
      assertRevision(app, expectedRevision);
      const next = structuredClone(app);
      const item = next.deficiencies.find((candidate) => candidate.id === deficiencyId);
      if (item.status !== DEFICIENCY_STATUS.RESPONDED) throw createConflictError('Only a responded correction can be resolved');
      const at = now();
      Object.assign(item, { status: DEFICIENCY_STATUS.RESOLVED, resolvedAt: at, resolvedBy: actor.id });
      Object.assign(next, { revision: app.revision + 1, updatedAt: at });
      return buildReviewCase(await save(app, next, tx), tx);
    });
  }

  /** An officer input confirmation is a write even though the application status stays the same. */
  async function recordReviewConfirmation({ applicationId, expectedRevision, actor, session }) {
    requireReviewer(actor);
    requireRevision(expectedRevision);
    return inTransaction(session, async (tx) => {
      const app = await repository.findApplication(applicationId, { session: tx });
      if (!app) throw createNotFoundError('Application not found');
      if (app.status !== S.UNDER_REVIEW) throw createConflictError('Inputs are confirmed during review');
      assertRevision(app, expectedRevision);
      const updated = await save(app, { ...structuredClone(app), revision: app.revision + 1, updatedAt: now() }, tx);
      return buildReviewCase(updated, tx);
    });
  }

  /** Officer verification bound to the exact current document version. */
  async function recordDocumentVerification({ documentId, documentVersion, status, expectedRevision, actor, session }) {
    requireReviewer(actor);
    requireRevision(expectedRevision);
    const allowed = [DOCUMENT_VERIFICATION_STATUS.VERIFIED_BY_OFFICER, DOCUMENT_VERIFICATION_STATUS.NEEDS_CORRECTION];
    if (!allowed.includes(status)) throw createValidationError('Check the highlighted fields', { status: `Use ${allowed.join(' or ')}` });
    return inTransaction(session, async (tx) => {
      const doc = await repository.findDocument(documentId, { session: tx });
      if (!doc) throw createNotFoundError('Document not found');
      const app = await repository.findApplication(doc.applicationId, { session: tx });
      if (!app) throw createNotFoundError('Document not found');
      if (app.status !== S.UNDER_REVIEW) throw createConflictError('Documents are verified during review');
      assertRevision(app, expectedRevision);
      if (documentVersion !== doc.currentVersion) throw createConflictError('The document has a newer version. Reload the review and try again.');
      const at = now();
      const versions = doc.versions.map((entry) => (entry.version === doc.currentVersion
        ? { ...entry, verificationStatus: status, verifiedAt: at, verifiedBy: actor.id } : entry));
      const updated = await repository.updateDocument({ ...doc, versions, updatedAt: at }, { expectedVersion: doc.currentVersion, session: tx });
      if (!updated) throw createConflictError('The document has a newer version. Reload the review and try again.');
      return buildReviewCase(await save(app, { ...structuredClone(app), revision: app.revision + 1, updatedAt: at }, tx), tx);
    });
  }

  // ---------------------------------------------------------------- read-only ports (M4 and M5)

  const officerDeficiency = (item) => ({
    id: item.id, status: item.status, target: { ...item.target }, reason: item.reason,
    ...(item.expectedAction ? { expectedAction: item.expectedAction } : {}),
    ...(item.sourceDocumentVersion ? { sourceDocumentVersion: item.sourceDocumentVersion } : {}),
    response: item.response ?? null, createdAt: item.createdAt, createdBy: item.createdBy,
    resolvedAt: item.resolvedAt ?? null, resolvedBy: item.resolvedBy ?? null
  });

  /** M5 case data (M5 adds its own `review` record). Documents list every version with isCurrent. */
  async function buildReviewCase(app, session) {
    const [documents, config] = await Promise.all([repository.listDocuments(app.id, { session }), cycleConfig(app.cycleId)]);
    return {
      application: {
        id: app.id, ownerId: app.ownerId, status: app.status, revision: app.revision, cycleId: app.cycleId,
        schemeCode: app.schemeCode, schemeVersion: app.schemeVersion, configHash: app.configHash,
        declaredData: structuredClone(app.declaredData), evaluation: app.evaluation ?? null,
        timeline: structuredClone(app.timeline), submittedAt: app.submittedAt ?? null, updatedAt: app.updatedAt,
        deletionRequestedAt: app.withdrawalRequest?.requestedAt ?? null,
        applicantProfile: structuredClone(app.profileSnapshot ?? null),
        // Bank details are the applicant's current ones, and only an approved case needs them.
        bank: app.status === S.APPROVED && loadProfile ? bankOf(await loadProfile(app.ownerId)) : null
      },
      documents: documents.flatMap((doc) => doc.versions.map((entry) => ({
        id: doc.id, type: doc.type, version: entry.version, isCurrent: entry.version === doc.currentVersion,
        verificationStatus: entry.verificationStatus, mediaType: entry.mediaType, sizeBytes: entry.sizeBytes, uploadedAt: entry.uploadedAt
      }))),
      deficiencies: app.deficiencies.map(officerDeficiency),
      documentRequirements: structuredClone(config.documentRequirements),
      allowedFieldTargets: [...DECLARED_FIELD_PATHS],
      allowedConfirmedInputFields: await requiredFieldsFor(app.cycleId, config)
    };
  }

  const reviewPorts = {
    async listCases({ schemeCode, status } = {}) {
      const statuses = Object.values(S).filter((value) => value !== S.DRAFT && (!status || value === status));
      const apps = await repository.listApplications({ schemeCode, statuses });
      // Progress for the officer's case table: how many uploaded documents are already verified.
      return Promise.all(apps.map(async (app) => {
        const documents = await repository.listDocuments(app.id);
        const verified = documents.filter((doc) => doc.versions
          .find((entry) => entry.version === doc.currentVersion)?.verificationStatus === 'VERIFIED_BY_OFFICER').length;
        return {
          id: app.id, ownerId: app.ownerId, schemeCode: app.schemeCode, cycleId: app.cycleId, status: app.status, revision: app.revision,
          deletionRequestedAt: app.withdrawalRequest?.requestedAt ?? null,
          openDeficiencies: app.deficiencies.filter((item) => item.status === DEFICIENCY_STATUS.OPEN).length,
          respondedDeficiencies: app.deficiencies.filter((item) => item.status === DEFICIENCY_STATUS.RESPONDED).length,
          documentsTotal: documents.length, documentsVerified: verified,
          submittedAt: app.submittedAt ?? null, updatedAt: app.updatedAt
        };
      }));
    },
    async getCase(applicationId) {
      const app = await repository.findApplication(applicationId);
      return app && app.status !== S.DRAFT ? buildReviewCase(app) : null;
    },
    async getCaseByDocument(documentId) {
      const doc = await repository.findDocument(documentId);
      return doc ? reviewPorts.getCase(doc.applicationId) : null;
    },
    async getCaseByDeficiency(deficiencyId) {
      const app = await repository.findApplicationByDeficiency(deficiencyId);
      return app ? reviewPorts.getCase(app.id) : null;
    },
    transitionApplication,
    resolveDeficiency,
    recordReviewConfirmation,
    recordDocumentVerification
  };

  /** M4 ports. They only read; OCR and AI never write application state. */
  const aiPorts = {
    async getDocumentContext(documentId) {
      const doc = await repository.findDocument(documentId);
      if (!doc) return null;
      const app = await repository.findApplication(doc.applicationId);
      if (!app) return null;
      const current = doc.versions.find((entry) => entry.version === doc.currentVersion);
      return {
        document: { id: doc.id, applicationId: doc.applicationId, type: doc.type, version: doc.currentVersion, mediaType: current.mediaType },
        application: { id: app.id, ownerId: app.ownerId, status: app.status, schemeCode: app.schemeCode, declared: structuredClone(app.declaredData) }
      };
    },
    async readDocumentContent({ documentId, version }) {
      const doc = await repository.findDocument(documentId);
      const entry = doc?.versions.find((candidate) => candidate.version === version);
      if (!entry) throw createNotFoundError('Document version not found');
      return storage.read(entry.storageKey);
    },
    async loadCase(applicationId) {
      const app = await repository.findApplication(applicationId);
      if (!app) return null;
      const documents = await repository.listDocuments(app.id);
      return {
        application: {
          id: app.id, ownerId: app.ownerId, status: app.status, revision: app.revision, cycleId: app.cycleId,
          schemeCode: app.schemeCode, schemeVersion: app.schemeVersion, declared: structuredClone(app.declaredData)
        },
        documents: documents.map((doc) => ({
          id: doc.id, type: doc.type, version: doc.currentVersion, isCurrent: true,
          verificationStatus: doc.versions.find((entry) => entry.version === doc.currentVersion).verificationStatus
        })),
        deficiencies: app.deficiencies.map((item) => ({
          id: item.id, status: item.status,
          target: { ...(item.target.field ? { field: item.target.field } : {}), ...(item.target.documentId ? { documentId: item.target.documentId } : {}) },
          reason: item.reason,
          ...(item.expectedAction ? { expectedAction: item.expectedAction } : {}),
          ...(item.sourceDocumentVersion ? { sourceDocumentVersion: item.sourceDocumentVersion } : {})
        })),
        reviewNotes: (await loadReviewNotes(app.id)) ?? []
      };
    }
  };

  return {
    createApplication,
    listMyApplications,
    getApplication,
    updateApplication,
    submitApplication,
    resubmitApplication,
    deleteApplication,
    answerDeletionRequest,
    uploadDocument,
    assertCanUpload,
    getDocumentContent,
    reviewPorts,
    aiPorts
  };
}
