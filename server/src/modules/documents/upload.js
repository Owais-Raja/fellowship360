// Multipart parsing for POST /applications/:id/documents. Files stay in memory
// (bounded by maxUploadBytes) until the service has checked access, state and
// content; only then are they written to storage under a generated key.

import multer from 'multer';
import { createValidationError } from '../../shared/errors.js';

export function createUploadMiddleware({ maxUploadBytes }) {
  const parse = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: maxUploadBytes, files: 1, fields: 4, fieldSize: 1024, parts: 6 }
  }).single('file');

  return (req, res, next) => {
    parse(req, res, (error) => {
      if (!error) return next();
      // LIMIT_FILE_SIZE reaches the shared handler, which answers 413 PAYLOAD_TOO_LARGE.
      if (error.code === 'LIMIT_FILE_SIZE') return next(error);
      if (error instanceof multer.MulterError) {
        return next(createValidationError('Upload one file in the "file" field', { file: 'Upload exactly one file' }));
      }
      return next(createValidationError('Malformed upload request'));
    });
  };
}
