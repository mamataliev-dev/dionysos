import { Module, ValidationPipe } from "@nestjs/common";
import { APP_FILTER, APP_PIPE } from "@nestjs/core";
import { LoggerModule } from "nestjs-pino";
import { AllExceptionsFilter } from "./common/all-exceptions.filter";
import { loggerOptions } from "./common/logger";
import { APP_CONFIG } from "./config/config";
import type { AppConfig } from "./config/config";
import { ConfigModule } from "./config/config.module";
import { DatabaseModule } from "./database/database.module";
import { HealthModule } from "./health/health.module";
import { PrismaModule } from "./prisma/prisma.module";
import { ProductsModule } from "./products/products.module";
import { StockModule } from "./stock/stock.module";

@Module({
  imports: [
    ConfigModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG],
      // configureApp() logs the requests; the module only binds that request logger
      // to the logs written while a request is handled.
      useFactory: (config: AppConfig) => ({
        pinoHttp: loggerOptions(config),
        useExisting: true as const,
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
