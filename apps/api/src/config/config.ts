export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface AppConfig {
  databaseUrl: string;
  port: number;
  nodeEnv: string;
  docsEnabled: boolean;
  logLevel: LogLevel;
}

export const APP_CONFIG = Symbol("APP_CONFIG");

const DEFAULT_PORT = 3000;

// Error messages never include DATABASE_URL, because it contains the password.
function loadDatabaseUrl(env: NodeJS.ProcessEnv): string {
  const value = env.DATABASE_URL;
  if (!value) {
    throw new Error("DATABASE_URL is required");
  }
  if (!URL.canParse(value) || !/^postgres(ql)?:$/.test(new URL(value).protocol)) {
    throw new Error("DATABASE_URL must be a postgres:// or postgresql:// URL");
  }
  return value;
}

function loadPort(env: NodeJS.ProcessEnv): number {
  if (!env.PORT) {
    return DEFAULT_PORT;
  }
  const port = Number(env.PORT);
  if (!/^\d+$/.test(env.PORT) || port < 1 || port > 65535) {
    throw new Error("PORT must be a whole number from 1 to 65535");
  }
  return port;
}

// ENABLE_DOCS=true|false turns Swagger UI and the OpenAPI document on or off.
// Default: on outside production.
function loadDocsEnabled(env: NodeJS.ProcessEnv, nodeEnv: string): boolean {
  if (env.ENABLE_DOCS === undefined || env.ENABLE_DOCS === "") return nodeEnv !== "production";
  if (env.ENABLE_DOCS !== "true" && env.ENABLE_DOCS !== "false") {
    throw new Error("ENABLE_DOCS must be true or false");
  }
  return env.ENABLE_DOCS === "true";
}

// Default: info, or silent under test so test output stays clean.
function loadLogLevel(env: NodeJS.ProcessEnv, nodeEnv: string): LogLevel {
  if (!env.LOG_LEVEL) return nodeEnv === "test" ? "silent" : "info";
  const level = LOG_LEVELS.find((candidate) => candidate === env.LOG_LEVEL);
  if (!level) {
    throw new Error(`LOG_LEVEL must be one of: ${LOG_LEVELS.join(", ")}`);
  }
  return level;
}

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const nodeEnv = env.NODE_ENV || "production";
  return {
    databaseUrl: loadDatabaseUrl(env),
    port: loadPort(env),
    nodeEnv,
    docsEnabled: loadDocsEnabled(env, nodeEnv),
    logLevel: loadLogLevel(env, nodeEnv),
  };
}
