import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createTesseractRecognizer } from '../ocr.worker.js';
import { parseMarksheet } from '../parseMarksheet.js';

function fakeTesseract() {
  const created = [];
  const createWorkerImpl = async (lang, oem, options) => {
    const worker = {
      lang, options, terminated: false,
      recognize: async (image) => ({ data: { text: `read ${image.length} bytes`, confidence: 88.4, lines: [{ text: 'Percentage: 72.00%', confidence: 90, words: [{ text: '72.00%', confidence: 91 }], bbox: {} }] } }),
      terminate: async () => { worker.terminated = true; }
    };
    created.push(worker);
    return worker;
  };
  return { created, createWorkerImpl };
}

describe('Tesseract recognizer wrapper', () => {
  it('creates one worker lazily and reuses it', async () => {
    const { created, createWorkerImpl } = fakeTesseract();
    const recognizer = createTesseractRecognizer({ lang: 'eng', cachePath: '/tmp/x', createWorkerImpl });
    expect(created).toHaveLength(0);
    await recognizer.recognize(Buffer.from('abc'));
    await recognizer.recognize(Buffer.from('abcd'));
    expect(created).toHaveLength(1);
    expect(created[0]).toMatchObject({ lang: 'eng', options: { cachePath: '/tmp/x' } });
  });

  it('returns only text, confidence and line/word text+confidence', async () => {
    const result = await createTesseractRecognizer({ createWorkerImpl: fakeTesseract().createWorkerImpl }).recognize(Buffer.from('abc'));
    expect(result).toEqual({ text: 'read 3 bytes', confidence: 88.4, lines: [{ text: 'Percentage: 72.00%', confidence: 90, words: [{ text: '72.00%', confidence: 91 }] }] });
  });

  it('reset() terminates the worker and the next call starts a fresh one', async () => {
    const { created, createWorkerImpl } = fakeTesseract();
    const recognizer = createTesseractRecognizer({ createWorkerImpl });
    await recognizer.recognize(Buffer.from('a'));
    await recognizer.reset();
    expect(created[0].terminated).toBe(true);
    await recognizer.recognize(Buffer.from('a'));
    expect(created).toHaveLength(2);
  });

  it('a failed worker start is not cached', async () => {
    let fail = true;
    const { createWorkerImpl } = fakeTesseract();
    const recognizer = createTesseractRecognizer({ createWorkerImpl: async (...args) => { if (fail) { fail = false; throw new Error('cdn down'); } return createWorkerImpl(...args); } });
    await expect(recognizer.recognize(Buffer.from('a'))).rejects.toThrow('cdn down');
    await expect(recognizer.recognize(Buffer.from('a'))).resolves.toMatchObject({ confidence: 88.4 });
  });
});

// Real Tesseract on the committed synthetic fixture. Opt-in (downloads language data on first run).
describe.runIf(process.env.OCR_LIVE_TEST === '1')('Tesseract recognizer (live, OCR_LIVE_TEST=1)', () => {
  it('reads the mismatch fixture as 72', async () => {
    const recognizer = createTesseractRecognizer({ lang: 'eng' });
    try {
      const result = await recognizer.recognize(readFileSync(new URL('../fixtures/marksheet-b-mismatch.png', import.meta.url)));
      expect(parseMarksheet(result)[0]).toMatchObject({ status: 'FOUND', value: 72 });
    } finally {
      await recognizer.terminate();
    }
  }, 60_000);
});

describe('Tesseract recognizer: stalled worker start (review finding 1)', () => {
  it('reset() returns promptly even when the worker start never settles', async () => {
    const recognizer = createTesseractRecognizer({ createWorkerImpl: () => new Promise(() => {}) });
    recognizer.recognize(Buffer.from('a')).catch(() => {});
    const outcome = await Promise.race([recognizer.reset().then(() => 'returned'), new Promise((r) => setTimeout(() => r('hung'), 200))]);
    expect(outcome).toBe('returned');
  });

  it('a worker that starts after reset() is terminated instead of leaking', async () => {
    let finishStart;
    const worker = { terminated: false, terminate: async () => { worker.terminated = true; } };
    const recognizer = createTesseractRecognizer({ createWorkerImpl: () => new Promise((r) => { finishStart = () => r(worker); }) });
    recognizer.recognize(Buffer.from('a')).catch(() => {});
    await recognizer.reset();
    finishStart();
    await new Promise((r) => setTimeout(r, 0));
    expect(worker.terminated).toBe(true);
  });
});
