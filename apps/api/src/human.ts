import { z } from 'zod';
import type { Hono } from 'hono';
import { ApiError, body, writer, type App, type Ctx, type User } from './http';

const DAYS = 90;
const ACTION = 'publish';
const SITEVERIFY = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';

/**
 * Quem publica ou aborda alguém: além de `writer`, confirma uma vez a cada 90 dias que é uma pessoa.
 * Sem o segredo configurado, a verificação fica desligada (desenvolvimento).
 */
export async function publisher(c: Ctx): Promise<User> {
  const user = await writer(c);
  if (c.env.TURNSTILE_SECRET && !(user.human_until && user.human_until > new Date()))
    throw new ApiError(403, 'human_required');
  return user;
}

/** Página isolada, aberta num iframe do próprio Lobby: só ela carrega o script da Cloudflare (CSP em app.ts). */
const page = (sitekey: string) => `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>GamePro Lobby</title>
    <style>html{color-scheme:dark;background:#1a201b}body{margin:0;display:grid;place-items:center;min-height:100vh}#check{width:300px;min-height:65px;border-radius:4px;background:#242c25;animation:p 2s ease-in-out infinite}@keyframes p{50%{background:#303a32}}@media (prefers-reduced-motion:reduce){#check{animation:none}}</style>
  </head>
  <body>
    <div id="check" data-sitekey="${sitekey}" data-action="${ACTION}"></div>
    <script src="/human.js"></script>
    <script src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=startCheck" async defer></script>
  </body>
</html>`;

export function humanRoutes(app: Hono<App>) {
  app.get('/human', (c) => {
    const key = c.env.TURNSTILE_SITEKEY ?? '';
    if (!/^[\w-]{10,64}$/.test(key)) return c.text('not found', 404);
    return c.html(page(key), 200, { 'cache-control': 'no-store' });
  });
  app.post('/api/human', async (c) => {
    const user = await writer(c);
    const { token } = await body(c, z.object({ token: z.string().min(1).max(2048) }));
    if (!c.env.TURNSTILE_SECRET) return c.json({ ok: true });
    let r: { success?: boolean; action?: string; hostname?: string };
    try {
      const res = await fetch(c.env.TURNSTILE_URL ?? SITEVERIFY, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          secret: c.env.TURNSTILE_SECRET,
          response: token,
          remoteip: c.req.header('cf-connecting-ip') ?? '',
        }),
      });
      r = await res.json();
    } catch {
      throw new ApiError(503, 'human_unavailable');
    }
    // O token precisa ter sido emitido aqui e para isto; um token de outro site não serve.
    if (!r.success || r.action !== ACTION || r.hostname !== new URL(c.env.APP_ORIGIN).hostname)
      throw new ApiError(403, 'human_failed');
    await c
      .get('db')
      .q(`update users set human_until = now() + $2 * interval '1 day' where id = $1`, [user.id, DAYS]);
    return c.json({ ok: true });
  });
}
