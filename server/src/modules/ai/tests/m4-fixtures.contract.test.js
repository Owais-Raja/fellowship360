// M4 O1 contract checks: published snapshot/provider fixtures stay compatible with the lead's
// engine, M2's evaluator and the privacy rules. Offline: scripted provider, no live model.
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { analyseSnapshot } from '../analysis/analyseSnapshot.js';
import { normalizedProviderResponseSchema } from '../analysis/contracts.js';
import { evaluateEligibility, findRuleCheckDiscrepancies, loadDemoFixtures } from '../../schemes/index.js';
import { ERROR_CODES } from '../../../shared/enums.js';

const read = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), 'utf8'));
const { scenarios } = read('../snapshots/fixtures/snapshot-examples.json');
const providerExamples = read('../providers/fixtures/provider-generate-examples.json');
const { schemes, cycles } = loadDemoFixtures();

const scripted = (...responses) => {
  const requests = [];
  return { requests, generate: async (request) => { requests.push(request); return structuredClone(responses.shift()); } };
};
const run = (scenario, provider) => analyseSnapshot({ snapshot: scenario.snapshot, audience: scenario.audience, provider, signal: new AbortController().signal });

// Rebuild declared inputs from APPLICATION_FIELD evidence, then re-evaluate with M2.
function evaluate(snapshot) {
  const inputs = {};
  for (const e of snapshot.evidence.filter((x) => x.kind === 'APPLICATION_FIELD')) {
    const [group, key] = e.field.split('.');
    (inputs[group] ||= {})[key] = e.value;
  }
  return evaluateEligibility({
    scheme: schemes.find((s) => s.code === snapshot.schemeCode),
    cycle: cycles.find((c) => c.id === snapshot.cycleId),
    inputs,
    inputSource: 'DECLARED'
  });
}

describe('M4 snapshot fixtures', () => {
  it.each(Object.entries(scenarios))('%s: rule outcomes match the M2 evaluator exactly', (_, { snapshot }) => {
    expect(findRuleCheckDiscrepancies(snapshot.ruleChecks, evaluate(snapshot))).toEqual([]);
  });

  it.each(Object.entries(scenarios))('%s: ids are unique and targets reference real evidence', (_, { snapshot }) => {
    const ids = snapshot.evidence.map((e) => e.id);
    expect(new Set(ids).size).toBe(ids.length);
    const fields = new Set(snapshot.evidence.filter((e) => e.kind === 'APPLICATION_FIELD').map((e) => e.field));
    const docs = new Set(snapshot.evidence.filter((e) => e.kind === 'DOCUMENT').map((e) => e.documentId));
    snapshot.allowedTargets.fields.forEach((f) => expect(fields.has(f)).toBe(true));
    snapshot.allowedTargets.documentIds.forEach((d) => expect(docs.has(d)).toBe(true));
  });

  it('applicant snapshots contain no officer-only evidence or identity data', () => {
    for (const scenario of Object.values(scenarios).filter((s) => s.audience === 'APPLICANT')) {
      const text = JSON.stringify(scenario.snapshot);
      expect(scenario.snapshot.evidence.some((e) => e.kind === 'REVIEW_NOTE')).toBe(false);
      expect(text).not.toMatch(/internal note|rawText|storageKey|email|Synthetic Applicant/i);
    }
  });

  it('correction snapshots limit allowed targets to the open deficiency scope', () => {
    const { snapshot } = scenarios.applicantCorrection;
    expect(snapshot.allowedTargets).toEqual({
      fields: snapshot.correctionScope.map((d) => d.field),
      documentIds: snapshot.correctionScope.map((d) => d.documentId)
    });
  });

  it('unreadable OCR evidence keeps an unknown value instead of a number', () => {
    const ocr = scenarios.officerUnreadable.snapshot.evidence.find((e) => e.kind === 'OCR_FIELD');
    expect(ocr).toMatchObject({ candidateStatus: 'NOT_FOUND', value: null, confidence: null });
  });

  it('missing-document checklist marks the absent document and it cannot be targeted', () => {
    const { snapshot } = scenarios.officerMissingDocument;
    expect(snapshot.checklist).toContainEqual({ documentType: 'ADMISSION_LETTER', status: 'MISSING' });
    expect(snapshot.allowedTargets.documentIds).not.toContain('doc-admission');
  });
});

describe('M4 provider fixtures with the lead engine (offline, scripted provider)', () => {
  const [toolTurn, finalTurn] = providerExamples.responseMapping.map((r) => r.normalized);

  it('normalized example responses satisfy the engine response schema', () => {
    providerExamples.responseMapping.forEach((r) => expect(normalizedProviderResponseSchema.safeParse(r.normalized).success).toBe(true));
  });

  it('officer mismatch snapshot runs through analyseSnapshot with a tool round and validated report', async () => {
    const provider = scripted(toolTurn, finalTurn);
    const report = await run(scenarios.officerMismatch, provider);
    expect(report.findings[0]).toMatchObject({ code: 'VALUE_MISMATCH', evidenceIds: ['e-pg-percent', 'e-ocr-percentage'] });
    expect(report.correctionDrafts).toHaveLength(1);
    expect(report.promptVersion).toBe('review-v2');
    expect(report.toolTrace).toEqual([{ name: 'readRuleChecks', checkIds: ['NFST.ROOT'] }]);
    expect(report.usage.totalTokens).toBe(1251 + 1710);
    // The model only sees evidence metadata; values come through tools.
    expect(provider.requests[0].messages[1].content).not.toContain('96.4');
    expect(JSON.parse(provider.requests[1].messages.at(-1).content)[0]).toMatchObject({ checkId: 'NFST.ROOT', outcome: 'PASS' });
  });

  it('applicant correction scope: an officer-style draft or out-of-scope target is rejected', async () => {
    const content = JSON.parse(finalTurn.content);
    await expect(run(scenarios.applicantCorrection, scripted({ type: 'final', content }))).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
    const outOfScope = { ...content, correctionDrafts: [], findings: [{ ...content.findings[0], target: { field: 'profile.category' } }] };
    await expect(run(scenarios.applicantCorrection, scripted({ type: 'final', content: outOfScope }))).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
    const ok = { ...content, correctionDrafts: [] };
    await expect(run(scenarios.applicantCorrection, scripted({ type: 'final', content: ok }))).resolves.toMatchObject({ promptVersion: 'check-v2' });
  });

  it('applicant snapshot tools cannot read officer-only evidence ids', async () => {
    const call = { type: 'tool_calls', toolCalls: [{ id: 'c1', name: 'readEvidence', arguments: { evidenceIds: ['e-review-note-1'] } }] };
    await expect(run(scenarios.applicantDraft, scripted(call))).rejects.toMatchObject({ code: 'AI_INVALID_OUTPUT' });
  });

  it('documents only known error codes in the transport error mapping', () => {
    providerExamples.errorMapping.forEach((m) => expect(Object.values(ERROR_CODES)).toContain(m.throws.code));
  });
});
