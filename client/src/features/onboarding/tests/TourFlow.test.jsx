import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import '@testing-library/jest-dom/vitest';
import { Link, MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AuthContext } from '../../../auth/AuthContext.js';
import { TourProvider } from '../TourProvider.jsx';
import { HelpMenu } from '../HelpMenu.jsx';
import { activeMarker, readCache } from '../persistence.js';
import { applicantWelcome } from '../tours/applicantWelcome.js';

const TOTAL = applicantWelcome.steps.length;
const applicant = { id: 'u1', name: 'Synthetic Applicant', role: 'APPLICANT' };

// jsdom has no layout: give every element a box so "is it on screen" is true.
beforeEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ top: 120, left: 80, width: 200, height: 48, right: 280, bottom: 168, x: 80, y: 120, toJSON() {} });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const Where = () => <p data-testid="where">{useLocation().pathname}</p>;

function Dashboard({ withNextAction = true }) {
  return (
    <div>
      <div data-tour="dash-header"><h1>Hello</h1></div>
      <nav data-tour="nav" aria-label="Main">links</nav>
      {withNextAction ? <div data-tour="next-action">Do this next</div> : null}
      <section data-tour="applications">Your applications</section>
    </div>
  );
}

function fakeApi(initial = {}) {
  const store = { ...initial };
  return {
    store,
    list: vi.fn(async () => ({ tours: { ...store } })),
    save: vi.fn(async (tourId, body) => {
      const old = store[tourId];
      store[tourId] = { tourId, status: body.status, currentStep: body.currentStep, tourVersion: body.tourVersion, rev: (old?.rev ?? 0) + 1, updatedAt: new Date().toISOString() };
      return { applied: true, record: store[tourId] };
    })
  };
}

const record = (over) => ({ tourId: 'applicant-welcome', status: 'in_progress', currentStep: 0, tourVersion: 1, rev: 1, updatedAt: '2026-12-11T00:00:00Z', ...over });

function show({ api = fakeApi(), user = applicant, at = '/dashboard', withNextAction = true, strict = false } = {}) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const Wrap = strict ? StrictMode : ({ children }) => children;
  const tree = (u) => (
    <Wrap><QueryClientProvider client={client}>
      <AuthContext.Provider value={{ user: u }}>
        <MemoryRouter initialEntries={[at]}>
          <Where />
          <TourProvider api={api}>
            <HelpMenu />
            <Link to="/account">Elsewhere</Link>
            <button data-tour="menu-button" type="button">Menu</button>
            <Routes>
              <Route path="/dashboard" element={<Dashboard withNextAction={withNextAction} />} />
              <Route path="/schemes" element={<div data-tour="scheme-list">Schemes</div>} />
              <Route path="/account" element={<div><section data-tour="profile-progress">Profile</section></div>} />
              <Route path="/applications/:id" element={<div><div data-tour="app-header">App</div></div>} />
            </Routes>
          </TourProvider>
        </MemoryRouter>
      </AuthContext.Provider>
    </QueryClientProvider></Wrap>
  );
  const view = render(tree(user));
  return { api, rerenderAs: (u) => view.rerender(tree(u)) };
}

const card = () => screen.findByTestId('tour-card');
const stepText = (n) => `Step ${n} of ${TOTAL}`;
const lastSave = (api) => api.save.mock.calls.at(-1);

