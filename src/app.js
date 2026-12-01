'use strict';

const http = require('node:http');
const os = require('node:os');

function send(res, status, contentType, body) {
  res.writeHead(status, {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, body) {
  send(res, status, 'text/plain', `${body}\n`);
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function renderPage(total, hostname) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Visit counter</title></head>
<body>
<h1>Visit counter</h1>
<p>Total visits: <strong>${total}</strong></p>
<p>Served by: ${escapeHtml(hostname)}</p>
</body>
</html>
`;
}

function createApp(db, { hostname = os.hostname(), logger = console } = {}) {
  const routes = {
    '/': {
      async handle(res) {
        const total = await db.recordVisit();
        send(res, 200, 'text/html', renderPage(total, hostname));
      },
    },
    '/healthz': {
      async handle(res) {
        sendText(res, 200, 'ok');
      },
    },
    '/readyz': {
      async handle(res) {
        await db.checkReady();
        sendText(res, 200, 'ready');
      },
    },
  };

  return http.createServer(async (req, res) => {
    const path = req.url.split('?')[0];

    if (req.method !== 'GET' || !Object.hasOwn(routes, path)) {
      sendText(res, 404, 'not found');
      return;
    }

    try {
      await routes[path].handle(res);
    } catch (error) {
      logger.error(`GET ${path} failed: ${error.message || error.code}`);
      sendText(res, 503, 'database unavailable');
    }
  });
}

module.exports = { createApp };
