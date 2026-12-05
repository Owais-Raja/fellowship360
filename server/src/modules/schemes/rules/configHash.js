// Content fingerprint of a scheme version. Same content gives the same hash
// regardless of key order; used to detect attempts to change a published
// version and as the "frozen config" input to AI source fingerprints (M4).

import { createHash } from 'node:crypto';

/** JSON with object keys sorted recursively; undefined object values are omitted. */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map((v) => (v === undefined ? 'null' : canonicalJson(v))).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value).filter((k) => value[k] !== undefined).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  }
  return value === undefined ? 'null' : JSON.stringify(value);
}

export function computeConfigHash(scheme) {
  return `sha256:${createHash('sha256').update(canonicalJson(scheme)).digest('hex')}`;
}
