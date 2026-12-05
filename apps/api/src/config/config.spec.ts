import { loadConfig } from "./config";

const URL_OK = "postgresql://user:s3cret@localhost:5432/db";

describe("loadConfig", () => {
  it("uses the defaults for PORT and NODE_ENV", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK })).toEqual({
      databaseUrl: URL_OK,
      port: 3000,
      nodeEnv: "production",
    });
  });

  it("reads PORT", () => {
    expect(loadConfig({ DATABASE_URL: URL_OK, PORT: "8080" }).port).toBe(8080);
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
