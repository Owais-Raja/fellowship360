import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { AI_AUDIENCE, ERROR_CODES } from '../../../../shared/enums.js';
import { analyseSnapshot } from '../analyseSnapshot.js';
import { aiReportContentSchema, normalizedProviderResponseSchema, PROMPT_VERSIONS } from '../contracts.js';

const examples = JSON.parse(
  readFileSync(new URL('../../evaluation/cases/day1-examples.json', import.meta.url), 'utf8')
);

describe('AI analysis interface with explicit provider fixtures', () => {
  it('returns officer report contract shape with promptVersion and valid content', async () => {
    const result = await analyseSnapshot({
      snapshot: examples.officerMismatchExample.snapshot,
      audience: AI_AUDIENCE.OFFICER,
      provider: { generate: async () => examples.providerGenerateDtoExample.finalTurnResponse }
    });

    expect(result.promptVersion).toBe(PROMPT_VERSIONS.OFFICER);
    expect(result.correctionDrafts.length).toBeGreaterThan(0);
    const { summary, findings, correctionDrafts, limitations } = result;
    const content = { summary, findings, correctionDrafts, limitations };
    expect(aiReportContentSchema.parse(content)).toBeTruthy();
    expect(Array.isArray(result.toolTrace)).toBe(true);
    expect(result.usage).toEqual({ promptTokens: 380, completionTokens: 120, totalTokens: 500 });
  });

  it('always returns empty correctionDrafts for APPLICANT audience', async () => {
    const result = await analyseSnapshot({
      snapshot: examples.applicantPreflightExample.snapshot,
      audience: AI_AUDIENCE.APPLICANT,
      provider: { generate: async () => ({ type: 'final', content: { summary: 'Explicit clean-case fixture.', findings: [], correctionDrafts: [], limitations: ['Fixture, not a live model.'] } }) }
    });

    expect(result.promptVersion).toBe(PROMPT_VERSIONS.APPLICANT);
    expect(result.correctionDrafts).toEqual([]);
  });

  it('rejects aborted signals with AI_TIMEOUT', async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(
      analyseSnapshot({
        snapshot: examples.officerMismatchExample.snapshot,
        audience: AI_AUDIENCE.OFFICER,
        signal: controller.signal
      })
    ).rejects.toMatchObject({
      statusCode: 504,
      code: ERROR_CODES.AI_TIMEOUT
    });
  });

  it('validates normalized provider.generate DTO fixtures', () => {
    const { toolCallTurnResponse, finalTurnResponse } = examples.providerGenerateDtoExample;

    expect(normalizedProviderResponseSchema.parse(toolCallTurnResponse).type).toBe('tool_calls');
    const parsedFinal = normalizedProviderResponseSchema.parse(finalTurnResponse);
    expect(parsedFinal.type).toBe('final');
    expect(aiReportContentSchema.parse(parsedFinal.content)).toBeTruthy();
  });
});
