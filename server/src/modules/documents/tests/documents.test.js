import { mkdtemp, readdir, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { detectFileType, extensionFor } from '../fileType.js';
import { createDiskStorage, isValidStorageKey } from '../storage.js';

describe('file type detection by content', () => {
  it('accepts JPG, PNG and PDF by their first bytes only', () => {
    expect(detectFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2]))).toEqual({ mediaType: 'image/jpeg', extension: 'jpg' });
    expect(detectFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]))).toEqual({ mediaType: 'image/png', extension: 'png' });
    expect(detectFileType(Buffer.from('%PDF-1.7\n'))).toEqual({ mediaType: 'application/pdf', extension: 'pdf' });
  });

  it('rejects everything else, including truncated signatures', () => {
    for (const input of [Buffer.from('MZ\x90\x00'), Buffer.from('<svg></svg>'), Buffer.from('GIF89a'), Buffer.from([0x89, 0x50, 0x4e]), Buffer.alloc(0), 'not a buffer', null]) {
      expect(detectFileType(input)).toBeNull();
    }
    expect(extensionFor('image/png')).toBe('png');
    expect(extensionFor('text/html')).toBeNull();
  });
});

describe('disk storage', () => {
  let root;
  let storage;
  beforeAll(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), 'm3-storage-'));
    storage = createDiskStorage({ rootDir: root });
  });
  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('writes under a generated key inside the root and reads the same bytes back', async () => {
    const key = await storage.save({ applicationId: 'app-1', buffer: Buffer.from('synthetic'), extension: 'png' });
    expect(isValidStorageKey(key)).toBe(true);
    expect(key.startsWith('app-1/')).toBe(true);
    expect(path.isAbsolute(key)).toBe(false);
    expect((await storage.read(key)).toString()).toBe('synthetic');
    expect(await readdir(path.join(root, 'app-1'))).toHaveLength(1);
    await storage.remove(key);
    await expect(storage.read(key)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('never resolves keys outside the root', async () => {
    for (const key of ['../secret.png', 'app-1/../../x.png', '/etc/passwd', 'app-1\\..\\x.png', 'C:/Windows/win.ini', 'app-1/not-a-uuid.png', '']) {
      await expect(storage.read(key)).rejects.toMatchObject({ statusCode: 404 });
    }
    await expect(storage.save({ applicationId: '../escape', buffer: Buffer.from('x'), extension: 'png' })).rejects.toThrow(TypeError);
    await expect(storage.save({ applicationId: 'app-1', buffer: Buffer.from('x'), extension: 'exe' })).rejects.toThrow(TypeError);
  });
});
