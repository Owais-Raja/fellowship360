import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { App } from '../App.jsx';
import { clearAccessToken } from '../api/client.js';
import { AuthContext } from '../auth/AuthContext.js';
import { useUnsavedChangesWarning } from '../features/applications/useUnsavedChangesWarning.js';
import fixtures from '../features/schemes/mocks/schemeFixtures.json';
import { Layout } from './Layout.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  clearAccessToken();
});

const applicant = { id: 'u1', name: 'Synthetic Applicant', email: 'applicant@example.test', role: 'APPLICANT' };

function mockApi(user = applicant) {
  return vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => ({
    ok: true,
    json: async () => ({ data: url.endsWith('/auth/login') ? { accessToken: 'shell-token', user } : fixtures.list })
  }));
}

function signIn() {
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'applicant@example.test' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'SyntheticPassword2026' } });
  fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
}

describe('routing in the shell', () => {
  it('returns to the page that asked for sign-in', async () => {
    mockApi();
    window.history.replaceState({}, '', '/schemes');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
    signIn();
    expect(await screen.findByRole('heading', { name: 'Schemes' })).toBeInTheDocument();
    expect(window.location.pathname).toBe('/schemes');
  });

  it('shows "Page not found" for an unknown address instead of silently redirecting', async () => {
    mockApi();
    window.history.replaceState({}, '', '/applicatons');
    render(<App />);
    expect(await screen.findByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to the home page' })).toHaveAttribute('href', '/');
    expect(window.location.pathname).toBe('/applicatons');
  });

  it('signs a user in to their own home, not to another role’s page that asked for sign-in', async () => {
    mockApi();
    window.history.replaceState({}, '', '/officer/review');
    render(<App />);
    signIn();
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
    expect(screen.queryByText('You do not have access to this page.')).not.toBeInTheDocument();
  });

  it('explains a page for another role and links to the user’s own dashboard', async () => {
    mockApi();
    window.history.replaceState({}, '', '/login');
    render(<App />);
    signIn();
    await waitFor(() => expect(window.location.pathname).toBe('/dashboard'));
    act(() => {
      window.history.pushState({}, '', '/officer/review');
      window.dispatchEvent(new PopStateEvent('popstate'));
    });
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('You do not have access to this page.');
    expect(within(alert).getByRole('link', { name: 'Go to your dashboard' })).toHaveAttribute('href', '/dashboard');
  });
});

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function DirtyPage() {
  useUnsavedChangesWarning(true);
  return <h1>Application with unsaved edits</h1>;
}

function renderShell({ user = applicant, signOut = vi.fn(), at = '/dashboard', page = <h1>My dashboard</h1> } = {}) {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AuthContext.Provider value={{ user, signOut }}>
        <MemoryRouter initialEntries={[at]}>
          <Where />
          <Routes>
            <Route element={<Layout />}>
              <Route path="*" element={page} />
            </Route>
          </Routes>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider>
  );
  return { signOut };
}

describe('header', () => {
  it('marks the current page, has one main landmark and a skip link', () => {
    renderShell();
    expect(screen.getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: 'My applications' })).not.toHaveAttribute('aria-current');
    expect(screen.getAllByRole('main')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Skip to main content' })).toHaveAttribute('href', '#main-content');
  });

  it('opens the account menu, closes it with Escape and returns focus to the button', () => {
    renderShell();
    const button = screen.getByRole('button', { name: /Synthetic Applicant/ });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('link', { name: 'My profile' })).toHaveAttribute('href', '/account');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('link', { name: 'My profile' })).toBeNull();
    expect(button).toHaveFocus();
  });

  it('signs out from the account menu and goes to sign-in', () => {
    const { signOut } = renderShell();
    fireEvent.click(screen.getByRole('button', { name: /Synthetic Applicant/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('where')).toHaveTextContent('/login');
  });

  it('shows the mobile menu only when opened', () => {
    renderShell();
    const menu = screen.getByRole('button', { name: 'Menu' });
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);
    fireEvent.click(menu);
    expect(menu).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(2);
    fireEvent.click(menu);
    expect(screen.getAllByRole('navigation', { name: 'Main' })).toHaveLength(1);
  });

  it('gives reviewers their own navigation and shows Admin only to admins', () => {
    renderShell({ user: { id: 'o1', name: 'Synthetic Officer', role: 'OFFICER' }, at: '/officer/dashboard' });
    expect(['Today', 'Cases', 'Merit rankings', 'Scheme rules'].map((name) => screen.getByRole('link', { name }).getAttribute('href')))
      .toEqual(['/officer/dashboard', '/officer/cases', '/officer/merit', '/schemes']);
    expect(screen.queryByRole('link', { name: 'Review queue' })).toBeNull();
    expect(screen.getByRole('link', { name: 'TribalScholar AI' })).toHaveAttribute('href', '/officer/dashboard');
    expect(screen.queryByRole('link', { name: 'My applications' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Admin' })).toBeNull();

    cleanup();
    renderShell({ user: { id: 'a1', name: 'Synthetic Admin', role: 'ADMIN' }, at: '/officer/dashboard' });
    expect(screen.getByRole('link', { name: 'Admin' })).toHaveAttribute('href', '/admin');
  });
});

describe('unsaved changes guard', () => {
  it('asks before leaving a page with unsaved edits, and stays when asked to', () => {
    renderShell({ at: '/applications/app-1', page: <DirtyPage /> });
    fireEvent.click(screen.getByRole('link', { name: 'Schemes' }));
    const dialog = screen.getByRole('dialog', { name: 'Leave without saving?' });
    expect(dialog).toHaveAttribute('open');
    expect(screen.getByTestId('where')).toHaveTextContent('/applications/app-1');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Stay on this page' }));
    expect(dialog).not.toHaveAttribute('open');
    expect(screen.getByTestId('where')).toHaveTextContent('/applications/app-1');
  });

  it('leaves only after confirmation', () => {
    renderShell({ at: '/applications/app-1', page: <DirtyPage /> });
    fireEvent.click(screen.getByRole('link', { name: 'Schemes' }));
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
    expect(screen.getByTestId('where')).toHaveTextContent('/schemes');
  });

  it('also guards sign out', () => {
    const { signOut } = renderShell({ at: '/applications/app-1', page: <DirtyPage /> });
    fireEvent.click(screen.getByRole('button', { name: /Synthetic Applicant/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Leave without saving' }));
    expect(signOut).toHaveBeenCalledTimes(1);
  });

  it('does not interrupt navigation when nothing is unsaved', () => {
    renderShell();
    fireEvent.click(screen.getByRole('link', { name: 'Schemes' }));
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByTestId('where')).toHaveTextContent('/schemes');
  });
});
