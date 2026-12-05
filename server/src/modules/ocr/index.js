// Public entry point of the M4 OCR module. Wiring for the lead (route registry / server start):
//
//   const ocr = createOcrModule({ db: mongoose, env, ports: m3DocumentPorts });
//   await ocr.service.recoverInterrupted();                 // once at startup, before listening
//   router.use(ocr.router({ Router, authenticate: auth.authenticate }));
//   // on shutdown: await ocr.shutdown();
//
// m3DocumentPorts (Member 2 / M3 applications+documents) must provide:
//   getDocumentContext(documentId) -> { document: { id, applicationId, type, version, mediaType },
//                                      application: { id, ownerId, status, schemeCode, declared } } | null
//     `version` is the CURRENT version; declared = { profile, academics, admission } (RULE-SCHEMA §2 paths).
//   readDocumentContent({ documentId, version }) -> Buffer of that exact stored version.
import { createRequire } from 'node:module';
import { createOcrService } from './ocr.service.js';
import { createOcrRouter } from './ocr.routes.js';
import { createTesseractRecognizer } from './ocr.worker.js';
import { createMongooseOcrRepository, defineOcrModels } from './ocr.repository.mongoose.js';

export * from './contracts.js';
export { parseMarksheet } from './parseMarksheet.js';
export { createOcrService, OCR_SUPPORTED_MEDIA_TYPES } from './ocr.service.js';
export { createOcrRouter } from './ocr.routes.js';
export { createTesseractRecognizer } from './ocr.worker.js';
export { createMemoryOcrRepository } from './ocr.repository.memory.js';
export { createMongooseOcrRepository, defineOcrModels } from './ocr.repository.mongoose.js';

const tesseractVersion = createRequire(import.meta.url)('tesseract.js/package.json').version;

export function createOcrModule({ db, env, ports, repository, recognizer, ...options }) {
  if (!ports?.getDocumentContext || !ports?.readDocumentContent) throw new TypeError('createOcrModule needs M3 document ports');
  const repo = repository ?? createMongooseOcrRepository(defineOcrModels(db));
  const engine = recognizer ?? createTesseractRecognizer({ lang: env.ocrLang });
  const service = createOcrService({
    ports, repository: repo, recognizer: engine, enabled: env.ocrEnabled,
    engine: { version: tesseractVersion, lang: env.ocrLang }, ...options
  });
  return {
    service,
    repository: repo,
    router: ({ Router, authenticate }) => createOcrRouter({ Router, authenticate, service }),
    async shutdown() {
      await service.idle();
      await engine.terminate?.();
    }
  };
}