describe('first sign-in', () => {
  it('welcomes a new applicant once the dashboard has drawn, and offers two choices', async () => {
    show();
    expect(await screen.findByRole('button', { name: 'Start tour' })).toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Welcome aboard!' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Explore on my own' })).toBeInTheDocument();
    expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument();
  });

  it('does not start before the dashboard content exists', async () => {
    const api = fakeApi();
    show({ api, at: '/applications/a1' });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)); });
    expect(screen.queryByRole('button', { name: 'Start tour' })).not.toBeInTheDocument();
  });

  it('does not show on its own to someone who finished or skipped it', async () => {
    for (const status of ['completed', 'skipped']) {
      const { api } = show({ api: fakeApi({ 'applicant-welcome': record({ status, currentStep: 3 }) }) });
      await waitFor(() => expect(api.list).toHaveBeenCalled());
      await act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)); });
      expect(screen.queryByRole('button', { name: 'Start tour' })).not.toBeInTheDocument();
      cleanup();
    }
  });

  it('never starts for an officer, or when the server answer cannot be trusted', async () => {
    const api = fakeApi();
    show({ api, user: { id: 'o1', name: 'Officer', role: 'OFFICER' } });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 500)); });
    expect(api.list).not.toHaveBeenCalled();
    cleanup();
    const broken = { list: vi.fn(async () => [{ code: 'NFST' }]), save: vi.fn() };
    show({ api: broken });
    await waitFor(() => expect(broken.list).toHaveBeenCalled());
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 600)); });
    expect(screen.queryByRole('button', { name: 'Start tour' })).not.toBeInTheDocument();
  });

  it('"Explore on my own" saves a skip, so it is not offered again', async () => {
    const { api } = show();
    await userEvent.click(await screen.findByRole('button', { name: 'Explore on my own' }));
    await waitFor(() => expect(lastSave(api)).toEqual(['applicant-welcome', expect.objectContaining({ status: 'skipped' })]));
    expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument();
  });
});

