import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { TOURS, targetsOf, toursForPath } from '../tours/index.js';

const SRC = join(dirname(fileURLToPath(import.meta.url)), '../../..');
function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === 'tests' ? [] : files(path);
    return /\.jsx$/.test(path) && !/\.test\./.test(path) ? [path] : [];
  });
}
const source = files(SRC).map((path) => readFileSync(path, 'utf8')).join('\n');

describe('tour configuration', () => {
  it('has unique tour ids and unique step ids, and every step has words', () => {
    expect(new Set(TOURS.map((tour) => tour.id)).size).toBe(TOURS.length);
    for (const tour of TOURS) {
      expect(new Set(tour.steps.map((step) => step.id)).size).toBe(tour.steps.length);
      for (const step of tour.steps) { expect(step.title.length).toBeGreaterThan(3); expect(step.body.length).toBeGreaterThan(10); }
    }
  });

  it('only points at screen elements that exist in the app (no invented features)', () => {
    for (const tour of TOURS) {
      const selectors = [...tour.steps.flatMap((step) => targetsOf(step).map((entry) => entry.selector)), ...(tour.readySelector ? [tour.readySelector] : [])];
      for (const selector of selectors) {
        const name = /data-tour="([^"]+)"/.exec(selector)?.[1];
        expect(name, selector).toBeTruthy();
        expect(source, `${name} is not in the app`).toContain(`data-tour="${name}"`);
      }
    }
  });

  it('every step route is a real applicant page', () => {
    const real = ['/dashboard', '/schemes', '/account', '/applications'];
    for (const step of TOURS.flatMap((tour) => tour.steps)) if (step.route) expect(real).toContain(step.route);
  });

  it('offers the application tour only on an application page', () => {
    expect(toursForPath('/applications/abc').map((tour) => tour.id)).toContain('application-prep');
    for (const path of ['/dashboard', '/applications', '/applications/new', '/schemes']) {
      expect(toursForPath(path).map((tour) => tour.id)).not.toContain('application-prep');
    }
    expect(toursForPath('/dashboard').map((tour) => tour.id)).toContain('applicant-welcome');
  });
});
