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

  it('renders demo policy banner and starter heading', async () => {
    render(<App />);
    expect(screen.getByText(/Demo configuration — official notification prevails/i)).toBeInTheDocument();
    expect(await screen.findByText(/tribalscholar-api/i)).toBeInTheDocument();
  });
});
