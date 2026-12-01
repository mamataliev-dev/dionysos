'use strict';

const DEFAULT_PORT = 3000;

// Error messages never include DATABASE_URL, because it contains the password.
function loadDatabaseUrl(env) {
  const value = env.DATABASE_URL;
  if (!value) {
    throw new Error('DATABASE_URL is required');
  }
  if (!URL.canParse(value) || !/^postgres(ql)?:$/.test(new URL(value).protocol)) {
    throw new Error('DATABASE_URL must be a postgres:// or postgresql:// URL');
  }
  return value;
}

function loadPort(env) {
  if (!env.PORT) {
    return DEFAULT_PORT;
  }
  const port = Number(env.PORT);
  if (!/^\d+$/.test(env.PORT) || port < 1 || port > 65535) {
    throw new Error('PORT must be a whole number from 1 to 65535');
  }
  return port;
}

module.exports = { loadDatabaseUrl, loadPort };
