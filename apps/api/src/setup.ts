import type { INestApplication } from "@nestjs/common";
import { DocumentBuilder, SwaggerModule } from "@nestjs/swagger";
import { pinoHttp } from "pino-http";
import { loggerOptions } from "./common/logger";
import { APP_CONFIG } from "./config/config";
import type { AppConfig } from "./config/config";

export const GLOBAL_PREFIX = "api";

/** Settings that main.ts and the e2e tests share. Pipe and filter live in AppModule. */
export function configureApp(app: INestApplication, { docs = true } = {}): void {
  // Must run before app.init(), which adds the body parser: a request the parser
  // rejects would otherwise get no log line and no X-Request-Id.
  app.use(pinoHttp(loggerOptions(app.get<AppConfig>(APP_CONFIG))));
  app.setGlobalPrefix(GLOBAL_PREFIX);
  if (!docs) return;

  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle("Dionysos stock API")
      .setDescription("Products, stock movements and history")
      .setVersion("1.0.0")
      .build(),
  );
  // Served at /api/docs (UI) and /api/docs-json (OpenAPI document).
  SwaggerModule.setup(`${GLOBAL_PREFIX}/docs`, app, document, {
    jsonDocumentUrl: `${GLOBAL_PREFIX}/docs-json`,
  });
}
