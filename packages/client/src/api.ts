import type { ErrorBody } from "@membership/shared/api/common";

/** An error answer of the API. Show it with `useErrorMessage` (errors.ts). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    /** Messages by field path, e.g. `{ "lead.email": "…" }`. */
    readonly fields?: Record<string, string>,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type Query = Record<string, string | number | boolean | null | undefined>;

/** `/api/v1<path>?<query>`, without empty values. */
export function apiUrl(path: string, query: Query = {}): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== null && value !== "") params.set(key, String(value));
  const search = params.toString();
  return `/api/v1${path}${search ? `?${search}` : ""}`;
}

let onUnauthorized: (() => void) | undefined;
/** Called whenever a request finds the session ended (401). */
export function setUnauthorizedHandler(handler: () => void) {
  onUnauthorized = handler;
}

async function request<T>(
  method: string,
  path: string,
  options: { query?: Query; body?: unknown; signal?: AbortSignal; quiet?: boolean } = {},
): Promise<T> {
  const response = await fetch(apiUrl(path, options.query), {
    method,
    headers: {
      accept: "application/json",
      ...(options.body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
    signal: options.signal,
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    // Not JSON, e.g. an error page of the proxy.
  }
  if (response.ok) return data as T;
  if (response.status === 401 && !options.quiet) onUnauthorized?.();
  const error = (data as Partial<ErrorBody> | null)?.error;
  throw new ApiError(
    response.status,
    error?.code ?? "internal_error",
    error?.message ?? `Request failed (${response.status})`,
    error?.fields,
  );
}

export const api = {
  get: <T>(path: string, query?: Query, options?: { signal?: AbortSignal; quiet?: boolean }) =>
    request<T>("GET", path, { query, ...options }),
  post: <T>(path: string, body: unknown = {}) => request<T>("POST", path, { body }),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, { body }),
  delete: <T = unknown>(path: string, body?: unknown) => request<T>("DELETE", path, { body }),
};
