'use strict';

const http = require('node:http');
const os = require('node:os');

const DEFAULT_USER = 'guest';
const USERNAME_PATTERN = /^[A-Za-z0-9_-]{1,32}$/;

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

function renderPage(username, count, hostname) {
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><title>Visit counter</title></head>
<body>
<h1>Visit counter</h1>
<p>User: ${escapeHtml(username)}</p>
<p>Your visits: <strong>${count}</strong></p>
<p>Served by: ${escapeHtml(hostname)}</p>
</body>
</html>
`;
}

function createApp(db, { hostname = os.hostname(), logger = console } = {}) {
  const routes = {
    '/': {
      async handle(res, query) {
        const username = query.get('user') ?? DEFAULT_USER;
        if (!USERNAME_PATTERN.test(username)) {
          sendText(res, 400, 'user must be 1-32 letters, digits, "-" or "_"');
          return;
        }
        const count = await db.incrementCounter(username);
        send(res, 200, 'text/html', renderPage(username, count, hostname));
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
    const [path, ...queryParts] = req.url.split('?');

    if (req.method !== 'GET' || !Object.hasOwn(routes, path)) {
      sendText(res, 404, 'not found');
      return;
    }

    try {
      await routes[path].handle(res, new URLSearchParams(queryParts.join('?')));
    } catch (error) {
      logger.error(`GET ${path} failed: ${error.message || error.code}`);
      sendText(res, 503, 'database unavailable');
    }
  });
}

module.exports = { createApp };
