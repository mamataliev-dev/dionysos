'use strict';

const { loadDatabaseUrl } = require('./config');
const { createDb } = require('./db');

async function main() {
  const db = createDb(loadDatabaseUrl(process.env));
  try {
    await db.migrate();
    console.log('Migration complete');
  } finally {
    await db.close();
  }
}

main().catch((error) => {
  console.error(`Migration failed: ${error.message || error.code}`);
  process.exitCode = 1;
});
