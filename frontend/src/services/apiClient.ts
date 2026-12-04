export const API_BASE_URL =
  import.meta.env?.VITE_API_BASE_URL?.replace(/\/+$/, '') || 'http://localhost:5000/api/v1';

export class ApiClientError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly fieldErrors?: Record<string, string[] | undefined>;

  constructor(
    statusCode: number,
    message: string,
    code = 'API_ERROR',
    fieldErrors?: Record<string, string[] | undefined>,
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.statusCode = statusCode;
    this.code = code;
    this.fieldErrors = fieldErrors;
  }
}

let inMemoryAccessToken: string | null = null;
let inFlightRefresh: Promise<string | null> | null = null;
let unauthorizedHandler: (() => void) | null = null;

export function setAccessToken(token: string | null): void {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setUnauthorizedHandler(handler: (() => void) | null): void {
  unauthorizedHandler = handler;
}

async function parseErrorResponse(response: Response): Promise<ApiClientError> {
  try {
    const body = (await response.json()) as {
      message?: string;
      code?: string;
      details?: { fields?: Record<string, string[] | undefined> };
    };
    return new ApiClientError(
      response.status,
      body.message || `Request failed with status ${response.status}`,
      body.code || 'API_ERROR',
      body.details?.fields,
    );
  } catch {
    return new ApiClientError(
      response.status,
      `Request failed with status ${response.status}`,
      'API_ERROR',
    );
  }
}

export async function refreshAccessTokenSingleFlight(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
        },
      });

      if (!response.ok) {
        setAccessToken(null);
        unauthorizedHandler?.();
        return null;
      }

      const payload = (await response.json()) as {
        data?: { accessToken?: string };
      };
      const nextToken = payload.data?.accessToken ?? null;
      setAccessToken(nextToken);
      if (!nextToken) {
        unauthorizedHandler?.();
      }
      return nextToken;
    } catch {
      setAccessToken(null);
      unauthorizedHandler?.();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

export interface ApiFetchOptions extends RequestInit {
  skipAuth?: boolean;
  skipRetry?: boolean;
}

export async function apiFetch<T>(path: string, options: ApiFetchOptions = {}): Promise<T> {
  const { skipAuth = false, skipRetry = false, headers, ...rest } = options;
  const requestHeaders = new Headers(headers);
  requestHeaders.set('Accept', 'application/json');

  if (rest.body && !(rest.body instanceof FormData) && !requestHeaders.has('Content-Type')) {
    requestHeaders.set('Content-Type', 'application/json');
  }

  if (!skipAuth && inMemoryAccessToken) {
    requestHeaders.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    credentials: 'include',
    headers: requestHeaders,
  });

  if (response.status === 401 && !skipAuth && !skipRetry) {
    const refreshedToken = await refreshAccessTokenSingleFlight();
    if (refreshedToken) {
      return apiFetch<T>(path, {
        ...options,
        skipRetry: true,
      });
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  return (await response.json()) as T;
}

export async function apiDownloadFile(
  path: string,
  fallbackFilename: string,
  skipRetry = false,
): Promise<void> {
  const headers = new Headers();
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && !skipRetry) {
    const refreshed = await refreshAccessTokenSingleFlight();
    if (refreshed) {
      return apiDownloadFile(path, fallbackFilename, true);
    }
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const blob = await response.blob();
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fallbackFilename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(objectUrl);
}

export async function apiFetchBlobUrl(path: string, skipRetry = false): Promise<string | null> {
  const headers = new Headers();
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: 'GET',
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && !skipRetry) {
    const refreshed = await refreshAccessTokenSingleFlight();
    if (refreshed) {
      return apiFetchBlobUrl(path, true);
    }
  }

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  const blob = await response.blob();
  return URL.createObjectURL(blob);
}
