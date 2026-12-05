import { AI_AUDIENCE } from '../../../shared/enums.js';
import { aiReportContentSchema } from './contracts.js';
import { invalidOutput } from './tools.js';

const HTML_TAG_PATTERN = /<\/?[a-z][a-z0-9-]*\b[^>]*>/i;
const UNSAFE_URL_PATTERN = /\b(?:https?:\/\/|javascript:|data:text\/html)/i;

function isSafePlainText(text) {
  return typeof text === 'string' && !HTML_TAG_PATTERN.test(text) && !UNSAFE_URL_PATTERN.test(text);
}

/**
 * Validates model-authored report content against schema, audience rules,
 * authorized evidence IDs, allowed field/document targets, and plain-text safety.
 */
export function validateReport(content, snapshot, audience) {
  let value = content;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      throw invalidOutput();
    }
  }

  const result = aiReportContentSchema.safeParse(value);
  if (!result.success) throw invalidOutput();
  const report = result.data;

  if (audience === AI_AUDIENCE.APPLICANT && report.correctionDrafts.length > 0) {
    throw invalidOutput();
  }

  const textBlocks = [
    report.summary,
    ...report.findings.map((item) => item.message),
    ...report.correctionDrafts.map((item) => item.message),
    ...report.limitations
  ];
  if (textBlocks.some((text) => !isSafePlainText(text))) {
    throw invalidOutput();
  }

  const evidenceIds = new Set(snapshot.evidence.map(({ id }) => id));
  const allowedFields = new Set(snapshot.allowedTargets?.fields || []);
  const allowedDocs = new Set(snapshot.allowedTargets?.documentIds || []);

  for (const item of [...report.findings, ...report.correctionDrafts]) {
    if (item.evidenceIds.some((id) => !evidenceIds.has(id))) throw invalidOutput();
    if (item.target.field && !allowedFields.has(item.target.field)) throw invalidOutput();
    if (item.target.documentId && !allowedDocs.has(item.target.documentId)) throw invalidOutput();
  }

  return report;
}
