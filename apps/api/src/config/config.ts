export interface AppConfig {
  databaseUrl: string;
  port: number;
  nodeEnv: string;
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

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  return {
    databaseUrl: loadDatabaseUrl(env),
    port: loadPort(env),
    nodeEnv: env.NODE_ENV || "production",
  };
}
