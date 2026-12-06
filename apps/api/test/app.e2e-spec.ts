import { Body, Controller, Get, INestApplication, Module, Post } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { IsInt, IsString, Min } from "class-validator";
import request from "supertest";
import { AppModule } from "../src/app.module";
import { DatabaseService } from "../src/database/database.service";
import { configureApp } from "../src/setup";

class QtyDto {
  @IsString()
  sku!: string;

  @IsInt()
  @Min(1)
  qty!: number;
}

// Routes that exist only for these tests: Phase 2 has no real endpoint that
// takes a body or throws.
@Controller("test")
class TestController {
  @Post("validate")
  validate(@Body() dto: QtyDto) {
    return dto;
  }

  @Get("boom")
  boom(): never {
    throw new Error("secret internal detail");
  }
}

@Module({ controllers: [TestController] })
class TestModule {}

const DB_URL = "postgresql://user:s3cret@127.0.0.1:1/db";

async function createApp(database?: Partial<DatabaseService>): Promise<INestApplication> {
  process.env.DATABASE_URL = DB_URL;
  let builder = Test.createTestingModule({ imports: [AppModule, TestModule] });
  if (database) {
    builder = builder.overrideProvider(DatabaseService).useValue(database);
  }
  const app = (await builder.compile()).createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return app;
}

describe("API skeleton (database faked)", () => {
  let app: INestApplication;
  const checkReady = jest.fn<Promise<void>, []>();

  beforeAll(async () => {
    app = await createApp({ checkReady, onModuleDestroy: async () => undefined });
  });
  afterAll(() => app.close());
  beforeEach(() => checkReady.mockReset());

  it("GET /api/healthz is ok and never queries the database", async () => {
    await request(app.getHttpServer()).get("/api/healthz").expect(200, { status: "ok" });
    expect(checkReady).not.toHaveBeenCalled();
  });

  it("GET /api/readyz is ok when the database is ready", async () => {
    checkReady.mockResolvedValue();
    const res = await request(app.getHttpServer()).get("/api/readyz").expect(200);
    expect(res.body.status).toBe("ok");
  });

  it("GET /api/readyz is 503 in the common error shape when the database fails", async () => {
    checkReady.mockRejectedValue(new Error("connect ECONNREFUSED"));
    const res = await request(app.getHttpServer()).get("/api/readyz").expect(503);
    expect(res.body).toEqual({
      statusCode: 503,
      error: "Service Unavailable",
      message: "database unavailable",
    });
  });

  it("routes live under the /api prefix only", async () => {
    const res = await request(app.getHttpServer()).get("/healthz").expect(404);
    expect(res.body).toEqual({
      statusCode: 404,
      error: "Not Found",
      message: "Cannot GET /healthz",
    });
  });

  it("returns validation errors in the common shape", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/test/validate")
      .send({ sku: "A-100", qty: 0, extra: true })
      .expect(400);
    expect(Object.keys(res.body).sort()).toEqual(["error", "message", "statusCode"]);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe("Bad Request");
    expect(res.body.message).toContain("qty must not be less than 1");
    expect(res.body.message).toContain("property extra should not exist");
  });

  it("returns 400 for malformed JSON", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/test/validate")
      .set("Content-Type", "application/json")
      .send("{bad")
      .expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(res.body.error).toBe("Bad Request");
    // The request logger runs before the body parser, so parser errors are logged too.
    expect(res.headers["x-request-id"]).toBeDefined();
  });

  it("returns 413 for an oversized body", async () => {
    const res = await request(app.getHttpServer())
      .post("/api/test/validate")
      .send({ sku: "x".repeat(200 * 1024), qty: 1 })
      .expect(413);
    expect(res.body.statusCode).toBe(413);
    expect(res.headers["x-request-id"]).toBeDefined();
  });

  it("accepts a valid body", async () => {
    await request(app.getHttpServer())
      .post("/api/test/validate")
      .send({ sku: "A-100", qty: 2 })
      .expect(201, { sku: "A-100", qty: 2 });
  });

  it("hides the details of unexpected errors", async () => {
    const res = await request(app.getHttpServer()).get("/api/test/boom").expect(500);
    expect(res.body).toEqual({
      statusCode: 500,
      error: "Internal Server Error",
      message: "Internal server error",
    });
  });
});

describe("API skeleton (database unreachable)", () => {
  let app: INestApplication;

  beforeAll(async () => {
    // Nothing listens on port 1, so every connection attempt fails.
    app = await createApp();
  });
  afterAll(() => app.close());

  it("starts and keeps serving /api/healthz", async () => {
    await request(app.getHttpServer()).get("/api/healthz").expect(200, { status: "ok" });
  });

  it("reports /api/readyz as 503 without leaking the connection string", async () => {
    const res = await request(app.getHttpServer()).get("/api/readyz").expect(503);
    expect(res.body.message).toBe("database unavailable");
    expect(JSON.stringify(res.body)).not.toContain("s3cret");
  });
});
