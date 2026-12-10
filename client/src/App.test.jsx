import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from './App.jsx';

describe('Client starter shell', () => {
  beforeEach(() => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        headers: new Headers({ 'x-request-id': 'test-req-1' }),
        json: () =>
          Promise.resolve({
            data: {
              status: 'ok',
              service: 'tribalscholar-api',
              environment: 'test',
              db: { configured: false, connected: false },
              ai: { enabled: false, provider: 'groq', modelConfigured: false }
            },
            meta: { requestId: 'test-req-1' }
          })
      })
    );
  });

  it('renders the header, the landing page and the demo-data footer without a configuration banner', async () => {
    render(<App />);
    expect(screen.getByText('TribalScholar AI')).toBeInTheDocument();
    expect(screen.queryByText(/Demo configuration — official notification prevails/i)).not.toBeInTheDocument();
    expect(await screen.findByRole('heading', { level: 1, name: /Your ambition\.\s*A world of\s*possibilities\./ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Create an applicant account' })).toHaveAttribute('href', '/login');
    expect(screen.getByText('Prototype using synthetic data. Official scheme notifications prevail.')).toBeInTheDocument();
    // The public page no longer shows internal service status.
    expect(screen.queryByText(/tribalscholar-api/i)).not.toBeInTheDocument();
  });
});
