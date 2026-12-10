import { describe, expect, it } from 'vitest';
import { applicationTitle, cycleLabel, stageForStatus } from '../journey.js';

describe('stageForStatus', () => {
  it('maps every status to one of the four stages', () => {
    expect(stageForStatus('DRAFT').stage).toBe('prepare');
    expect(stageForStatus('SUBMITTED').stage).toBe('submitted');
    expect(stageForStatus('UNDER_REVIEW').stage).toBe('review');
    expect(stageForStatus('RESUBMITTED').stage).toBe('review');
    expect(stageForStatus('APPROVED')).toMatchObject({ stage: 'outcome', outcome: 'success' });
    expect(stageForStatus('REJECTED')).toMatchObject({ stage: 'outcome', outcome: 'error' });
  });

  it('treats a correction request as an action on "Under review", not a stage', () => {
    expect(stageForStatus('NEEDS_CORRECTION')).toMatchObject({ stage: 'review', index: 2, action: 'Correction needed' });
  });
});

describe('application titles', () => {
  it('uses the published scheme name when known and keeps the code and cycle as metadata', () => {
    const names = (code) => ({ NFST: 'National Fellowship for Scheduled Tribes (demo)' })[code];
    expect(applicationTitle({ schemeCode: 'NFST', cycleId: 'NFST-2026-27' }, names))
      .toEqual({ title: 'National Fellowship for Scheduled Tribes (demo)', meta: 'NFST · 2026–27 cycle' });
    expect(applicationTitle({ schemeCode: 'NOS', cycleId: 'NOS-2026-27' }, names).title).toBe('NOS application');
  });

  it('falls back to the raw cycle id when it has no year', () => {
    expect(cycleLabel('PILOT')).toBe('PILOT');
  });
});
