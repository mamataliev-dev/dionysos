import { ApiError, apiErrorFromResponse, networkError, UNEXPECTED_MESSAGE } from "./errors";

/**
 * The browser calls the API on its own origin, under /api: nginx routes it in production and
 * a rewrite in next.config.ts does in development. NEXT_PUBLIC_API_BASE is only for a build
 * that must point somewhere else. It is inlined into the bundle at build time.
 */
export const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api";

/** Anything with a parse() that throws on bad data. A zod schema from @dionysos/shared fits. */
export interface Parser<T> {
  parse(data: unknown): T;
}

export interface RequestOptions<T> {
  method?: "GET" | "POST";
  /** Query string values. `undefined` entries are left out. */
  query?: Record<string, string | number | undefined>;
  /** Sent as JSON. */
  body?: unknown;
  /** Validates the response body. It is also what gives the result its type. */
  schema: Parser<T>;
  signal?: AbortSignal;
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

/** `path` starts with "/" and is already URL-encoded, for example `/products/${encodeURIComponent(sku)}/history`. */
export function buildUrl(path: string, query?: RequestOptions<unknown>["query"]): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined) params.set(key, String(value));
  }
  const queryString = params.toString();
  return `${API_BASE}${path}${queryString ? `?${queryString}` : ""}`;
}

/**
 * Calls the API and returns the validated body. It only ever throws an ApiError (or the
 * AbortError of a cancelled request), so callers can show `error.message` as it is.
 */
export async function request<T>(path: string, options: RequestOptions<T>): Promise<T> {
  const { method = "GET", query, body, schema, signal } = options;

  let response: Response;
  let text: string;
  try {
    response = await fetch(buildUrl(path, query), {
      method,
      headers: {
        Accept: "application/json",
        ...(body === undefined ? {} : { "Content-Type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal,
    });
    text = await response.text();
  } catch (error) {
    if (isAbort(error)) throw error;
    // fetch rejects on a network failure, and reading the body fails if the connection drops.
    throw networkError();
  }

  let json: unknown;
  try {
    json = text === "" ? undefined : JSON.parse(text);
  } catch {
    json = undefined;
  }

  if (!response.ok) throw apiErrorFromResponse(response.status, json);

  try {
    return schema.parse(json);
  } catch {
    throw new ApiError("unexpected", UNEXPECTED_MESSAGE, response.status);
  }
}
