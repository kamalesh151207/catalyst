export class ApiError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function getCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : null;
}

let activeOrgIdMemory: string | null = localStorage.getItem('echo_active_org_id');
let onUnauthorizedCallback: (() => void) | null = null;

export function setActiveOrganizationHeader(orgId: string | null) {
  activeOrgIdMemory = orgId;
  if (orgId) {
    localStorage.setItem('echo_active_org_id', orgId);
  } else {
    localStorage.removeItem('echo_active_org_id');
  }
}

export function getActiveOrganizationHeader(): string | null {
  return activeOrgIdMemory;
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorizedCallback = fn;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuthRedirect?: boolean } = {}
): Promise<T> {
  const { skipAuthRedirect, headers: customHeaders, body, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();

  const headers = new Headers(customHeaders);
  if (!(body instanceof FormData) && !headers.has('Content-Type') && body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }

  if (activeOrgIdMemory && !headers.has('X-Organization-Id')) {
    headers.set('X-Organization-Id', activeOrgIdMemory);
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCookie('echo_csrf');
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  const res = await fetch(`/api${path}`, {
    ...rest,
    method,
    headers,
    body,
    credentials: 'include',
  });

  const payload = await res.json().catch(() => ({}));

  if (!res.ok) {
    const errObj = payload?.error || {};
    if (res.status === 401 && !skipAuthRedirect && onUnauthorizedCallback) {
      onUnauthorizedCallback();
    }
    throw new ApiError(
      res.status,
      errObj.code || 'REQUEST_FAILED',
      errObj.message || `Request failed with status ${res.status}`,
      errObj.details
    );
  }

  return payload.data as T;
}

