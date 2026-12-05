/** Text the UI shows when the server cannot be reached (network failure or API down). */
export const SERVER_DOWN_MESSAGE = "Can't reach the server";
/** Text for anything unexpected. The server's internal details are never shown. */
export const UNEXPECTED_MESSAGE = "Something went wrong. Please try again.";

/**
 * - `network`: the request never got an answer (offline, DNS, the server is not running).
 * - `unavailable`: the API answered that it is down (502, 503, 504). The API returns 503 when
 *   its database is unreachable. nginx returns 502 or 504 when the API is not running.
 * - `rejected`: the API refused this request (4xx). The message is the server's own.
 * - `unexpected`: anything else (other 5xx, an unreadable or unexpected body).
 */
export type ApiErrorKind = "network" | "unavailable" | "rejected" | "unexpected";

export class ApiError extends Error {
  readonly kind: ApiErrorKind;
  /** The HTTP status, or null when there was no response. */
  readonly status: number | null;

  constructor(kind: ApiErrorKind, message: string, status: number | null = null) {
    super(message);
    this.name = "ApiError";
    this.kind = kind;
    this.status = status;
  }
}

/** True when the UI should show the "server down" banner with Retry. */
export function isServerDown(error: unknown): boolean {
  return error instanceof ApiError && (error.kind === "network" || error.kind === "unavailable");
}

/** The message to show for any error thrown while calling the API. */
export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : UNEXPECTED_MESSAGE;
}

/**
 * Reads the message out of a NestJS error body, `{ statusCode, error, message }`, where
 * `message` is a string or, for validation errors, a list of strings.
 */
function messageFromBody(body: unknown): string | null {
  if (typeof body !== "object" || body === null || !("message" in body)) return null;
  const { message } = body;

  if (typeof message === "string") return message.trim() || null;
  if (Array.isArray(message)) {
    const parts = message.filter((part): part is string => typeof part === "string" && part !== "");
    return parts.length > 0 ? parts.join("; ") : null;
  }
  return null;
}

export function networkError(): ApiError {
  return new ApiError("network", SERVER_DOWN_MESSAGE);
}

/** Turns a failed HTTP response into the error the UI can show. */
export function apiErrorFromResponse(status: number, body: unknown): ApiError {
  if (status === 502 || status === 503 || status === 504) {
    return new ApiError("unavailable", SERVER_DOWN_MESSAGE, status);
  }
  // Development only: the Next rewrite proxy answers a plain-text 500 when the API is not
  // running, while a real API error is a JSON object. In production nginx sends 502/503/504.
  if (
    process.env.NODE_ENV === "development" &&
    status === 500 &&
    (typeof body !== "object" || body === null)
  ) {
    return new ApiError("unavailable", SERVER_DOWN_MESSAGE, status);
  }
  if (status >= 400 && status < 500) {
    return new ApiError("rejected", messageFromBody(body) ?? UNEXPECTED_MESSAGE, status);
  }
  return new ApiError("unexpected", UNEXPECTED_MESSAGE, status);
}
