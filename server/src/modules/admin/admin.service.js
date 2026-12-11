import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { APPLICATION_STATUS, ROLES, USER_STATUS } from '../../shared/enums.js';
import {
  AppError,
  createConflictError,
  createForbiddenError,
  createNotFoundError,
  createValidationError
} from '../../shared/errors.js';
import {
  CYCLE_STATUSES,
  DEMO_POLICY_LABEL,
  DOCUMENT_TYPES,
  MERIT_INPUT_SOURCES,
  MERIT_SORT_DIRECTIONS,
  MERIT_TIE_METHODS,
  RULE_FIELD_PATHS,
  RULE_OPERATORS,
  SCHEME_STATUSES,
  SchemeError
} from '../schemes/index.js';

const ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;
const AUDIT_ID_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

const toSafeAuditId = (value) => {
  const normalized = String(value ?? '').replace(/[^A-Za-z0-9_-]/g, '_').slice(0, 128);
  return AUDIT_ID_PATTERN.test(normalized) ? normalized : 'admin_entity';
};

const safeRequestId = (requestId) => (
  typeof requestId === 'string' && AUDIT_ID_PATTERN.test(requestId) ? { requestId } : {}
);

const publicUserView = (user) => ({
  id: String(user._id ?? user.id),
  name: user.name,
  email: user.email,
  role: user.role,
  status: user.status,
  createdAt: user.createdAt ?? null,
  updatedAt: user.updatedAt ?? null
});

const createUserSchema = z.object({
  name: z.string().trim().min(1).max(120),
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(8).refine((value) => Buffer.byteLength(value, 'utf8') <= 72, 'Password must be at most 72 UTF-8 bytes'),
  role: z.enum(Object.values(ROLES))
}).strict();

const updateUserSchema = z.object({
  role: z.enum(Object.values(ROLES)).optional(),
  status: z.enum(Object.values(USER_STATUS)).optional()
}).strict().refine((value) => value.role !== undefined || value.status !== undefined, {
  message: 'Provide role or status to update'
});

const cycleStatusSchema = z.object({
  status: z.enum(Object.values(CYCLE_STATUSES))
}).strict();

const listApplicationsQuerySchema = z.object({
  schemeCode: z.string().trim().toUpperCase().regex(/^[A-Z][A-Z0-9_]{1,19}$/).optional(),
  status: z.enum(Object.values(APPLICATION_STATUS)).optional()
}).strip();

const auditQuerySchema = z.object({
  entityType: z.enum(['USER', 'APPLICATION', 'DOCUMENT', 'DEFICIENCY', 'REVIEW', 'SCHEME', 'CYCLE']).optional(),
  action: z.string().trim().min(1).max(64).optional(),
  actorRole: z.enum([...Object.values(ROLES), 'SYSTEM']).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional()
}).strip();

async function mapSchemeError(work) {
  try {
    return await work();
  } catch (error) {
    if (error instanceof SchemeError) {
      throw new AppError({
        statusCode: error.status,
        code: error.code,
        message: error.message,
        fields: error.fields ?? null
      });
    }
    throw error;
  }
}

/**
 * Administrative service: scheme/cycle publishing, application deletion,
 * staff/applicant account management and audit log inspection.
 */
