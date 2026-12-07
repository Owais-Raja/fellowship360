// File storage for uploaded documents. Records keep only the generated storage
// key (e.g. "<applicationId>/<uuid>.png"), never a client file name or an
// absolute path, so the database and its upload directory stay portable.

import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { createNotFoundError } from '../../shared/errors.js';

const SAFE_SEGMENT = /^[A-Za-z0-9_-]{1,128}$/;
const STORAGE_KEY = /^[A-Za-z0-9_-]{1,128}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|png|pdf)$/;
const EXTENSIONS = new Set(['jpg', 'png', 'pdf']);

export function isValidStorageKey(key) {
  return typeof key === 'string' && STORAGE_KEY.test(key);
}

function generateKey(applicationId, extension) {
  if (!SAFE_SEGMENT.test(String(applicationId))) throw new TypeError('Invalid application ID for storage');
  if (!EXTENSIONS.has(extension)) throw new TypeError('Unsupported file extension for storage');
  return `${applicationId}/${randomUUID()}.${extension}`;
}

/** Disk storage rooted at env.uploadDir. Keys are validated on every read so no path can escape the root. */
export function createDiskStorage({ rootDir }) {
  if (typeof rootDir !== 'string' || rootDir === '') throw new TypeError('createDiskStorage needs rootDir');
  const root = path.resolve(rootDir);

  const resolveKey = (key) => {
    if (!isValidStorageKey(key)) throw createNotFoundError('Document content not found');
    const target = path.resolve(root, ...key.split('/'));
    if (!target.startsWith(root + path.sep)) throw createNotFoundError('Document content not found');
    return target;
  };

  return {
    async save({ applicationId, buffer, extension }) {
      const key = generateKey(applicationId, extension);
      const target = resolveKey(key);
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, buffer, { flag: 'wx' });
      return key;
    },
    async read(key) {
      try {
        return await readFile(resolveKey(key));
      } catch (error) {
        if (error?.code === 'ENOENT') throw createNotFoundError('Document content not found');
        throw error;
      }
    },
    async remove(key) {
      await rm(resolveKey(key), { force: true });
    }
  };
}

/** In-memory storage with the same interface, for tests and isolated development. */
export function createMemoryStorage() {
  const files = new Map();
  return {
    files,
    async save({ applicationId, buffer, extension }) {
      const key = generateKey(applicationId, extension);
      files.set(key, Buffer.from(buffer));
      return key;
    },
    async read(key) {
      if (!isValidStorageKey(key) || !files.has(key)) throw createNotFoundError('Document content not found');
      return Buffer.from(files.get(key));
    },
    async remove(key) {
      files.delete(key);
    }
  };
}
