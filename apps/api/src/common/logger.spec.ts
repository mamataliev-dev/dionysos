import { createServer } from "node:http";
import { pinoHttp } from "pino-http";
import request from "supertest";
import type { AppConfig, LogLevel } from "../config/config";
import { loggerOptions } from "./logger";

interface Line {
  level: number;
  req: { id: string };
  res: { statusCode: number };
}

/** A server that answers with the status in `?status=`, logging into `lines`. */
function setup(logLevel: LogLevel = "info") {
  const lines: Line[] = [];
  const config = { logLevel, nodeEnv: "production" } as AppConfig;
  const middleware = pinoHttp(loggerOptions(config), {
    write: (line: string) => lines.push(JSON.parse(line)),
  });
  const server = createServer((req, res) => {
    middleware(req, res);
    if (req.url!.includes("fail=stream")) res.emit("error", new Error("write EPIPE"));
    res.statusCode = Number(new URL(req.url!, "http://x").searchParams.get("status") ?? 200);
    res.end();
  });
  return { lines, server };
}

describe("loggerOptions", () => {
  it.each([
    [200, 30],
    [201, 30],
    [404, 40],
    [409, 40],
    [500, 50],
    [503, 50],
  ])("logs a %i response at pino level %i", async (status, level) => {
    const { lines, server } = setup();
    await request(server).get(`/api/products?status=${status}`);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level, res: { statusCode: status } });
  });

  it("keeps failed requests at LOG_LEVEL=warn and drops successful ones", async () => {
    const { lines, server } = setup("warn");
    await request(server).get("/api/products?status=200");
    await request(server).get("/api/products?status=500");
    expect(lines.map((line) => line.res.statusCode)).toEqual([500]);
  });

  it("logs no headers and no error object", async () => {
    const { lines, server } = setup();
    await request(server)
      .get("/api/products?status=500")
      .set("Authorization", "Bearer s3cret")
      .set("Cookie", "session=s3cret");
    expect(Object.keys(lines[0]!.req).sort()).toEqual(["id", "method", "url"]);
    expect(lines[0]!.res).toEqual({ statusCode: 500 });
    expect(lines[0]).not.toHaveProperty("err");
    expect(lines[0]).toHaveProperty("responseTime");
    expect(JSON.stringify(lines)).not.toContain("s3cret");
  });

  it("logs why the response stream failed, as a message only", async () => {
    const { lines, server } = setup();
    await request(server).get("/api/products?fail=stream");
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ level: 50, error: "write EPIPE" });
    expect(lines[0]).not.toHaveProperty("err");
  });

  it("reuses a well-formed X-Request-Id and returns it", async () => {
    const { lines, server } = setup();
    const res = await request(server).get("/api/products").set("X-Request-Id", "abc12345-def");
    expect(res.headers["x-request-id"]).toBe("abc12345-def");
    expect(lines[0]!.req.id).toBe("abc12345-def");
  });

  it.each(["short", "has spaces in it", "x".repeat(65)])(
    "replaces the X-Request-Id %s",
    async (sent) => {
      const { lines, server } = setup();
      const res = await request(server).get("/api/products").set("X-Request-Id", sent);
      expect(res.headers["x-request-id"]).toMatch(/^[0-9a-f-]{36}$/);
      expect(lines[0]!.req.id).toBe(res.headers["x-request-id"]);
    },
  );

  it("does not log the liveness probe", async () => {
    const { lines, server } = setup();
    await request(server).get("/api/healthz");
    await request(server).get("/api/healthz?probe=1");
    expect(lines).toEqual([]);
  });
});
