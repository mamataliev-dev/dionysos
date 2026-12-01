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
        CREATE TABLE IF NOT EXISTS visits (
          id BIGSERIAL PRIMARY KEY,
          visited_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
      `);
    },

    async recordVisit() {
      await pool.query('INSERT INTO visits DEFAULT VALUES');
      const { rows } = await pool.query('SELECT count(*) AS total FROM visits');
      return Number(rows[0].total);
    },

    async checkReady() {
      await pool.query('SELECT 1 FROM visits LIMIT 1');
    },

    async close() {
      await pool.end();
    },
  };
}

module.exports = { createDb };
