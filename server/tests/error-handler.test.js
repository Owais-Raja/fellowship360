import { afterEach, describe, expect, it, vi } from 'vitest';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { ERROR_CODES } from '../src/shared/enums.js';

function fakeRes(requestId = 'req-eh-1') {
  const res = { locals: { requestId } };
  res.status = vi.fn(() => res);
  res.json = vi.fn(() => res);
  return res;
}

describe('errorHandler', () => {
  afterEach(() => vi.restoreAllMocks());

  it('logs the cause of an unexpected error server-side with the request id, but never returns it', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = fakeRes();

    errorHandler(new TypeError('boom: cannot read x'), {}, res, () => {});

    expect(res.status).toHaveBeenCalledWith(500);
    const body = res.json.mock.calls[0][0];
    expect(body.error).toEqual({ code: ERROR_CODES.INTERNAL_ERROR, message: 'An unexpected server error occurred' });
    expect(JSON.stringify(body)).not.toContain('boom');

    expect(logged).toHaveBeenCalledTimes(1);
    const line = logged.mock.calls[0].map(String).join(' ');
    expect(line).toContain('req-eh-1');
    expect(line).toContain('TypeError');
    expect(line).toContain('boom: cannot read x');
  });

  it('does not log expected client errors (validation, payload too large)', () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {});

    errorHandler({ type: 'entity.too.large' }, {}, fakeRes(), () => {});
    errorHandler({ type: 'entity.parse.failed' }, {}, fakeRes(), () => {});

    expect(logged).not.toHaveBeenCalled();
  });
});
