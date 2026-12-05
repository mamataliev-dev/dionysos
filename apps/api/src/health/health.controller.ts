import { Controller, Get, ServiceUnavailableException } from "@nestjs/common";
import { HealthCheckService } from "@nestjs/terminus";
import { DatabaseHealthIndicator } from "./database.health";

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly database: DatabaseHealthIndicator,
  ) {}

  /** Liveness: never touches the database. */
  @Get("healthz")
  healthz() {
    return { status: "ok" };
  }

  /** Readiness: the database is reachable and the tables exist. */
  @Get("readyz")
  async readyz() {
    try {
      return await this.health.check([() => this.database.isReady("database")]);
    } catch {
      throw new ServiceUnavailableException("database unavailable");
    }
  }
}
