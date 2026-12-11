import { beforeEach, describe, expect, it, vi } from 'vitest';
import { activeMarker, clearCache, createProgressSaver, parseTours, readCache, writeCache } from '../persistence.js';

beforeEach(() => { window.localStorage.clear(); window.sessionStorage.clear(); });

const record = { tourId: 'applicant-welcome', status: 'in_progress', currentStep: 2, tourVersion: 1, rev: 3, updatedAt: '2026-12-11T00:00:00Z' };

describe('tour persistence', () => {
  it('accepts only a well-formed server answer', () => {
    expect(parseTours({ tours: { a: record } })).toEqual({ a: record });
    expect(parseTours([{ code: 'NFST' }])).toBeNull();
    expect(parseTours({ tours: [] })).toBeNull();
    expect(parseTours(null)).toBeNull();
    expect(parseTours({ tours: { a: { status: 'x' } } })).toEqual({});
  });

  it('keeps a copy per user and removes it on sign-out, so nothing reaches the next person', () => {
    writeCache('u1', { a: record });
    expect(readCache('u1')).toEqual({ a: record });
    expect(readCache('u2')).toBeNull();
    clearCache('u1');
    expect(readCache('u1')).toBeNull();
  });

  it('ignores a damaged cache', () => {
    window.localStorage.setItem('fellowship360.onboarding.u1', '{nope');
    expect(readCache('u1')).toBeNull();
  });

  it('remembers an open tour only for the same user in this tab', () => {
    activeMarker.set('u1', 'applicant-welcome');
    expect(activeMarker.get('u1')).toBe('applicant-welcome');
    expect(activeMarker.get('u2')).toBeNull();
    activeMarker.clear();
    expect(activeMarker.get('u1')).toBeNull();
  });
});

describe('progress saver', () => {
  it('keeps only the latest unsent write per tour and retries after a network failure', async () => {
    const save = vi.fn()
      .mockRejectedValueOnce(Object.assign(new Error('offline'), { status: undefined }))
      .mockResolvedValue({ applied: true, record });
    const onResult = vi.fn();
    const saver = createProgressSaver({ api: { save }, onResult });
    await saver.save('t', { status: 'in_progress', currentStep: 1 });
    expect(saver.hasPending()).toBe(true);
    await saver.save('t', { status: 'in_progress', currentStep: 2 });
    expect(save).toHaveBeenLastCalledWith('t', { status: 'in_progress', currentStep: 2 });
    expect(saver.hasPending()).toBe(false);
    expect(onResult).toHaveBeenCalledTimes(1);
  });

  it('drops a write the server refused, instead of retrying it forever', async () => {
    const save = vi.fn().mockRejectedValue(Object.assign(new Error('no'), { status: 403 }));
    const saver = createProgressSaver({ api: { save } });
    await saver.save('t', { status: 'in_progress', currentStep: 1 });
    expect(saver.hasPending()).toBe(false);
  });
});