describe('walking through the tour', () => {
  async function begin(options) {
    const view = show(options);
    await userEvent.click(await screen.findByRole('button', { name: 'Start tour' }));
    await card();
    return view;
  }

  it('starts at step 1 with progress, and Next / Back move without losing the place', async () => {
    const { api } = await begin();
    const c = await card();
    expect(within(c).getByText(stepText(1))).toBeInTheDocument();
    expect(within(c).getByRole('heading', { name: 'This is your home page' })).toBeInTheDocument();
    expect(within(c).queryByRole('button', { name: 'Back' })).not.toBeInTheDocument();
    await userEvent.click(within(c).getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText(stepText(2))).toBeInTheDocument());
    await waitFor(() => expect(lastSave(api)[1]).toMatchObject({ status: 'in_progress', currentStep: 1, tourVersion: 1 }));
    await userEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(screen.getByText(stepText(1))).toBeInTheDocument());
  });

  it('moves focus into the card, and Escape closes the tour (saved as skipped, resumable)', async () => {
    const { api } = await begin();
    const c = await card();
    await waitFor(() => expect(c).toHaveFocus());
    expect(c).toHaveAttribute('aria-modal', 'true');
    expect(c).toHaveAccessibleName('This is your home page');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument());
    expect(lastSave(api)[1]).toMatchObject({ status: 'skipped', currentStep: 0 });
  });

  it('Skip tour and the close button both leave at once', async () => {
    await begin();
    await userEvent.click(screen.getByRole('button', { name: 'Skip tour' }));
    await waitFor(() => expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument());
    cleanup();
    await begin();
    await userEvent.click(screen.getByRole('button', { name: 'Close tour' }));
    await waitFor(() => expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument());
  });

  it('skips a step whose target is not on the page instead of getting stuck', async () => {
    await begin({ withNextAction: false });
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText(stepText(2))).toBeInTheDocument());
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    // Step 3 (“Your next step”) has no card on this dashboard, so the tour goes to step 4.
    await waitFor(() => expect(screen.getByText(stepText(4))).toBeInTheDocument(), { timeout: 4000 });
    expect(screen.getByRole('heading', { name: 'Your applications' })).toBeInTheDocument();
  });

  it('goes to another page when the next step lives there, then to the profile and the end', async () => {
    const { api } = await begin();
    const next = async (n) => { await userEvent.click(screen.getByRole('button', { name: 'Next' })); await waitFor(() => expect(screen.getByText(stepText(n))).toBeInTheDocument(), { timeout: 4000 }); };
    for (const n of [2, 3, 4, 5]) await next(n);
    expect(screen.getByTestId('where')).toHaveTextContent('/schemes');
    await next(6);
    expect(screen.getByTestId('where')).toHaveTextContent('/account');
    await next(7);
    expect(screen.getByRole('button', { name: 'Finish' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Finish' }));
    expect(await screen.findByRole('dialog', { name: 'You’re all set' })).toBeInTheDocument();
    await waitFor(() => expect(lastSave(api)[1]).toMatchObject({ status: 'completed', currentStep: TOTAL - 1 }));
    expect(api.store['applicant-welcome'].status).toBe('completed');
  });

  it('pauses (keeping progress) when the person leaves the page by themselves', async () => {
    const { api } = await begin();
    await userEvent.click(screen.getByRole('link', { name: 'Elsewhere' }));
    await waitFor(() => expect(screen.queryByTestId('tour-card')).not.toBeInTheDocument());
    expect(api.store['applicant-welcome'].status).toBe('in_progress');
  });
});

describe('coming back', () => {
  it('a refresh in the middle of the tour resumes straight at the saved step', async () => {
    activeMarker.set('u1', 'applicant-welcome');
    show({ api: fakeApi({ 'applicant-welcome': record({ currentStep: 3 }) }) });
    expect(await screen.findByText(stepText(4), {}, { timeout: 5000 })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: 'Welcome back' })).not.toBeInTheDocument();
  });

  it('a later visit with an unfinished tour asks first, and continues from the saved step', async () => {
    show({ api: fakeApi({ 'applicant-welcome': record({ currentStep: 3 }) }) });
    expect(await screen.findByRole('dialog', { name: 'Welcome back' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Continue tour' }));
    expect(await screen.findByText(stepText(4), {}, { timeout: 5000 })).toBeInTheDocument();
  });

  it('"Not now" is remembered as a skip', async () => {
    const { api } = show({ api: fakeApi({ 'applicant-welcome': record({ currentStep: 3 }) }) });
    await userEvent.click(await screen.findByRole('button', { name: 'Not now' }));
    await waitFor(() => expect(lastSave(api)[1]).toMatchObject({ status: 'skipped', currentStep: 3 }));
  });
});

describe('re-mounting is not signing out', () => {
  it('keeps the open-tour marker and saved copy when React mounts the provider twice (StrictMode)', async () => {
    activeMarker.set('u1', 'applicant-welcome');
    show({ strict: true, api: fakeApi({ 'applicant-welcome': record({ currentStep: 2 }) }) });
    expect(await screen.findByText(stepText(3), {}, { timeout: 5000 })).toBeInTheDocument();
    expect(activeMarker.get('u1')).toBe('applicant-welcome');
  });
});

describe('the Help menu', () => {
  it('lets someone who finished the tour take it again from the beginning', async () => {
    const { api } = show({ api: fakeApi({ 'applicant-welcome': record({ status: 'completed', currentStep: 6 }) }) });
    await userEvent.click(await screen.findByRole('button', { name: /Help/ }));
    await userEvent.click(screen.getByRole('button', { name: /Take the welcome tour/ }));
    expect(await screen.findByText(stepText(1), {}, { timeout: 5000 })).toBeInTheDocument();
    await waitFor(() => expect(api.save.mock.calls.some(([, body]) => body.restart === true)).toBe(true));
  });

  it('offers to continue a tour that was left part-way, as well as to start over', async () => {
    show({ api: fakeApi({ 'applicant-welcome': record({ status: 'skipped', currentStep: 4 }) }) });
    await userEvent.click(await screen.findByRole('button', { name: /Help/ }));
    expect(screen.getByRole('button', { name: /Continue welcome tour/ })).toBeInTheDocument();
    expect(screen.getByText('Step 5 of 7')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Start it again/ })).toBeInTheDocument();
  });

  it('shows the application tour only on an application page', async () => {
    show({ api: fakeApi({ 'applicant-welcome': record({ status: 'completed' }) }), at: '/applications/a1' });
    await userEvent.click(await screen.findByRole('button', { name: /Help/ }));
    expect(screen.getByRole('button', { name: /Take the tour of this application/ })).toBeInTheDocument();
  });
});

describe('separate people', () => {
  it('removes the saved copy when the person signs out, and the next person starts clean', async () => {
    const api = fakeApi({ 'applicant-welcome': record({ status: 'completed' }) });
    const { rerenderAs } = show({ api });
    await waitFor(() => expect(readCache('u1')).not.toBeNull());
    rerenderAs(null);
    await waitFor(() => expect(readCache('u1')).toBeNull());
    expect(activeMarker.get('u1')).toBeNull();
  });
});
