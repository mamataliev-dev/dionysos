import { Injectable, Logger } from "@nestjs/common";
import { HealthIndicatorResult, HealthIndicatorService } from "@nestjs/terminus";
import { describeError } from "../common/describe-error";
import { DatabaseService } from "../database/database.service";

@Injectable()
export class DatabaseHealthIndicator {
  private readonly logger = new Logger(DatabaseHealthIndicator.name);

  constructor(
    private readonly indicator: HealthIndicatorService,
    private readonly database: DatabaseService,
  ) {}

  async isReady(key: string): Promise<HealthIndicatorResult> {
    const check = this.indicator.check(key);
    try {
      await this.database.checkReady();
      return check.up();
    } catch (error) {
      this.logger.error(`Readiness check failed: ${describeError(error)}`);
      return check.down();
    }
  }
}
