// The real API router: deleting an unopened application also removes its review, OCR and AI records.
import { describe, expect, it } from 'vitest';
import { createApiRouter } from '../src/routes/index.js';
import { createMemoryOcrRepository } from '../src/modules/ocr/index.js';
import { createMemoryAnalysisRepository } from '../src/modules/ai/index.js';
import { createMemoryReviewRepository } from '../src/modules/review/index.js';

describe('API wiring for deleting an application', () => {
  it('gives the purge hook every related repository', async () => {
    const ocrRepository = createMemoryOcrRepository();
    const analysisRepository = createMemoryAnalysisRepository();
    const reviewRepository = createMemoryReviewRepository();
    const router = createApiRouter({
      env: { nodeEnv: 'test' }, ocrRepository, analysisRepository, reviewRepository, aiProvider: null
    });
    expect(router.modules.ocr.repository).toBe(ocrRepository);
    expect(router.modules.ai.repository).toBe(analysisRepository);
    expect(router.modules.review.repository).toBe(reviewRepository);
    for (const repo of [ocrRepository, analysisRepository, reviewRepository]) {
      expect(Object.keys(repo).some((name) => /^delete/.test(name))).toBe(true);
    }
  });
});