export function createAdminService({
  schemesRepository,
  applicationsRepository,
  storage,
  ocrRepository = null,
  analysisRepository = null,
  reviewRepository = null,
  users,
  appendAudit,
  listAuditEvents
}) {
  function requireAdmin(user) {
    if (!user || user.role !== ROLES.ADMIN) {
      throw createForbiddenError('Admin access required');
    }
  }

  return {
    async listApplications({ user }, query = {}) {
      requireAdmin(user);
      const parsed = listApplicationsQuerySchema.parse(query);
      const apps = await applicationsRepository.listApplications({
        schemeCode: parsed.schemeCode,
        statuses: parsed.status ? [parsed.status] : undefined
      });
      let userMap = new Map();
      if (typeof users?.list === 'function') {
        const allUsers = await users.list();
        userMap = new Map(allUsers.map((entry) => [String(entry._id ?? entry.id), entry]));
      }
      return apps.map((app) => {
        const owner = userMap.get(String(app.ownerId));
        return {
          id: app.id,
          ownerId: app.ownerId,
          applicantName: owner?.name ?? null,
          applicantEmail: owner?.email ?? null,
          schemeCode: app.schemeCode,
          cycleId: app.cycleId,
          schemeVersion: app.schemeVersion,
          status: app.status,
          revision: app.revision,
          openDeficiencies: (app.deficiencies || []).filter((item) => item.status === 'OPEN').length,
          createdAt: app.createdAt,
          updatedAt: app.updatedAt,
          submittedAt: app.submittedAt ?? null
        };
      });
    },

    async deleteApplication({ user, requestId }, applicationId) {
      requireAdmin(user);
      if (typeof applicationId !== 'string' || !ID_PATTERN.test(applicationId)) {
        throw createNotFoundError('Application not found');
      }
      const existing = await applicationsRepository.findApplication(applicationId);
      if (!existing) throw createNotFoundError('Application not found');

      const { storageKeys } = await applicationsRepository.withTransaction(async (session) => {
        const txSession = session?.memory ? undefined : session;
        const removedDocs = await applicationsRepository.deleteDocuments(applicationId, { session });
        const deleted = await applicationsRepository.deleteApplication(applicationId, {
          expectedRevision: existing.revision,
          session
        });
        if (!deleted) throw createNotFoundError('Application not found');

        await appendAudit({
          actorId: String(user.id),
          actorRole: ROLES.ADMIN,
          entityType: 'APPLICATION',
          entityId: toSafeAuditId(applicationId),
          action: 'APPLICATION_DELETED',
          reasonCode: 'ADMIN_ACTION',
          changedFields: ['deleted'],
          ...safeRequestId(requestId)
        }, txSession ? { session: txSession } : {});

        return {
          storageKeys: removedDocs
            .flatMap((doc) => (doc.versions || []).map((version) => version.storageKey).filter(Boolean))
        };
      });

      await Promise.all([
        reviewRepository?.deleteByApplicationId?.(applicationId),
        ocrRepository?.deleteByApplication?.(applicationId),
        analysisRepository?.deleteByApplication?.(applicationId)
      ]);

      let removedFiles = 0;
      if (storage && storageKeys.length > 0) {
        const results = await Promise.allSettled(storageKeys.map((key) => storage.remove(key)));
        removedFiles = results.filter((item) => item.status === 'fulfilled').length;
      }

      return { deleted: true, id: applicationId, removedFiles };
    },

    async listSchemesAndCycles({ user }) {
      requireAdmin(user);
      const [schemes, cycles] = await Promise.all([
        schemesRepository.listSchemes(),
        schemesRepository.listCycles()
      ]);
      return {
        schemes,
        cycles,
        metadata: {
          ruleFieldPaths: RULE_FIELD_PATHS,
          ruleOperators: RULE_OPERATORS,
          documentTypes: DOCUMENT_TYPES,
          meritSortDirections: MERIT_SORT_DIRECTIONS,
          meritTieMethods: MERIT_TIE_METHODS,
          meritInputSources: MERIT_INPUT_SOURCES,
          schemeStatuses: Object.values(SCHEME_STATUSES),
          cycleStatuses: Object.values(CYCLE_STATUSES),
          defaultDemoLabel: DEMO_POLICY_LABEL
        }
      };
    },

    async publishScheme({ user, requestId }, body) {
      requireAdmin(user);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createValidationError('Check the highlighted fields', { body: 'Must be a JSON object' });
      }
      const scheme = {
        code: typeof body.code === 'string' ? body.code.trim().toUpperCase() : body.code,
        name: typeof body.name === 'string' ? body.name.trim() : body.name,
        version: typeof body.version === 'string' ? body.version.trim() : body.version,
        status: SCHEME_STATUSES.PUBLISHED,
        demoLabel: typeof body.demoLabel === 'string' && body.demoLabel.trim() ? body.demoLabel.trim() : DEMO_POLICY_LABEL,
        ...(typeof body.description === 'string' && body.description.trim() ? { description: body.description.trim() } : {}),
        rules: body.rules,
        documentRequirements: body.documentRequirements,
        meritStrategy: body.meritStrategy
      };

      const result = await mapSchemeError(() => schemesRepository.publishSchemeVersion(scheme));
      const saved = await schemesRepository.findScheme(scheme.code, scheme.version);

      if (result.created) {
        await appendAudit({
          actorId: String(user.id),
          actorRole: ROLES.ADMIN,
          entityType: 'SCHEME',
          entityId: toSafeAuditId(`${scheme.code}_${scheme.version}`),
          action: 'SCHEME_PUBLISHED',
          reasonCode: 'ADMIN_ACTION',
          changedFields: ['scheme'],
          ...safeRequestId(requestId)
        });
      }

      return { created: result.created, configHash: result.configHash, scheme: saved };
    },

    async createCycle({ user, requestId }, body) {
      requireAdmin(user);
      if (!body || typeof body !== 'object' || Array.isArray(body)) {
        throw createValidationError('Check the highlighted fields', { body: 'Must be a JSON object' });
      }
      const cycle = {
        id: typeof body.id === 'string' ? body.id.trim() : body.id,
        schemeCode: typeof body.schemeCode === 'string' ? body.schemeCode.trim().toUpperCase() : body.schemeCode,
        schemeVersion: typeof body.schemeVersion === 'string' ? body.schemeVersion.trim() : body.schemeVersion,
        year: Number.isInteger(body.year) ? body.year : Number(body.year),
        status: body.status || CYCLE_STATUSES.OPEN,
        opensOn: typeof body.opensOn === 'string' ? body.opensOn.trim() : body.opensOn,
        closesOn: typeof body.closesOn === 'string' ? body.closesOn.trim() : body.closesOn,
        ageAsOfDate: typeof body.ageAsOfDate === 'string' ? body.ageAsOfDate.trim() : body.ageAsOfDate,
        ...(body.quota && typeof body.quota === 'object' ? { quota: body.quota } : {})
      };

      const result = await mapSchemeError(() => schemesRepository.createCycle(cycle));
      const saved = await schemesRepository.findCycle(cycle.id);

      if (result.created) {
        await appendAudit({
          actorId: String(user.id),
          actorRole: ROLES.ADMIN,
          entityType: 'CYCLE',
          entityId: toSafeAuditId(cycle.id),
          action: 'CYCLE_CREATED',
          reasonCode: 'ADMIN_ACTION',
          changedFields: ['cycle'],
          ...safeRequestId(requestId)
        });
      }

      return { created: result.created, cycle: saved };
    },

    async setCycleStatus({ user, requestId }, cycleId, body) {
      requireAdmin(user);
      const input = cycleStatusSchema.parse(body);
      const updated = await mapSchemeError(() => schemesRepository.setCycleStatus(cycleId, input.status));

      await appendAudit({
        actorId: String(user.id),
        actorRole: ROLES.ADMIN,
        entityType: 'CYCLE',
        entityId: toSafeAuditId(cycleId),
        action: 'CYCLE_STATUS_CHANGED',
        reasonCode: 'ADMIN_ACTION',
        changedFields: ['status'],
        ...safeRequestId(requestId)
      });

      return updated;
    },

    async listUsers({ user }) {
      requireAdmin(user);
      if (typeof users?.list !== 'function') {
        throw new AppError({ statusCode: 503, code: 'USERS_UNAVAILABLE', message: 'User directory is unavailable in this configuration.' });
      }
      const rows = await users.list();
      return rows.map(publicUserView);
    },

    async createUser({ user, requestId }, body) {
      requireAdmin(user);
      if (typeof users?.createByAdmin !== 'function') {
        throw new AppError({ statusCode: 503, code: 'USERS_UNAVAILABLE', message: 'User creation is unavailable in this configuration.' });
      }
      const input = createUserSchema.parse(body);
      const passwordHash = await bcrypt.hash(input.password, 12);
      try {
        const created = await users.createByAdmin(
          {
            name: input.name,
            email: input.email,
            passwordHash,
            role: input.role,
            status: USER_STATUS.ACTIVE
          },
          { actorId: user.id, actorRole: ROLES.ADMIN, requestId }
        );
        return publicUserView(created);
      } catch (error) {
        if (error?.code === 11000) {
          throw createConflictError('An account with this email already exists.');
        }
        throw error;
      }
    },

    async updateUser({ user, requestId }, targetUserId, body) {
      requireAdmin(user);
      if (typeof users?.updateById !== 'function') {
        throw new AppError({ statusCode: 503, code: 'USERS_UNAVAILABLE', message: 'User updates are unavailable in this configuration.' });
      }
      const input = updateUserSchema.parse(body);
      if (String(targetUserId) === String(user.id)) {
        if (input.status === USER_STATUS.DISABLED || (input.role && input.role !== ROLES.ADMIN)) {
          throw createConflictError('You cannot disable or demote your own admin account.');
        }
      }
      const updated = await users.updateById(
        targetUserId,
        input,
        { actorId: user.id, actorRole: ROLES.ADMIN, requestId }
      );
      if (!updated) throw createNotFoundError('User not found');
      return publicUserView(updated);
    },

    async listAudit({ user }, query = {}) {
      requireAdmin(user);
      if (typeof listAuditEvents !== 'function') {
        throw new AppError({ statusCode: 503, code: 'AUDIT_UNAVAILABLE', message: 'Audit log querying is unavailable in this configuration.' });
      }
      const parsed = auditQuerySchema.parse(query);
      return listAuditEvents(parsed);
    }
  };
}
