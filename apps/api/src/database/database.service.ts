import { Inject, Injectable, Logger, OnModuleDestroy } from "@nestjs/common";
import { Pool } from "pg";
import { describeError } from "../common/describe-error";
import { APP_CONFIG } from "../config/config";
import type { AppConfig } from "../config/config";

// Only the readiness check uses this pool. It is the one place that runs SQL by
// hand, because "does the table exist" is not something the ORM can ask.
// Services use PrismaService; never add queries here.

// Tables that must exist before the API can serve traffic. They are created by
// the migration step (Phase 3), never by the app itself.
export const REQUIRED_TABLES = ["products", "stock_movements"] as const;

const TIMEOUT_MS = 3000;

@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: Pool;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    // The pool connects lazily, so the app starts even when the database is down.
    this.pool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      connectionTimeoutMillis: TIMEOUT_MS,
      query_timeout: TIMEOUT_MS,
    });
    // Without this handler an idle client error would crash the process.
    this.pool.on("error", (error) => {
      this.logger.error(`Database pool error: ${describeError(error)}`);
    });
  }

  /** Resolves when the database answers and every required table exists. */
  async checkReady(): Promise<void> {
    const { rows } = await this.pool.query<{ name: string }>(
      `SELECT name FROM unnest($1::text[]) AS name
        WHERE to_regclass(quote_ident(name)) IS NULL`,
      [REQUIRED_TABLES],
    );
    if (rows.length > 0) {
      throw new Error(`missing tables: ${rows.map((row) => row.name).join(", ")}`);
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
