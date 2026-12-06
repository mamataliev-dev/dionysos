import {
  HttpException,
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  ServiceUnavailableException,
} from "@nestjs/common";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { describeError } from "../common/describe-error";
import { APP_CONFIG } from "../config/config";
import type { AppConfig } from "../config/config";
import { Prisma, PrismaClient } from "../generated/prisma/client";

const TIMEOUT_MS = 3000;

/** Prisma error codes that mean the database cannot be reached (or answered too slowly). */
const UNAVAILABLE_CODES = new Set(["P1001", "P1002", "P1008", "P1017", "P2024"]);

/** Node socket error codes such as ECONNREFUSED or ETIMEDOUT. */
const SOCKET_CODE = /^E[A-Z]+$/;

/** PostgreSQL class 08 (connection), 53 (resources) and 57P (shutdown) SQLSTATEs. */
const UNAVAILABLE_SQLSTATE = /^(08|53|57P)/;

const POOL_ERROR_MESSAGE =
  /^(timeout exceeded when trying to connect|Connection terminated|Client has encountered a connection error|Cannot use a pool after calling end|Query read timeout)/i;

/** `kind`s of the driver adapter error that mean the database cannot be reached. */
const UNAVAILABLE_KINDS = new Set([
  "DatabaseNotReachable",
  "ConnectionClosed",
  "SocketTimeout",
  "TooManyConnections",
  "TlsConnectionError",
]);

/** The SQLSTATE and `kind` the driver adapter attaches to a known request error. */
function adapterCause(error: Prisma.PrismaClientKnownRequestError): {
  originalCode?: unknown;
  kind?: unknown;
} {
  const meta = error.meta as { driverAdapterError?: { cause?: object } } | undefined;
  return meta?.driverAdapterError?.cause ?? {};
}

export function isUnavailable(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  if (error instanceof HttpException) return false;
  // Initialization errors also cover bad credentials (P1000); those are a
  // misconfiguration, so they stay a 500.
  if (error instanceof Prisma.PrismaClientInitializationError) {
    return error.errorCode !== "P1000" && error.errorCode !== "P1003";
  }
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (UNAVAILABLE_CODES.has(error.code)) return true;
    // A dual-stack host (localhost -> ::1 and 127.0.0.1) fails with an
    // AggregateError, which the adapter passes on with the socket code
    // (ECONNREFUSED, ...) as the Prisma code.
    if (SOCKET_CODE.test(error.code)) return true;
    const { originalCode, kind } = adapterCause(error);
    return (
      (typeof originalCode === "string" && UNAVAILABLE_SQLSTATE.test(originalCode)) ||
      (typeof kind === "string" && UNAVAILABLE_KINDS.has(kind))
    );
  }
  return (
    (typeof code === "string" && (UNAVAILABLE_SQLSTATE.test(code) || SOCKET_CODE.test(code))) ||
    (typeof message === "string" && POOL_ERROR_MESSAGE.test(message))
  );
}

/**
 * The one Prisma client of the app. The pool connects lazily, so the app starts
 * while the database is down. Services wrap their work in `guard()` so an
 * unreachable database becomes `503 database unavailable`.
 */
@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  private readonly pool: Pool;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    const pool = new Pool({
      connectionString: config.databaseUrl,
      max: 5,
      connectionTimeoutMillis: TIMEOUT_MS,
      query_timeout: TIMEOUT_MS,
    });
    super({ adapter: new PrismaPg(pool) });
    this.pool = pool;
    // An idle client can fail (for example when the database restarts). Without
    // a listener, that 'error' event would crash the process.
    pool.on("error", (error) => {
      this.logger.error(`Database pool error: ${describeError(error)}`);
    });
  }

  /** Runs `work`. An unreachable database becomes a 503; every other error passes through. */
  async guard<T>(work: () => Promise<T>): Promise<T> {
    try {
      return await work();
    } catch (error) {
      if (!isUnavailable(error)) throw error;
      this.logger.error(`Database unavailable: ${describeError(error)}`);
      throw new ServiceUnavailableException("database unavailable");
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
    // Ending an already ended pool throws; ignore that.
    await this.pool.end().catch(() => undefined);
  }
}
