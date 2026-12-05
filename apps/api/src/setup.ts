import type { INestApplication } from "@nestjs/common";

export const GLOBAL_PREFIX = "api";

/** Settings that main.ts and the e2e tests share. Pipe and filter live in AppModule. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(GLOBAL_PREFIX);
}
