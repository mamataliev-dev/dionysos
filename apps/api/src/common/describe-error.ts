// Log only the message or code of an error, never the whole object, so a
// connection string can't end up in the logs.
export function describeError(error: unknown): string {
  if (error instanceof Error) {
    const code = (error as { code?: unknown }).code;
    return error.message || (typeof code === "string" ? code : error.name);
  }
  return "unknown error";
}
