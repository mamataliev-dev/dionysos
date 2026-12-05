import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module";
import { describeError } from "./common/describe-error";
import { loadConfig } from "./config/config";
import { configureApp } from "./setup";

const SHUTDOWN_TIMEOUT_MS = 10000;

async function main(): Promise<void> {
  const config = loadConfig(process.env);

  const app = await NestFactory.create(AppModule, { bufferLogs: true, abortOnError: false });
  const logger = app.get(Logger);
  app.useLogger(logger);
  configureApp(app, { docs: config.docsEnabled });

  // SIGTERM and SIGINT close the app, which closes the database pool.
  app.enableShutdownHooks();
  for (const signal of ["SIGTERM", "SIGINT"]) {
    process.once(signal, () => {
      setTimeout(() => {
        logger.error("Shutdown timed out, forcing exit");
        process.exit(1);
      }, SHUTDOWN_TIMEOUT_MS).unref();
    });
  }

  await app.listen(config.port);
  logger.log(`Listening on port ${config.port}`);
}

main().catch((error: unknown) => {
  console.error(`Startup failed: ${describeError(error)}`);
  process.exit(1);
});
