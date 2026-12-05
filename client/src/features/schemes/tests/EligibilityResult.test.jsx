import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { EligibilityResult } from '../components/EligibilityResult.jsx';
import fixtures from '../mocks/schemeFixtures.json';

afterEach(cleanup);
const { examplePass, exampleFail, exampleUnknown } = fixtures.evaluations;
const nosRules = fixtures.details.NOS.rules;

describe('EligibilityResult', () => {
  it('UNKNOWN: headline, demo label, needs-attention item with a link, unneeded option marked', () => {
    const { container } = render(
      <EligibilityResult result={exampleUnknown.data} rules={nosRules} getFieldHref={(field) => `#field-${field}`} />,
    );
    expect(screen.getByRole('heading', { name: 'Some requirements could not be checked' })).toBeTruthy();
    expect(screen.getByRole('note').textContent).toBe('Demo configuration — official notification prevails.');

    const attention = screen.getByRole('heading', { name: 'Needs attention' }).parentElement;
    expect(within(attention).getAllByRole('listitem')).toHaveLength(1);
    expect(within(attention).getByText(/Annual family income has not been provided/)).toBeTruthy();
    expect(within(attention).getByRole('link', { name: 'Go to Annual family income' }).getAttribute('href'))
      .toBe('#field-profile.familyIncome');

    const phd = container.querySelector('[data-check-id="NOS.AGE_PHD"]');
    expect(phd.textContent).toMatch(/not needed: another option is met/);
    expect(container.textContent).toMatch(/age calculated on 1 Apr 2027/);
    expect(container.textContent).not.toMatch(/\beligible\b|guarantee/i);
  });

  it('PASS: no needs-attention section and every check shown as met', () => {
    const { container } = render(<EligibilityResult result={examplePass.data} />);
    expect(screen.getByRole('heading', { name: 'All demo rules met' })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: 'Needs attention' })).toBeNull();
    expect(container.querySelectorAll('[data-check-id]').length).toBe(5); // root group + 4 conditions
    expect(container.textContent).not.toMatch(/Not met|Not checked/);
  });

  it('FAIL: names the failing requirement with the declared value', () => {
    render(<EligibilityResult result={exampleFail.data} />);
    expect(screen.getByRole('heading', { name: '1 requirement not met' })).toBeTruthy();
    const attention = screen.getByRole('heading', { name: 'Needs attention' }).parentElement;
    expect(within(attention).getByText('Research admission must be full-time (demo rule).')).toBeTruthy();
    expect(within(attention).getByText(/Your value: Part-time\./)).toBeTruthy();
    expect(within(attention).queryByRole('link')).toBeNull(); // no getFieldHref given
  });

  it('officer audience on confirmed values changes wording, not outcomes', () => {
    const confirmed = { ...exampleFail.data, inputSource: 'OFFICER_CONFIRMED' };
    const { container } = render(<EligibilityResult result={confirmed} audience="OFFICER" />);
    expect(container.textContent).toMatch(/Confirmed value: Part-time/);
    expect(container.textContent).toMatch(/officer-confirmed values/);
    expect(container.textContent).not.toMatch(/You can still submit/);
    expect(screen.getByRole('heading', { name: '1 requirement not met' })).toBeTruthy();
  });

  it('renders frozen (immutable) results without modifying them', () => {
    const deepFreeze = (v) => { if (v && typeof v === 'object') { Object.freeze(v); Object.values(v).forEach(deepFreeze); } return v; };
    const frozen = deepFreeze(structuredClone(exampleUnknown.data));
    expect(() => render(<EligibilityResult result={frozen} rules={nosRules} />)).not.toThrow();
  });

  it('renders nothing for a missing result', () => {
    const { container } = render(<EligibilityResult result={null} />);
    expect(container.innerHTML).toBe('');
  });
});
