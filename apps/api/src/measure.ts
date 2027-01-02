import type { Hono } from 'hono';
import type { App } from './http';

/** Página isolada do Google Analytics, aberta num iframe só com a medição permitida (CSP em app.ts). */
const PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="referrer" content="no-referrer" />
    <title>GamePro Lobby</title>
  </head>
  <body>
    <script src="/measure.js"></script>
  </body>
</html>`;

export function measureRoutes(app: Hono<App>) {
  app.get('/measure', (c) => c.html(PAGE, 200, { 'cache-control': 'no-store' }));
}
