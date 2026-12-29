// Requests always go to the same origin. The session lives in an httpOnly cookie that scripts cannot read.
export class ApiError extends Error {
  constructor(status, data) {
    super(data?.message || `The server did not answer properly (${status}). Try again in a minute.`);
    this.status = status;
    this.data = data;
  }
}

function deviceId() {
  try {
    const key = 'd2d_client_device_id';
    const id = localStorage.getItem(key) || crypto.randomUUID();
    localStorage.setItem(key, id);
    return id;
  } catch {
    return '';
  }
}

async function request(method, path, body, options) {
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      headers: {
        'X-Requested-With': 'daytoday',
        'X-Device-Id': deviceId(),
        ...(body !== undefined && { 'Content-Type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      ...options,
    });
  } catch {
    throw new ApiError(0, { message: 'Could not reach the server. Check your connection.' });
  }
  const data = await response.json().catch(() => null);
  if (response.ok) return data;
  if (response.status === 401 && !['/auth/me', '/auth/login'].includes(path)) window.dispatchEvent(new Event('signed-out'));
  throw new ApiError(response.status, data);
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body = {}) => request('POST', path, body),
  put: (path, body = {}) => request('PUT', path, body),
  patch: (path, body = {}, options) => request('PATCH', path, body, options),
  delete: (path) => request('DELETE', path),
};

export const query = (params) =>
  new URLSearchParams(Object.entries(params).filter(([, value]) => value !== undefined && value !== null && value !== '')).toString();
