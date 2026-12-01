'use strict';

const { Pool } = require('pg');

const TIMEOUT_MS = 3000;

function createDb(connectionString) {
  const pool = new Pool({
    connectionString,
    connectionTimeoutMillis: TIMEOUT_MS,
    query_timeout: TIMEOUT_MS,
  });

  // Without this handler, losing an idle connection would crash the process.
  pool.on('error', (error) => {
    console.error(`Database connection lost: ${error.message}`);
  });

  return {
    async migrate() {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS counters (
          username TEXT PRIMARY KEY,
          count BIGINT NOT NULL
        )
      `);
    },

    // A single statement, so concurrent requests cannot lose an increment.
    async incrementCounter(username) {
      const { rows } = await pool.query(
        `INSERT INTO counters (username, count) VALUES ($1, 1)
         ON CONFLICT (username) DO UPDATE SET count = counters.count + 1
         RETURNING count`,
        [username],
      );
      return Number(rows[0].count);
    },

    async checkReady() {
      await pool.query('SELECT 1 FROM counters LIMIT 1');
    },

    async close() {
      await pool.end();
    },
  };
}

module.exports = { createDb };
