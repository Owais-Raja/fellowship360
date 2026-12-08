import { z } from 'zod';
import { AI_AUDIENCE, AI_FINDING_PRIORITY } from '../../../shared/enums.js';

export const PROMPT_VERSIONS = Object.freeze({
  [AI_AUDIENCE.APPLICANT]: 'check-v2',
  [AI_AUDIENCE.OFFICER]: 'review-v2'
});

export const DEFAULT_AI_LIMITS = Object.freeze({
  maxModelCalls: 3,
  maxToolRounds: 2,
  maxToolInvocations: 6,
  timeoutMs: 30000
});

export const aiTargetSchema = z
  .object({
    field: z.string().min(1).optional(),
    documentId: z.string().min(1).optional()
  }).strict()
  .refine((target) => Boolean(target.field || target.documentId), {
    message: 'Target must specify field or documentId'
  });

export const aiFindingSchema = z.object({
  code: z.string().min(1),
  priority: z.enum([AI_FINDING_PRIORITY.INFO, AI_FINDING_PRIORITY.REVIEW]),
  message: z.string().min(1),
  target: aiTargetSchema,
  evidenceIds: z.array(z.string().min(1)).min(1)
}).strict();

export const aiCorrectionDraftSchema = z.object({
  target: aiTargetSchema,
  message: z.string().min(1),
  evidenceIds: z.array(z.string().min(1)).min(1)
}).strict();

export const aiReportContentSchema = z.object({
  summary: z.string().min(1),
  findings: z.array(aiFindingSchema),
  correctionDrafts: z.array(aiCorrectionDraftSchema),
  limitations: z.array(z.string().min(1))
}).strict();

/**
 * Normalized provider.generate({ messages, tools, signal }) DTO agreed with Member 3.
 * Member 3 owns provider transport implementations; Lead owns analysis orchestration.
 */
export const normalizedToolCallSchema = z.object({
  id: z.string().min(1),
  name: z.enum(['readEvidence', 'readRuleChecks']),
  arguments: z.record(z.unknown())
});

export const normalizedProviderResponseSchema = z.object({
  type: z.enum(['tool_calls', 'final']),
  toolCalls: z.array(normalizedToolCallSchema).optional(),
  content: z.unknown().optional(),
  usage: z
    .object({
      promptTokens: z.number().int().nonnegative().optional(),
      completionTokens: z.number().int().nonnegative().optional(),
      totalTokens: z.number().int().nonnegative().optional()
    })
    .optional()
});
