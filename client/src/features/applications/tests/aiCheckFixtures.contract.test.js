// @vitest-environment node
// The AI-check fixtures are hand-written (M4 is not merged), so they are held to
// the real contract instead: the server's validateReport, the OpenAPI field list
// and the recorded M3 application they refer to.
import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { validateReport } from '../../../../../server/src/modules/ai/analysis/validateReport.js';
import fixtures from '../mocks/applicationFixtures.json';
import { aiCheckReports } from '../mocks/aiCheckFixtures.js';

async function openApiRequiredFields() {
  const text = await readFile(new URL('../../../../../docs/openapi.yaml', import.meta.url), 'utf8');
  const block = text.slice(text.indexOf('    AiReportData:'));
  const required = block.slice(block.indexOf('required:'), block.indexOf('properties:'));
  return [...required.matchAll(/^\s+- (\w+)$/gm)].map((match) => match[1]);
}

describe('AI-check fixtures follow the contract', () => {
  for (const [name, { state, data }] of Object.entries(aiCheckReports)) {
    it(`${name} passes the server validator for the APPLICANT audience`, () => {
      const application = fixtures['GET /applications/:id'][state].data;
      const snapshot = {
        evidence: data.evidence,
        allowedTargets: { fields: application.requirements.fields, documentIds: application.documents.map((doc) => doc.id) }
      };
      const { summary, findings, correctionDrafts, limitations } = data;
      expect(() => validateReport({ summary, findings, correctionDrafts, limitations }, snapshot, 'APPLICANT')).not.toThrow();
      expect(data.audience).toBe('APPLICANT');
      expect([data.applicationId, data.applicationRevision, data.schemeVersion])
        .toEqual([application.id, application.revision, application.schemeVersion]);
    });
  }

  it('every report has exactly the fields OpenAPI requires', async () => {
    const required = await openApiRequiredFields();
    expect(required.length).toBeGreaterThan(10);
    for (const { data } of Object.values(aiCheckReports)) expect(Object.keys(data).sort()).toEqual([...required].sort());
  });
});
