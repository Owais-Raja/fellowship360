// One long-lived Tesseract.js worker, created on first use (spike: ~1.8 s cold, ~0.2 s cached).
// The OCR service queue guarantees one recognize() at a time, so no worker pool is needed.
import { createWorker } from 'tesseract.js';
import { tmpdir } from 'node:os';
import path from 'node:path';

export const DEFAULT_OCR_CACHE_PATH = path.join(tmpdir(), 'tribalscholar-tesseract-cache');

export function createTesseractRecognizer({ lang = 'eng', cachePath = DEFAULT_OCR_CACHE_PATH, createWorkerImpl = createWorker } = {}) {
  let workerPromise = null;
  let startedWorker = null; // set once the current start has settled successfully

  const getWorker = () => {
    if (!workerPromise) {
      const starting = createWorkerImpl(lang, 1, { cachePath });
      workerPromise = starting.then((worker) => {
        if (workerPromise === current) startedWorker = worker;
        return worker;
      }, (error) => {
        if (workerPromise === current) workerPromise = null; // do not cache a failed start
        throw error;
      });
      const current = workerPromise;
    }
    return workerPromise;
  };

  // Never waits on a worker start that may not settle (e.g. a stalled language-data download):
  // a started worker is terminated now; a still-starting one is terminated whenever it starts.
  async function terminate() {
    const pending = workerPromise;
    const started = startedWorker;
    workerPromise = null;
    startedWorker = null;
    if (started) {
      await started.terminate().catch(() => {});
    } else if (pending) {
      pending.then((worker) => worker.terminate()).catch(() => {});
    }
  }

  return {
    async recognize(image) {
      const worker = await getWorker();
      const { data } = await worker.recognize(image);
      // Keep only what the parser needs; drop geometry and symbol-level detail.
      return {
        text: data.text,
        confidence: data.confidence,
        lines: (data.lines || []).map((line) => ({
          text: line.text,
          confidence: line.confidence,
          words: (line.words || []).map((word) => ({ text: word.text, confidence: word.confidence }))
        }))
      };
    },
    reset: terminate,
    terminate
  };
}
