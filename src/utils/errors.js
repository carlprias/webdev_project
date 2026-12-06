/** Turns an Axios error into { message, code, fieldErrors, data } for display. */
export function parseApiError(err) {
  if (!err.response) {
    return { message: 'Cannot reach the server. Check your connection and try again.', code: 'NETWORK', fieldErrors: {}, data: {} };
  }
  const data = err.response.data || {};
  return {
    message: data.message || 'Something went wrong. Please try again.',
    code: data.code,
    fieldErrors: data.code === 'VALIDATION_ERROR' && data.errors ? data.errors : {},
    data: data.errors || {},
    status: err.response.status,
  };
}
