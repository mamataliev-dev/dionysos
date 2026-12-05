import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from "@nestjs/common";
import { Pool } from "pg";
import type { QueryResult, QueryResultRow } from "pg";
import { describeError } from "../common/describe-error";
import { APP_CONFIG } from "../config/config";
import type { AppConfig } from "../config/config";

// Tables that must exist before the API can serve traffic. They are created by
// the migration step (Phase 3), never by the app itself.
export const REQUIRED_TABLES = ["products", "stock_movements"] as const;

const TIMEOUT_MS = 3000;

/** The part of a pool or client that the services use, so one transaction can pass its client around. */
export interface Queryable {
  query<T extends QueryResultRow>(text: string, params?: unknown[]): Promise<QueryResult<T>>;
}

/** PostgreSQL error code for a unique constraint violation. */
export const UNIQUE_VIOLATION = "23505";

export function isPgError(error: unknown, code: string, constraint?: string): boolean {
  const e = error as { code?: unknown; constraint?: unknown } | null;
  return e?.code === code && (constraint === undefined || e.constraint === constraint);
}

const POOL_ERROR_MESSAGE =
  /^(timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error|Cannot use a pool after calling end|Query read timeout)/i;

function isUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (error instanceof HttpException) return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code) && "severity" in error) {
    return /^(08|53|57P)/.test(code);
  }
  return (
    (typeof code === "string" && /^E[A-Z]+$/.test(code)) ||
    (typeof message === "string" && POOL_ERROR_MESSAGE.test(message))
  );
}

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

  /** Runs one query. An unreachable database becomes a 503; other errors pass through. */
  async query<T extends QueryResultRow>(
    text: string,
    params: unknown[] = [],
  ): Promise<QueryResult<T>> {
    try {
      return await this.pool.query<T>(text, params);
    } catch (error) {
      throw this.translate(error);
    }
  }

  /** Runs `work` in one transaction: commit when it resolves, roll back when it throws. */
  async transaction<T>(work: (db: Queryable) => Promise<T>): Promise<T> {
    let client;
    try {
      client = await this.pool.connect();
    } catch (error) {
      throw this.translate(error);
    }
    let broken = false;
    try {
      await client.query("BEGIN");
      const result = await work(client);
      await client.query("COMMIT");
      return result;
    } catch (error) {
      try {
        await client.query("ROLLBACK");
      } catch {
        // The connection is unusable; drop it instead of returning it to the pool.
        broken = true;
      }
      throw this.translate(error);
    } finally {
      client.release(broken);
    }
  }

  private translate(error: unknown): unknown {
    if (!isUnavailable(error)) return error;
    this.logger.error(`Database unavailable: ${describeError(error)}`);
    return new ServiceUnavailableException("database unavailable");
  }

  async onModuleDestroy(): Promise<void> {
    await this.pool.end();
  }
}
