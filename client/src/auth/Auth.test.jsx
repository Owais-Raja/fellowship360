import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom/vitest';
import { App } from '../App.jsx';
import { SESSION_STORAGE_KEY, clearAccessToken, getAccessToken } from '../api/client.js';
import examples from '../../../server/src/modules/reports/fixtures/dashboard-examples.json';

beforeEach(() => { clearAccessToken(); window.history.replaceState({}, '', '/login'); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); clearAccessToken(); });

it('registers an applicant and clears the session on sign out', async () => {
  const fetch = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => ({
    ok: true,
    json: async () => ({
      data: url.endsWith('/dashboard/applicant')
        ? examples['GET /dashboard/applicant'].response200.data
        : { accessToken: 'test-token', user: { id: '1', name: 'Demo Applicant', email: 'demo@example.test', role: 'APPLICANT' } }
    })
  }));
  render(<App />);
  fireEvent.click(screen.getByRole('button', { name: 'Create an applicant account' }));
  fireEvent.change(screen.getByLabelText('Full name'), { target: { value: 'Demo Applicant' } });
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'demo@example.test' } });
  fireEvent.change(screen.getByLabelText(/^Phone number/), { target: { value: '98765 43210' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'DemoPass#2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Create account' }));
  // A new applicant starts on their dashboard.
  expect(await screen.findByRole('heading', { name: /^Hello, / })).toBeInTheDocument();
  expect(fetch.mock.calls[0][0]).toBe('/api/v1/auth/register');
  // Sign-up asks for name, email, phone and password only; everything else is on My profile.
  expect(JSON.parse(fetch.mock.calls[0][1].body)).toEqual({ name: 'Demo Applicant', email: 'demo@example.test', phone: '98765 43210', password: 'DemoPass#2026' });
  expect(getAccessToken()).toBe('test-token');
  // Sign out lives in the account menu.
  fireEvent.click(screen.getByRole('button', { name: /Demo Applicant/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  expect(getAccessToken()).toBeNull();
});

it('shows authentication errors without creating a session', async () => {
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok: false, status: 401, headers: new Headers(), json: async () => ({ error: { message: 'Email or password is incorrect.' } }) });
  render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'demo@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('alert')).toHaveTextContent('Email or password is incorrect.');
  expect(getAccessToken()).toBeNull();
});

it('holds the session across page reloads for up to 2 days until sign out', async () => {
  const user = { id: '1', name: 'Demo Applicant', email: 'demo@example.test', role: 'APPLICANT' };
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => ({
    ok: true,
    json: async () => {
      if (url.endsWith('/dashboard/applicant')) return { data: examples['GET /dashboard/applicant'].response200.data };
      if (url.endsWith('/auth/me')) return { data: user };
      return { data: { accessToken: 'persisted-token', user } };
    }
  }));

  const firstMount = render(<App />);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'demo@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'DemoPass#2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
  expect(await screen.findByRole('heading', { name: /^Hello, / })).toBeInTheDocument();

  // Simulate a browser reload on /dashboard: clear in-memory state by unmounting and remounting App.
  firstMount.unmount();
  window.history.replaceState({}, '', '/dashboard');
  const secondMount = render(<App />);
  expect(await screen.findByRole('heading', { name: /^Hello, / })).toBeInTheDocument();
  expect(fetchMock.mock.calls.some(([url, opts]) => url.endsWith('/auth/me') && opts.headers.Authorization === 'Bearer persisted-token')).toBe(true);

  fireEvent.click(screen.getByRole('button', { name: /Demo Applicant/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();

  // A reload after manual sign-out stays signed out.
  secondMount.unmount();
  window.history.replaceState({}, '', '/dashboard');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
});

it('drops an expired stored session on reload', async () => {
  window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
    accessToken: 'expired-token',
    user: { id: '1', name: 'Demo Applicant', email: 'demo@example.test', role: 'APPLICANT' },
    expiresAt: Date.now() - 1000
  }));
  window.history.replaceState({}, '', '/dashboard');
  render(<App />);
  expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
  expect(getAccessToken()).toBeNull();
  expect(window.localStorage.getItem(SESSION_STORAGE_KEY)).toBeNull();
});
