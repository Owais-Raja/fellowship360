import { createHash } from 'node:crypto';

const FINGERPRINT_VERSION = 1;

/** Deterministic JSON: object keys sorted, arrays kept in order. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().filter((k) => value[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value ?? null);
}

/**
 * Source fingerprint of exactly what an audience's analysis sees: declared revision/values,
 * current document versions, extraction versions/status, frozen scheme config and
 * audience-visible review/correction data. Analysis records themselves are never included.
 */
export function fingerprintSnapshot(snapshot, audience) {
  const digest = createHash('sha256').update(canonicalJson({ v: FINGERPRINT_VERSION, audience, snapshot })).digest('hex');
  return `sha256:${digest}`;
}
