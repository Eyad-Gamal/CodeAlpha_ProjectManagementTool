import type { ApiSuccessResponse, ProblemDetailsError, UserSummaryDTO } from '@pmt/shared';
import { getSocketId } from './socket';

export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'
).replace(/\/+$/, '');

// Access token kept strictly in memory (never localStorage) to eliminate XSS token theft
let inMemoryAccessToken: string | null = null;
let refreshInFlight: Promise<string | null> | null = null;

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export class ApiClientError extends Error {
  readonly status: number;
  readonly problem?: ProblemDetailsError;

  constructor(status: number, message: string, problem?: ProblemDetailsError) {
    super(message);
    this.status = status;
    this.problem = problem;
  }
}

export async function refreshSession(): Promise<{
  accessToken: string;
  user: UserSummaryDTO;
} | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) {
      setAccessToken(null);
      return null;
    }
    const json = (await res.json()) as ApiSuccessResponse<{
      accessToken: string;
      user: UserSummaryDTO;
    }>;
    setAccessToken(json.data.accessToken);
    return json.data;
  } catch {
    setAccessToken(null);
    return null;
  }
}

async function ensureFreshAccessToken(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshSession()
      .then((r) => r?.accessToken ?? null)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit & { skipAuthRetry?: boolean } = {}
): Promise<ApiSuccessResponse<T>> {
  const { skipAuthRetry, headers: rawHeaders, ...rest } = options;
  const headers = new Headers(rawHeaders);

  if (!(rest.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryAccessToken && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  const socketId = getSocketId();
  if (socketId && !headers.has('X-Socket-Id')) {
    headers.set('X-Socket-Id', socketId);
  }

  let res = await fetch(`${API_BASE_URL}${path}`, {
    ...rest,
    headers,
    credentials: 'include',
  });

  // Transparent single-flight token refresh on 401
  if (res.status === 401 && !skipAuthRetry && !path.startsWith('/api/v1/auth/')) {
    const fresh = await ensureFreshAccessToken();
    if (fresh) {
      headers.set('Authorization', `Bearer ${fresh}`);
      res = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers,
        credentials: 'include',
      });
    }
  }

  if (!res.ok) {
    let problem: ProblemDetailsError | undefined;
    try {
      problem = (await res.json()) as ProblemDetailsError;
    } catch {
      // non-JSON response
    }
    throw new ApiClientError(
      res.status,
      problem?.detail ?? problem?.title ?? `Request failed (${res.status})`,
      problem
    );
  }

  return (await res.json()) as ApiSuccessResponse<T>;
}

export async function downloadAttachmentBlob(projectId: string, attachmentId: string, filename: string) {
  const headers = new Headers();
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }
  const res = await fetch(
    `${API_BASE_URL}/api/v1/projects/${projectId}/attachments/${attachmentId}`,
    { headers, credentials: 'include' }
  );
  if (!res.ok) {
    throw new ApiClientError(res.status, 'Unable to download attachment');
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}
