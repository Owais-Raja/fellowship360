import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../App.jsx';
import { clearAccessToken } from '../api/client.js';
import fixtures from '../features/schemes/mocks/schemeFixtures.json';
import dashboardExamples from '../../../server/src/modules/reports/fixtures/dashboard-examples.json';

afterEach(() => { cleanup(); vi.restoreAllMocks(); clearAccessToken(); });

it('opens scheme details through the app router and authenticated shared client', async () => {
  clearAccessToken();
  window.history.replaceState({}, '', '/login');
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const data = url.endsWith('/auth/login')
      ? { accessToken: 'integration-token', user: { id: '1', name: 'Synthetic Applicant', role: 'APPLICANT' } }
      : url.endsWith('/dashboard/applicant') ? dashboardExamples['GET /dashboard/applicant'].response200.data
        : url.endsWith('/schemes/NFST') ? fixtures.details.NFST : fixtures.list;
    return { ok: true, json: async () => ({ data }) };
  });
  render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'synthetic@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'SyntheticPassword2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  await screen.findByRole('heading', { name: 'My dashboard' });
  fireEvent.click(screen.getByRole('link', { name: 'Schemes' }));
  await screen.findAllByRole('article');
  fireEvent.click(document.querySelector('a[href="/schemes/NFST"]'));
  expect(await screen.findByRole('heading', { name: 'Who can apply' })).toBeInTheDocument();
  const startLinks = screen.getAllByRole('link', { name: /Start application/i });
  expect(startLinks.length).toBeGreaterThan(0);
  expect(startLinks[0].getAttribute('href')).toMatch(/^\/applications\/new\?cycleId=/);
  for (const [, options] of fetch.mock.calls.filter(([url]) => url.includes('/schemes'))) {
    expect(options.headers.Authorization).toBe('Bearer integration-token');
  }
});
