// M6 D4 — the panels against REAL server responses, not our own mocks.
// mocks/realReports.json was captured from Member 4's offline end-to-end journey
// (server/src/modules/ai/tests/m4-journey.integration.test.js): the real OCR and AI services and
// routes, with the model's reply stubbed. So the SHAPE is the server's, the wording is not a live model's.
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AiAnalysisPanel } from '../AiAnalysisPanel.jsx';
import { APPLICANT_VISIBLE_EVIDENCE_KINDS, deriveAiPanelState } from '../panelContract.js';
import { EvidencePanel } from '../../ocr/EvidencePanel.jsx';
import real from '../mocks/realReports.json';

afterEach(cleanup);

const panel = (report, props = {}) => render(
  <AiAnalysisPanel report={report} state={deriveAiPanelState({ report })} audience={report.audience} {...props} />
);

describe('officer analysis (real server shape)', () => {
  const report = real.officerAnalysis;

  it('shows the summary, the finding, the limits and the checklist', () => {
    panel(report, { onUseDraft: vi.fn() });
    expect(screen.getByText(report.summary)).toBeInTheDocument();
    expect(screen.getByText(report.findings[0].message)).toBeInTheDocument();
    expect(screen.getByText(report.limitations[0])).toBeInTheDocument();
    expect(document.body).not.toHaveTextContent(/undefined|\[object Object\]|NaN/);
  });

  it('is labelled with the provider and model, and is not called a fixture', () => {
    panel(report);
    expect(document.body).not.toHaveTextContent(/Fixture — not live AI output/);
    expect(document.body).toHaveTextContent(report.provider);
    expect(document.body).toHaveTextContent(report.model);
  });

  it('shows the internal officer note to the officer, labelled as internal', () => {
    panel(report);
    expect(screen.getAllByText('Officer note (internal)').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Synthetic internal note/).length).toBeGreaterThan(0);
  });

  it('every evidence id cited by a finding or draft exists in the report', () => {
    const ids = new Set(report.evidence.map((item) => item.id));
    for (const item of [...report.findings, ...report.correctionDrafts]) {
      for (const id of item.evidenceIds) expect(ids.has(id), id).toBe(true);
    }
  });

  it('Use draft passes the draft to the parent and does nothing else', async () => {
    const onUseDraft = vi.fn();
    panel(report, { onUseDraft });
    await userEvent.click(screen.getByRole('button', { name: /Use draft/ }));
    expect(onUseDraft).toHaveBeenCalledTimes(1);
    expect(onUseDraft.mock.calls[0][0]).toMatchObject({ target: { field: 'academics.pgPercent' } });
  });

  it('a finding target opens through the parent callback, never as a link from model text', async () => {
    const onOpenTarget = vi.fn();
    panel(report, { onOpenTarget });
    const open = screen.getAllByRole('button').find((button) => /academics\.pgPercent|marksheet|Open/i.test(button.textContent));
    expect(open).toBeDefined();
    await userEvent.click(open);
    expect(onOpenTarget).toHaveBeenCalled();
    expect(document.querySelector('a[href^="http"]')).toBeNull();
  });
});

describe('stale analysis (real server shape)', () => {
  it('warns, and the draft cannot be used', () => {
    const report = real.officerStale;
    expect(report.isStale).toBe(true);
    panel(report, { onUseDraft: vi.fn() });
    expect(screen.getByRole('alert')).toHaveTextContent(/out of date/);
    const use = screen.queryByRole('button', { name: /Use draft/ });
    if (use) expect(use).toBeDisabled();
  });
});

describe('applicant check (real server shape)', () => {
  const report = real.applicantCheck;

  it('has no drafts and no Use draft button', () => {
    expect(report.correctionDrafts).toEqual([]);
    panel(report, { onUseDraft: vi.fn() });
    expect(screen.queryByRole('button', { name: /Use draft/ })).toBeNull();
    expect(screen.getByText(report.summary)).toBeInTheDocument();
  });

  it('contains only evidence kinds the panel may show an applicant, and shows the document rows', () => {
    expect(report.evidence.filter((item) => !APPLICANT_VISIBLE_EVIDENCE_KINDS.includes(item.kind))).toEqual([]);
    panel(report);
    expect(screen.getAllByText('Uploaded document').length).toBeGreaterThan(0);
    expect(screen.getAllByText(/MARKSHEET: PENDING_REVIEW/).length).toBeGreaterThan(0);
  });

  it('an internal officer note never reaches an applicant screen, even if it leaked into the report', () => {
    const leaked = { ...report, evidence: [...report.evidence, ...real.officerAnalysis.evidence.filter((item) => item.kind === 'REVIEW_NOTE')] };
    expect(leaked.evidence.some((item) => item.kind === 'REVIEW_NOTE')).toBe(true);
    panel(leaked);
    expect(screen.queryByText(/Synthetic internal note/)).toBeNull();
  });
});

describe('extraction (real server shape)', () => {
  it('EvidencePanel shows the extracted value and the mismatch with the declared value', () => {
    const extraction = real.extraction;
    expect(extraction.flags[0]).toMatchObject({ code: 'VALUE_MISMATCH', declaredValue: 78 });
    render(<EvidencePanel document={{ id: extraction.documentId, type: 'MARKSHEET', version: extraction.documentVersion }} extraction={extraction} />);
    expect(document.body).toHaveTextContent('72');
    expect(document.body).toHaveTextContent('78');
    expect(document.body).not.toHaveTextContent(/undefined|\[object Object\]|NaN/);
  });
});
