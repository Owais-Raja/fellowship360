import { applicantWelcome } from './applicantWelcome.js';
import { applicationPrep } from './applicationPrep.js';

/** Every tour the app can run. A tour id must also be listed in the server's TOUR_IDS. */
export const TOURS = Object.freeze([applicantWelcome, applicationPrep]);

export const tourById = (id) => TOURS.find((tour) => tour.id === id) ?? null;

/** Tours a person can start by hand from the Help menu on this page. */
export const toursForPath = (pathname) => TOURS.filter((tour) => !tour.appliesTo || tour.appliesTo(pathname));

/** A step's targets as a list of { selector, body? }, whatever shape the config used. */
export function targetsOf(step) {
  if (!step.target) return [];
  return (Array.isArray(step.target) ? step.target : [step.target]).map((entry) => (typeof entry === 'string' ? { selector: entry } : entry));
}
