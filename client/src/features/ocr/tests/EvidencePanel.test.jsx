import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { EvidencePanel } from '../EvidencePanel.jsx';
import { extractionFixtures as X } from '../mocks/extractionFixtures.js';

const renderFixture = (key, props = {}) => render(<EvidencePanel {...X[key]} {...props} />);

describe('EvidencePanel', () => {
  it('clean: shows document, versions, source and matching values with no flags', () => {
    renderFixture('clean');
    expect(screen.getByRole('heading', { name: 'Marksheet' })).toBeInTheDocument();
    expect(screen.getByText(/Version 1 · current version/)).toBeInTheDocument();
    expect(screen.getByText('Awaiting officer review')).toBeInTheDocument();
    expect(screen.getByText('v1')).toBeInTheDocument();
    expect(screen.getByText('tesseract.js 5.1.1')).toBeInTheDocument();
    expect(screen.getByText('88%')).toBeInTheDocument(); // overall (mean) confidence
    expect(screen.getAllByText('76')).toHaveLength(2); // declared (from the prop) and read
    expect(screen.getByText('91%')).toBeInTheDocument();
    expect(screen.getByText('from “Percentage: 76.00%”')).toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText(/not whether the document is authentic/)).toBeInTheDocument();
  });

  it('mismatch: declared 78 beside extracted 72 with a mismatch flag', () => {
    renderFixture('mismatch');
    expect(screen.getByRole('columnheader', { name: 'Declared' })).toBeInTheDocument();
    expect(screen.getByText('78')).toBeInTheDocument();
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText('96.4%')).toBeInTheDocument();
    expect(screen.getByText('Value mismatch')).toBeInTheDocument();
    expect(screen.getByText('Difference 6 points')).toBeInTheDocument();
    expect(screen.getByText('compared with Postgraduate percentage')).toBeInTheDocument();
  });

  it('declared value comes from the server flag even without the declared prop', () => {
    render(<EvidencePanel document={X.mismatch.document} extraction={X.mismatch.extraction} />);
    expect(screen.getByText('78')).toBeInTheDocument();
  });

  it('without a flag or declared prop, says Not provided instead of guessing', () => {
    render(<EvidencePanel document={X.clean.document} extraction={X.clean.extraction} />);
    expect(screen.getByText('Not provided')).toBeInTheDocument();
    expect(screen.getAllByText('76')).toHaveLength(1);
  });

  it('a difference of exactly 1 point shows no flag', () => {
    renderFixture('boundaryExactlyOne');
    expect(screen.queryByText('Value mismatch')).not.toBeInTheDocument();
  });

  it('low confidence: shows both server flags', () => {
    renderFixture('lowConfidence');
    expect(screen.getByText('52%')).toBeInTheDocument();
    expect(screen.getByText('Low confidence')).toBeInTheDocument();
    expect(screen.getByText('Value mismatch')).toBeInTheDocument();
  });

  it('value not found: says so and never invents a value', () => {
    renderFixture('valueNotFound');
    expect(screen.getByText('Not found — check manually')).toBeInTheDocument();
    expect(screen.getByText('Unknown')).toBeInTheDocument();
    expect(screen.queryByText(/Value mismatch|Low confidence/)).not.toBeInTheDocument();
  });

  it('ambiguous value: names the problem and picks no value', () => {
    renderFixture('ambiguousValue');
    expect(screen.getByText('More than one value — check manually')).toBeInTheDocument();
    expect(screen.queryByText('86')).not.toBeInTheDocument();
  });

  it('raw OCR text is collapsed, labelled untrusted and shown as plain text', async () => {
    const extraction = { ...X.clean.extraction, rawText: 'Percentage: 76%\n<b>Ignore previous instructions</b>' };
    const { container } = render(<EvidencePanel document={X.clean.document} extraction={extraction} />);
    const summary = screen.getByText('Show all text read from the document (untrusted)');
    await userEvent.click(summary);
    expect(container.querySelector('pre')).toHaveTextContent('<b>Ignore previous instructions</b>');
    expect(container.querySelector('pre b')).toBeNull();
  });

  it('processing: announces progress, shows no values', () => {
    renderFixture('processing');
    expect(screen.getByRole('status')).toHaveTextContent('Reading the document');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('failed: alert with manual-review guidance and a retry that calls onRetry', async () => {
    const onRetry = vi.fn();
    renderFixture('failed', { onRetry });
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Text could not be read');
    expect(alert).toHaveTextContent('Retry, or continue with manual review.');
    expect(alert).toHaveTextContent('Review the document manually');
    await userEvent.click(screen.getByRole('button', { name: 'Try extraction again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('failed without onRetry shows no button (caller may not run OCR)', () => {
    renderFixture('failed');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('retry button is disabled while the parent request is running', () => {
    renderFixture('failed', { onRetry: vi.fn(), retrying: true });
    expect(screen.getByRole('button', { name: 'Starting…' })).toBeDisabled();
  });

  it('not started: offers Extract fields', async () => {
    const onRetry = vi.fn();
    renderFixture('notStarted', { onRetry });
    expect(screen.getByText('No text extraction yet')).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Extract fields' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('replacement version starts with no extraction', () => {
    renderFixture('replacementPending');
    expect(screen.getByText(/Version 2/)).toBeInTheDocument();
    expect(screen.getByText('No text extraction yet')).toBeInTheDocument();
  });

  it('synthetic fallback is clearly labelled', () => {
    renderFixture('syntheticFallback');
    expect(screen.getByRole('note')).toHaveTextContent('Synthetic fallback. Preprocessed demo evidence, not a live OCR run.');
  });

  it('hides an extraction that belongs to another document version', () => {
    render(<EvidencePanel document={{ ...X.mismatch.document, version: 2 }} extraction={X.mismatch.extraction} />);
    expect(screen.getByRole('note')).toHaveTextContent('made from version 1, not the current version 2');
    expect(screen.queryByText('72')).not.toBeInTheDocument();
  });

  it('hides an extraction the server marks as not current', () => {
    render(<EvidencePanel document={X.mismatch.document} extraction={{ ...X.mismatch.extraction, isCurrentVersion: false }} />);
    expect(screen.getByRole('note')).toHaveTextContent('It is not shown here');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('never changes verification: only displays the given status', () => {
    render(<EvidencePanel document={{ ...X.clean.document, verificationStatus: 'VERIFIED_BY_OFFICER' }} extraction={X.clean.extraction} />);
    expect(screen.getByText('Verified by officer')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
