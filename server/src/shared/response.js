export function sendSuccess(res, data, statusCode = 200) {
  return res.status(statusCode).json({
    data,
    meta: {
      requestId: res.locals.requestId || null
    }
  });
}

export function sendError(res, { statusCode = 500, code, message, fields = null }) {
  const errorBody = {
    code,
    message
  };

  if (fields && Object.keys(fields).length > 0) {
    errorBody.fields = fields;
  }

  return res.status(statusCode).json({
    error: errorBody,
    meta: {
      requestId: res.locals.requestId || null
    }
  });
}
