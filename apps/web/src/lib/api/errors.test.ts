import { afterEach, describe, expect, it, vi } from "vitest";
import {
  ApiError,
  apiErrorFromResponse,
  errorMessage,
  isServerDown,
  networkError,
  SERVER_DOWN_MESSAGE,
  UNEXPECTED_MESSAGE,
} from "./errors";

describe("apiErrorFromResponse", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("treats a non-JSON 500 as server down in development only", () => {
    vi.stubEnv("NODE_ENV", "development");
    expect(apiErrorFromResponse(500, undefined).kind).toBe("unavailable");
    expect(apiErrorFromResponse(500, { message: "boom" }).kind).toBe("unexpected");
  });

  it("shows the server's own message for a rejected request", () => {
    const error = apiErrorFromResponse(409, {
      statusCode: 409,
      error: "Conflict",
      message: "SKU A-100 already exists",
    });

    expect(error).toMatchObject({
      kind: "rejected",
      status: 409,
      message: "SKU A-100 already exists",
    });
  });

  it("joins a list of validation messages", () => {
    const error = apiErrorFromResponse(400, {
      statusCode: 400,
      error: "Bad Request",
      message: ["sku must be shorter", "name should not be empty"],
    });

    expect(error.message).toBe("sku must be shorter; name should not be empty");
  });

  it("keeps the server message for 404 and 400", () => {
    expect(apiErrorFromResponse(404, { message: "Unknown SKU" }).message).toBe("Unknown SKU");
    expect(apiErrorFromResponse(400, { message: "Quantity must be greater than 0" }).kind).toBe(
      "rejected",
    );
  });

  it.each([
    ["no body", undefined],
    ["a body without a message", { statusCode: 409 }],
    ["an empty message", { message: "  " }],
    ["an empty list", { message: [] }],
    ["a non-string message", { message: 42 }],
    ["a body that is not an object", "nope"],
    ["null", null],
  ])("falls back to a generic message for %s", (_name, body) => {
    expect(apiErrorFromResponse(409, body).message).toBe(UNEXPECTED_MESSAGE);
  });

  it.each([502, 503, 504])(
    "maps %i to the server-down message, not the server's text",
    (status) => {
      const error = apiErrorFromResponse(status, { message: "database unavailable" });

      expect(error).toMatchObject({ kind: "unavailable", status, message: SERVER_DOWN_MESSAGE });
    },
  );

  it("does not show internal details of other server errors", () => {
    const error = apiErrorFromResponse(500, { message: "relation products does not exist" });

    expect(error).toMatchObject({ kind: "unexpected", status: 500, message: UNEXPECTED_MESSAGE });
  });
});

describe("networkError", () => {
  it("says the server can't be reached and has no status", () => {
    expect(networkError()).toMatchObject({
      kind: "network",
      status: null,
      message: "Can't reach the server",
    });
  });
});

describe("isServerDown", () => {
  it("is true for a network failure and for an unavailable API", () => {
    expect(isServerDown(networkError())).toBe(true);
    expect(isServerDown(apiErrorFromResponse(503, undefined))).toBe(true);
  });

  it("is false for a rejection, an unexpected error and anything else", () => {
    expect(isServerDown(apiErrorFromResponse(409, undefined))).toBe(false);
    expect(isServerDown(apiErrorFromResponse(500, undefined))).toBe(false);
    expect(isServerDown(new Error("boom"))).toBe(false);
    expect(isServerDown(undefined)).toBe(false);
  });
});

describe("errorMessage", () => {
  it("returns the message of an ApiError", () => {
    expect(errorMessage(new ApiError("rejected", "Unknown SKU", 404))).toBe("Unknown SKU");
  });

  it("does not leak the message of any other error", () => {
    expect(errorMessage(new Error("TypeError: x is undefined"))).toBe(UNEXPECTED_MESSAGE);
  });
});
