import { Module, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";
import { AllExceptionsFilter } from "./common/all-exceptions.filter";
import { APP_CONFIG } from "./config/config";
import type { AppConfig } from "./config/config";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ProductsModule } from "./products/products.module";
import { StockModule } from "./stock/stock.module";
import { GLOBAL_PREFIX } from "./setup";

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => ({
        pinoHttp: {
          level: config.nodeEnv === "test" ? "silent" : "info",
          redact: ["req.headers.authorization", "req.headers.cookie"],
          // Probes run every few seconds; logging them only adds noise.
          autoLogging: {
            ignore: (req) => (req.url ?? "").split("?")[0] === `/${GLOBAL_PREFIX}/healthz`,
          },
          transport: config.nodeEnv === "development" ? { target: "pino-pretty" } : undefined,
        },
      }),
    }),
    DatabaseModule,
    PrismaModule,
    HealthModule,
    ProductsModule,
    StockModule,
  ],
  providers: [
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
