import { loadConfig } from "./config";

const URL_OK = "postgresql://user:s3cret@localhost:5432/db";

describe("loadConfig", () => {
  it("uses the defaults for PORT and NODE_ENV", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK })).toEqual({
      databaseUrl: URL_OK,
      port: 3000,
      nodeEnv: "production",
      docsEnabled: false,
      logLevel: "info",
    });
  });

  it("enables docs outside production, and ENABLE_DOCS overrides the default", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK, NODE_ENV: "development" }).docsEnabled).toBe(true);
    expect(loadConfig({ DATABASE_URL: URL_OK, ENABLE_DOCS: "true" }).docsEnabled).toBe(true);
    expect(
      loadConfig({ DATABASE_URL: URL_OK, NODE_ENV: "development", ENABLE_DOCS: "false" })
        .docsEnabled,
    ).toBe(false);
    expect(() => loadConfig({ DATABASE_URL: URL_OK, ENABLE_DOCS: "yes" })).toThrow(
      "ENABLE_DOCS must be true or false",
    );
  });

  it("reads PORT", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK, PORT: "8080" }).port).toBe(8080);
  });

  it("reads LOG_LEVEL, which overrides the silent default under test", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK, NODE_ENV: "test" }).logLevel).toBe("silent");
    expect(
      loadConfig({ DATABASE_URL: URL_OK, NODE_ENV: "test", LOG_LEVEL: "debug" }).logLevel,
    ).toBe("debug");
    expect(loadConfig({ DATABASE_URL: URL_OK, LOG_LEVEL: "" }).logLevel).toBe("info");
  });

  it.each(["verbose", "INFO", "1"])("rejects LOG_LEVEL=%s", (level) => {
    expect(() => loadConfig({ DATABASE_URL: URL_OK, LOG_LEVEL: level })).toThrow(
      "LOG_LEVEL must be one of: fatal, error, warn, info, debug, trace, silent",
    );
  });

  it("requires DATABASE_URL", () => {
    expect(() => loadConfig({})).toThrow("DATABASE_URL is required");
  });

  it.each(["mysql://user:s3cret@localhost/db", "not a url with s3cret"])(
    "rejects %s without echoing it",
    (value) => {
      expect(() => loadConfig({ DATABASE_URL: value })).toThrow(
        "DATABASE_URL must be a postgres:// or postgresql:// URL",
      );
      try {
        loadConfig({ DATABASE_URL: value });
      } catch (error) {
        expect((error as Error).message).not.toContain("s3cret");
      }
    },
  );

  it.each(["0", "65536", "80.5", "abc", "-1"])("rejects PORT=%s", (port) => {
    expect(() => loadConfig({ DATABASE_URL: URL_OK, PORT: port })).toThrow(
      "PORT must be a whole number from 1 to 65535",
    );
  });
});
