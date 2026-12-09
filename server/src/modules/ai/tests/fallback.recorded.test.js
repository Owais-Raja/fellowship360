import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { aiReportContentSchema } from '../analysis/contracts.js';

const FILE = new URL('../evaluation/runs/fallback/recorded-demo-fallback.json', import.meta.url);
const raw = () => readFileSync(FILE, 'utf8');
const load = () => JSON.parse(raw());

describe('recorded demo fallback (labelled, never presented as live)', () => {
  it('is labelled as a recording and says it is not live output', () => {
    const f = load();
    expect(f.label).toMatch(/^RECORDED FALLBACK/);
    expect(f.live).toBe(false);
    expect(f.notice).toMatch(/not live/i);
    expect(new Date(f.recordedAt).toString()).not.toBe('Invalid Date');
    expect(f.provider).toBe('groq');
    expect(f.model).toBeTruthy();
    expect(f.synthetic).toBe(true);
  });

  it.each(['applicant', 'officer'])('%s report keeps the real server shape and passes the lead schema', (who) => {
    const { report } = load().reports[who];
    expect(report.audience).toBe(who.toUpperCase());
    expect(report.status).toBe('COMPLETED');
    expect(report.cached).toBe(false);
    const content = aiReportContentSchema.parse({
      summary: report.summary, findings: report.findings, correctionDrafts: report.correctionDrafts, limitations: report.limitations
    });
    expect(content.findings.length).toBeGreaterThan(0);
    const ids = new Set(report.evidence.map((e) => e.id));
    for (const item of [...report.findings, ...report.correctionDrafts]) {
      for (const id of item.evidenceIds) expect(ids.has(id), `${who}: evidence ${id} resolves`).toBe(true);
    }
  });

  it('applicant report has no correction drafts and no officer notes', () => {
    const { report } = load().reports.applicant;
    expect(report.correctionDrafts).toEqual([]);
    expect(report.evidence.some((e) => e.kind === 'REVIEW_NOTE')).toBe(false);
  });

  it('officer report shows the declared 78 versus OCR 72 mismatch with both sources and a draft', () => {
    const f = load();
    const { report } = f.reports.officer;
    const mismatch = report.findings.find((x) => x.evidenceIds.some((i) => i.startsWith('field:')) && x.evidenceIds.some((i) => i.startsWith('ocr:')));
    expect(mismatch).toBeTruthy();
    expect(report.correctionDrafts.length).toBeGreaterThan(0);
    expect(f.ocr.declared).toBe(78);
    expect(f.ocr.extracted).toBe(72);
  });

  it('contains no secrets, tokens or email addresses', () => {
    const text = raw();
    expect(text).not.toMatch(/gsk_[A-Za-z0-9]/);
    expect(text).not.toMatch(/Bearer\s/i);
    expect(text).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(text).not.toMatch(/accessToken|passwordHash|AI_API_KEY/);
  });
});
