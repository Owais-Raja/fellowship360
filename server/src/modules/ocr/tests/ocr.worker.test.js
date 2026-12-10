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

  it('passes an errorHandler so a failed job cannot crash the process', async () => {
    const { created, createWorkerImpl } = fakeTesseract();
    await createTesseractRecognizer({ createWorkerImpl }).recognize(Buffer.from('a'));
    expect(created[0].options.errorHandler).toBeTypeOf('function');
    expect(() => created[0].options.errorHandler('RuntimeError: Aborted(-1)')).not.toThrow();
  });

  it('a failed recognition rejects and the next call gets a fresh worker', async () => {
    const { created, createWorkerImpl } = fakeTesseract();
    let fail = true;
    const recognizer = createTesseractRecognizer({ createWorkerImpl: async (...args) => {
      const worker = await createWorkerImpl(...args);
      const recognize = worker.recognize;
      worker.recognize = async (image) => { if (fail) { fail = false; throw new Error('RuntimeError: Aborted(-1)'); } return recognize(image); };
      return worker;
    } });
    await expect(recognizer.recognize(Buffer.from('corrupt'))).rejects.toThrow('Aborted(-1)');
    expect(created[0].terminated).toBe(true);
    await expect(recognizer.recognize(Buffer.from('a'))).resolves.toMatchObject({ confidence: 88.4 });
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

  it('rejects a PNG with a corrupt data chunk without crashing, then still reads a good image', async () => {
    // Valid PNG signature and IHDR, IDAT with a bad zlib check: passes upload sniffing.
    const corrupt = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000'
      + '1f15c4890000000d49444154789c6360000002000154a24f5d0000000049454e44ae426082', 'hex');
    const recognizer = createTesseractRecognizer({ lang: 'eng' });
    try {
      await expect(recognizer.recognize(corrupt)).rejects.toBeTruthy();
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
