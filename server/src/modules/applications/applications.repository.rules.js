// Messages and field lists shared by both repositories so they behave identically.

export const DUPLICATE_APPLICATION_MESSAGE = 'You already have an application for this scheme and cycle.';
export const DUPLICATE_DOCUMENT_MESSAGE = 'This document was uploaded at the same time by another request. Reload and try again.';

/** Application fields a save may change. Owner, scheme, cycle, version and creation time are fixed at creation. */
export const MUTABLE_APPLICATION_FIELDS = Object.freeze([
  'status', 'revision', 'declaredData', 'evaluation', 'deficiencies', 'timeline', 'submittedAt', 'withdrawalRequest', 'profileSnapshot', 'updatedAt'
]);

/** Document fields a save may change. */
export const MUTABLE_DOCUMENT_FIELDS = Object.freeze(['currentVersion', 'versions', 'updatedAt']);
