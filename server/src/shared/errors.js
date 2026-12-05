import { ERROR_CODES } from './enums.js';

export class AppError extends Error {
  constructor({ statusCode = 500, code = ERROR_CODES.INTERNAL_ERROR, message = 'Unexpected error', fields = null }) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.fields = fields;
  }
}

export function createValidationError(message = 'Check the highlighted fields', fields = null) {
  return new AppError({
    statusCode: 400,
    code: ERROR_CODES.VALIDATION_ERROR,
    message,
    fields
  });
}

export function createUnauthenticatedError(message = 'Authentication required') {
  return new AppError({
    statusCode: 401,
    code: ERROR_CODES.UNAUTHENTICATED,
    message
  });
}

export function createForbiddenError(message = 'You do not have permission to perform this action') {
  return new AppError({
    statusCode: 403,
    code: ERROR_CODES.FORBIDDEN,
    message
  });
}

export function createNotFoundError(message = 'Resource not found') {
  return new AppError({
    statusCode: 404,
    code: ERROR_CODES.NOT_FOUND,
    message
  });
}

export function createConflictError(message = 'Resource state conflict', code = ERROR_CODES.CONFLICT) {
  return new AppError({
    statusCode: 409,
    code,
    message
  });
}
