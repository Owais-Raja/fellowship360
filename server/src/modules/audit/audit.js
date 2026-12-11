import mongoose from 'mongoose';
import { z } from 'zod';
import { ROLES } from '../../shared/enums.js';

const identifier = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const auditEventSchema = z.object({
  actorId: identifier,
  actorRole: z.enum([...Object.values(ROLES), 'SYSTEM']),
  entityType: z.enum(['USER', 'APPLICATION', 'DOCUMENT', 'DEFICIENCY', 'REVIEW', 'SCHEME', 'CYCLE']),
  entityId: identifier,
  action: z.enum([
    'USER_REGISTERED',
    'PROFILE_UPDATED',
    'DEMO_USER_SEEDED',
    'USER_CREATED',
    'USER_UPDATED',
    'DRAFT_SAVED',
    'APPLICATION_SUBMITTED',
    'APPLICATION_RESUBMITTED',
    'APPLICATION_DELETED',
    'DELETION_REQUESTED',
    'DELETION_KEPT',
    'REVIEW_STARTED',
    'DOCUMENT_UPLOADED',
    'DOCUMENT_VERIFIED',
    'CORRECTION_REQUESTED',
    'CORRECTION_RESPONDED',
    'CORRECTION_RESOLVED',
    'INPUTS_CONFIRMED',
    'SCRUTINY_APPROVED',
    'SCRUTINY_REJECTED',
    'SCHEME_PUBLISHED',
    'CYCLE_CREATED',
    'CYCLE_STATUS_CHANGED'
  ]),
  requestId: identifier.optional(),
  // Record which fields changed, never their potentially sensitive values.
  changedFields: z.array(z.enum([
    'name', 'email', 'role', 'status', 'profile', 'declaredData',
    'documentVersion', 'verification', 'confirmedInputs', 'deficiencies', 'withdrawal',
    'scheme', 'cycle', 'deleted'
  ])).max(12).default([]),
  reasonCode: z.enum(['SELF_REGISTRATION', 'DEMO_SETUP', 'APPLICANT_EDIT', 'OFFICER_REVIEW', 'CORRECTION_RESPONSE', 'ADMIN_ACTION']).optional(),
  revision: z.number().int().positive().optional(),
  documentVersion: z.number().int().positive().optional()
}).strict();

const schema = new mongoose.Schema({
  actorId: String, actorRole: String, entityType: String, entityId: String,
  action: String, requestId: String, changedFields: [String], reasonCode: String,
  revision: Number, documentVersion: Number, occurredAt: { type: Date, required: true }
}, { bufferCommands: false, versionKey: false });
schema.index({ entityType: 1, entityId: 1, occurredAt: 1 });
const AuditEvent = mongoose.model('AuditEvent', schema);

export function createAuditWriter({ insert = (event, options) => AuditEvent.create([event], options), now = () => new Date() } = {}) {
  // Only append is exposed. Database permissions still determine tamper resistance.
  return async function appendAudit(event, { session } = {}) {
    const safeEvent = { ...auditEventSchema.parse(event), occurredAt: now() };
    await insert(safeEvent, session ? { session } : {});
    return safeEvent;
  };
}

export const appendAudit = createAuditWriter();
export const initializeAudit = () => AuditEvent.init();

export async function listAuditEvents({ entityType, action, actorRole, limit = 100 } = {}) {
  const filter = {};
  if (typeof entityType === 'string' && entityType) filter.entityType = entityType;
  if (typeof action === 'string' && action) filter.action = action;
  if (typeof actorRole === 'string' && actorRole) filter.actorRole = actorRole;
  const safeLimit = Math.min(Math.max(Number.isInteger(limit) ? limit : 100, 1), 200);
  const rows = await AuditEvent.find(filter).sort({ occurredAt: -1, _id: -1 }).limit(safeLimit).lean();
  return rows.map(({ _id, ...rest }) => ({ id: String(_id), ...rest }));
}
