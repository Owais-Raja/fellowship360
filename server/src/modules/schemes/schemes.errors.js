// Typed errors for the schemes module. The lead's shared error middleware
// should map these to the standard envelope:
//   { error: { code, message, fields? } } with HTTP `status`.

export class SchemeError extends Error {
  /**
   * @param {number} status HTTP status
   * @param {string} code machine-readable error code
   * @param {string} message safe, user-facing message
   * @param {Record<string, string>} [fields] per-field validation messages
   */
  constructor(status, code, message, fields) {
    super(message);
    this.name = 'SchemeError';
    this.status = status;
    this.code = code;
    if (fields) this.fields = fields;
  }

  toResponse() {
    return { error: { code: this.code, message: this.message, ...(this.fields ? { fields: this.fields } : {}) } };
  }
}

/** A stored rule tree failed structural validation: a configuration bug, not client input. */
export class RuleValidationError extends Error {
  constructor(errors) {
    super(`Invalid rule configuration: ${errors.map((e) => `${e.path}: ${e.message}`).join('; ')}`);
    this.name = 'RuleValidationError';
    this.errors = errors;
  }
}
