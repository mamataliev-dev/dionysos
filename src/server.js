'use strict';

const { createApp } = require('./app');
const { loadDatabaseUrl, loadPort } = require('./config');
const { createDb } = require('./db');

const SHUTDOWN_TIMEOUT_MS = 10000;

function main() {
  const port = loadPort(process.env);
  const db = createDb(loadDatabaseUrl(process.env));
  const server = createApp(db);

  server.on('error', (error) => {
    console.error(`Server error: ${error.message}`);
    process.exit(1);
  });

  let shuttingDown = false;

  function shutdown(signal) {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    console.log(`Received ${signal}, shutting down`);

    setTimeout(() => {
      console.error('Shutdown timed out, forcing exit');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS).unref();

    server.close(async () => {
      try {
        await db.close();
        console.log('Shutdown complete');
        process.exit(0);
      } catch (error) {
        console.error(`Shutdown failed: ${error.message}`);
        process.exit(1);
      }
    });
  }

  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);

  server.listen(port, () => {
    console.log(`Listening on port ${port}`);
  });
}

try {
  main();
} catch (error) {
  console.error(`Startup failed: ${error.message}`);
  process.exit(1);
}
