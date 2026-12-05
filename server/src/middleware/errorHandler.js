import { ZodError } from 'zod';
import { ERROR_CODES } from '../shared/enums.js';
import { AppError, createNotFoundError } from '../shared/errors.js';
import { sendError } from '../shared/response.js';

function mapZodFields(zodError) {
  const fields = {};
  for (const issue of zodError.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_root';
    if (!fields[key]) {
      fields[key] = issue.message;
    }
  }
  return fields;
}

export function notFoundHandler(_req, _res, next) {
  next(createNotFoundError('Endpoint not found'));
}

export function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return sendError(res, err);
  }

  if (err instanceof ZodError) {
    return sendError(res, {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Check the highlighted fields',
      fields: mapZodFields(err)
    });
  }

  if (err?.code === 'LIMIT_FILE_SIZE') {
    return sendError(res, {
      statusCode: 413,
      code: ERROR_CODES.PAYLOAD_TOO_LARGE,
      message: 'Uploaded file exceeds the maximum allowed size'
    });
  }

  if (err?.type === 'entity.parse.failed') {
    return sendError(res, {
      statusCode: 400,
      code: ERROR_CODES.VALIDATION_ERROR,
      message: 'Malformed JSON request body'
    });
  }

  return sendError(res, {
    statusCode: 500,
    code: ERROR_CODES.INTERNAL_ERROR,
    message: 'An unexpected server error occurred'
  });
}
