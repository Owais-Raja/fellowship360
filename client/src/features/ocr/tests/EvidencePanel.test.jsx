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
    expect(screen.getByText('tesseract.js')).toBeInTheDocument();
    expect(screen.getAllByText('76')).toHaveLength(2);
    expect(screen.getByText('91%')).toBeInTheDocument();
    expect(screen.getByText('None')).toBeInTheDocument();
    expect(screen.getByText(/not whether the document is authentic/)).toBeInTheDocument();
  });

  it('mismatch: declared 78 beside extracted 72 with a mismatch flag', () => {
    renderFixture('mismatch');
    expect(screen.getByRole('columnheader', { name: 'Declared' })).toBeInTheDocument();
    expect(screen.getByText('78')).toBeInTheDocument();
    expect(screen.getByText('72')).toBeInTheDocument();
    expect(screen.getByText('Value mismatch')).toBeInTheDocument();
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
    expect(screen.getByRole('note')).toHaveTextContent('made from version 1, not version 2');
    expect(screen.queryByText('72')).not.toBeInTheDocument();
  });

  it('never changes verification: only displays the given status', () => {
    render(<EvidencePanel document={{ ...X.clean.document, verificationStatus: 'VERIFIED_BY_OFFICER' }} extraction={X.clean.extraction} />);
    expect(screen.getByText('Verified by officer')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
