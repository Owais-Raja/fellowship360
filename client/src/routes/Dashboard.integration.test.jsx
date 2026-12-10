import { afterEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../App.jsx';
import { clearAccessToken } from '../api/client.js';
import examples from '../../../server/src/modules/reports/fixtures/dashboard-examples.json';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearAccessToken();
});

it('signs applicants in to their dashboard and shows applicant navigation', async () => {
  clearAccessToken();
  window.history.replaceState({}, '', '/login');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const data = url.endsWith('/auth/login')
      ? { accessToken: 'app-token', user: { id: 'u1', name: 'Synthetic Applicant', role: 'APPLICANT' } }
      : url.endsWith('/dashboard/applicant')
        ? examples['GET /dashboard/applicant'].response200.data
        : {};
    return { ok: true, json: async () => ({ data }) };
  });

  render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'applicant@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'SyntheticPassword2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  // Sign-in lands on the applicant's home.
  expect(await screen.findByRole('heading', { name: 'My dashboard' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/dashboard');

  const dashLink = screen.getByRole('link', { name: 'Dashboard' });
  expect(dashLink.getAttribute('href')).toBe('/dashboard');
  expect(screen.queryByRole('link', { name: 'Overview' })).not.toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'TribalScholar AI' })).toHaveAttribute('href', '/dashboard');
  fireEvent.click(dashLink);

  expect(await screen.findByRole('heading', { name: 'My dashboard' })).toBeInTheDocument();
  expect(await screen.findByTestId('total-applications')).toHaveTextContent('1');
});

it('redirects signed-in applicants away from / to /dashboard without showing API status', async () => {
  clearAccessToken();
  window.history.replaceState({}, '', '/login');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const data = url.endsWith('/auth/login')
      ? { accessToken: 'app-token', user: { id: 'u1', name: 'Synthetic Applicant', role: 'APPLICANT' } }
      : url.endsWith('/dashboard/applicant')
        ? examples['GET /dashboard/applicant'].response200.data
        : {};
    return { ok: true, json: async () => ({ data }) };
  });

  render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'applicant@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'SyntheticPassword2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('heading', { name: 'My dashboard' })).toBeInTheDocument();

  fireEvent.click(screen.getByRole('link', { name: 'TribalScholar AI' }));
  expect(await screen.findByRole('heading', { name: 'My dashboard' })).toBeInTheDocument();
  expect(screen.queryByText(/API Starter Status/i)).not.toBeInTheDocument();

  window.history.pushState({}, '', '/');
  fireEvent(window, new PopStateEvent('popstate'));
  expect(await screen.findByRole('heading', { name: 'My dashboard' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/dashboard');
  expect(screen.queryByText(/API Starter Status/i)).not.toBeInTheDocument();
});

it('mounts the officer dashboard route for officers', async () => {
  clearAccessToken();
  window.history.replaceState({}, '', '/login');
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
    const data = url.endsWith('/auth/login')
      ? { accessToken: 'off-token', user: { id: 'o1', name: 'Synthetic Officer', role: 'OFFICER' } }
      : url.endsWith('/dashboard/officer')
        ? examples['GET /dashboard/officer'].response200.data
        : {};
    return { ok: true, json: async () => ({ data }) };
  });

  render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'officer@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'SyntheticPassword2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  // Sign-in lands on the officer's home, not the public landing page.
  expect(await screen.findByRole('heading', { name: 'Officer dashboard' })).toBeInTheDocument();
  expect(window.location.pathname).toBe('/officer/dashboard');

  const dashLink = screen.getByRole('link', { name: 'Dashboard' });
  expect(dashLink.getAttribute('href')).toBe('/officer/dashboard');
  expect(screen.getByRole('link', { name: 'Review queue' })).toHaveAttribute('href', '/officer/review');
  expect(screen.getByRole('link', { name: 'TribalScholar AI' })).toHaveAttribute('href', '/officer/dashboard');
  expect(screen.queryByRole('link', { name: 'My applications' })).not.toBeInTheDocument();
  fireEvent.click(dashLink);
  expect(await screen.findByTestId('workload-awaitingReview')).toHaveTextContent('2');
});
