import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SchemesPage } from '../pages/SchemesPage.jsx';
import { SchemeDetailPage } from '../pages/SchemeDetailPage.jsx';
import { ApiError } from '../api.js';
import { AuthContext } from '../../../auth/AuthContext.js';
import { fakeRequest, renderWithProviders } from './renderWithProviders.jsx';
import fixtures from '../mocks/schemeFixtures.json';

afterEach(cleanup);
const notFound = () => new ApiError({ status: 404, code: 'SCHEME_NOT_FOUND', message: 'No scheme with code XYZ' });

describe('SchemesPage', () => {
  it('shows loading, then both schemes and links', async () => {
    let release;
    const gate = new Promise((r) => { release = r; });
    const request = fakeRequest({ 'GET /schemes': () => gate.then(() => fixtures.list) });
    renderWithProviders(<SchemesPage />, { request });
    expect(screen.getByRole('status').textContent).toMatch(/Loading schemes/);
    release();

    const cards = await screen.findAllByRole('article');
    expect(cards).toHaveLength(2);
    expect(within(cards[0]).getByRole('heading', { name: 'National Fellowship for Scheduled Tribes (demo)' })).toBeTruthy();
    expect(within(cards[1]).getByRole('heading', { name: 'National Overseas Scholarship for Scheduled Tribes (demo)' })).toBeTruthy();
    expect(screen.queryByText(/Demo configuration — official notification prevails/i)).toBeNull();
    expect(within(cards[1]).getByRole('link').getAttribute('href')).toBe('/schemes/NOS');
    expect(within(cards[0]).getByText('2026 cycle open 1 Dec 2026 – 31 Jan 2027')).toBeTruthy();
  });

  it('shows the empty state', async () => {
    renderWithProviders(<SchemesPage />, { request: fakeRequest({ 'GET /schemes': [] }) });
    expect(await screen.findByText('No schemes are open right now.')).toBeTruthy();
  });

  it('retries server errors twice, then shows the error with its reference and recovers on retry', async () => {
    let attempt = 0;
    const request = fakeRequest({
      'GET /schemes': () => {
        attempt += 1;
        if (attempt <= 3) throw new ApiError({ status: 503, code: 'UNAVAILABLE', message: 'Service unavailable', requestId: 'req-42' });
        return fixtures.list;
      },
    });
    renderWithProviders(<SchemesPage />, { request });
    const alert = await screen.findByRole('alert');
    expect(request.calls).toHaveLength(3); // first attempt + 2 automatic retries
    expect(alert.textContent).toMatch(/Schemes could not be loaded/);
    expect(alert.textContent).toMatch(/Service unavailable/);
    expect(alert.textContent).toMatch(/Reference: req-42/);
    await userEvent.click(within(alert).getByRole('button', { name: 'Try again' }));
    expect(await screen.findAllByRole('article')).toHaveLength(2);
  });
});

describe('SchemeDetailPage', () => {
  const renderDetail = (code, table, props = {}) => {
    const request = fakeRequest(table);
    const view = renderWithProviders(<SchemeDetailPage {...props} />, { request, route: `/schemes/${code}`, path: '/schemes/:code' });
    return { ...view, request };
  };

  it('NFST: rules, documents without income certificate, ranking and a start link', async () => {
    renderDetail('NFST', { 'GET /schemes/NFST': fixtures.details.NFST });
    expect(await screen.findByRole('heading', { level: 1, name: 'National Fellowship for Scheduled Tribes (demo)' })).toBeTruthy();
    expect(screen.queryByText(/Demo configuration — official notification prevails/i)).toBeNull();
    expect(screen.getByText('Research admission must be full-time (demo rule).')).toBeTruthy();
    expect(screen.queryByText(/income/i)).toBeNull();
    const docs = screen.getByRole('heading', { name: 'Documents you will need' }).parentElement;
    expect(within(docs).getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('Officer-confirmed postgraduate percentage, highest first.')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Start application/ }).getAttribute('href')).toBe('/applications/new?cycleId=NFST-2026-27');
    expect(screen.getByText(/Age is calculated on 1 Jul 2026/)).toBeTruthy();
  });

  it('NOS: income certificate, the "any" age rule and the synthetic QS note come from configuration', async () => {
    renderDetail('NOS', { 'GET /schemes/NOS': fixtures.details.NOS });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('Family income certificate')).toBeTruthy();
    expect(screen.getByText('At least one of these options must be met:')).toBeTruthy();
    expect(screen.getByText(/Demo ranks are synthetic, not live QS data/)).toBeTruthy();
    expect(screen.getByText(/QS rank, best \(lowest\) first/)).toBeTruthy();
  });

  it('officers see the configuration version but no start link', async () => {
    const request = fakeRequest({ 'GET /schemes/NFST': fixtures.details.NFST });
    renderWithProviders(
      <AuthContext.Provider value={{ user: { role: 'OFFICER', name: 'Officer' } }}><SchemeDetailPage /></AuthContext.Provider>,
      { request, route: '/schemes/NFST', path: '/schemes/:code' }
    );
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByRole('link', { name: /Start application/ })).toBeNull();
    expect(screen.getByText(/configuration demo-v1/)).toBeTruthy();
    // Reviewers read the rules; the applicant's "Apply" section is not shown to them.
    expect(screen.queryByRole('heading', { name: 'Apply' })).toBeNull();
    expect(screen.getByRole('heading', { name: 'Who is eligible' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'All scheme rules' })).toBeTruthy();
  });

  it('applicants do not see the configuration version', async () => {
    renderWithProviders(<SchemeDetailPage />, { request: fakeRequest({ 'GET /schemes/NFST': fixtures.details.NFST }), route: '/schemes/NFST', path: '/schemes/:code' });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.queryByText(/configuration demo-v1/)).toBeNull();
  });

  it('closed and upcoming cycles have no start link; the start link can be customised', async () => {
    const detail = structuredClone(fixtures.details.NFST);
    detail.cycles = [
      { ...detail.cycles[0], status: 'CLOSED' },
      { ...detail.cycles[0], id: 'NFST-2027-28', year: 2027, status: 'UPCOMING' },
      { ...detail.cycles[0], id: 'NFST-2028-29', year: 2028, status: 'OPEN' },
    ];
    renderDetail('NFST', { 'GET /schemes/NFST': detail }, { getStartApplicationHref: (c) => `/apply/${c.id}` });
    await screen.findByRole('heading', { level: 1 });
    expect(screen.getByText('2026 cycle · Closed')).toBeTruthy();
    expect(screen.getByText('2027 cycle · Upcoming')).toBeTruthy();
    const links = screen.getAllByRole('link', { name: /Start application/ });
    expect(links.map((a) => a.getAttribute('href'))).toEqual(['/apply/NFST-2028-29']);
  });

  it('shows "Scheme not found" for a 404 and a retryable error otherwise', async () => {
    const missing = renderDetail('XYZ', { 'GET /schemes/XYZ': notFound() });
    expect(await screen.findByText('Scheme not found')).toBeTruthy();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(missing.request.calls).toHaveLength(1); // 4xx is never retried
    cleanup();

    renderDetail('NFST', { 'GET /schemes/NFST': new ApiError({ status: 500, code: 'X', message: 'Server error' }) });
    const alert = await screen.findByRole('alert');
    expect(within(alert).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
