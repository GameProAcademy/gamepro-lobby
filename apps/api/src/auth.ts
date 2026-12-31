import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';
import { pickLocale } from '@lobby/shared';
import type { Hono } from 'hono';
import { getCookie, setCookie, deleteCookie } from 'hono/cookie';
import type { Db } from './db';
import type { Env } from './env';
import { after, ApiError, type App, type Ctx, type User } from './http';
import { syncPhoto } from './photo';

/**
 * BFF do GamePro ID: Authorization Code + PKCE S256 feito no servidor. O navegador só recebe um cookie de
 * sessão opaco (HttpOnly). Os tokens OAuth são usados uma vez, no callback, e descartados.
 */
const SESSION = '__Host-lobby_session';
const LOGIN = '__Host-lobby_login';
const SESSION_DAYS = 7;
/** Chamadas do servidor do GamePro ID, sem navegador nem origem. */
export const MACHINE = ['/auth/backchannel-logout', '/auth/profile-changed'];
const cookie = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' } as const;

const b64url = (buf: Uint8Array) =>
  btoa(String.fromCharCode(...buf))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const random = () => b64url(crypto.getRandomValues(new Uint8Array(32)));
const sha256 = async (s: string) =>
  b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))));

/** Encerra na hora as telas abertas de quem perdeu a sessão, em vez de esperar a reautorização periódica. */
export const disconnect = (c: Ctx, userId: string) =>
  after(c, async () => c.env.HUBS?.getByName(userId).reauth(userId));

interface Discovery {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  end_session_endpoint: string;
}
/** GamePro ID lento ou fora do ar não pode prender a pessoa numa tela em branco. */
const identity = (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
const cache = new Map<string, { meta: Discovery; jwks: ReturnType<typeof createRemoteJWKSet>; at: number }>();
async function provider(env: Env) {
  const hit = cache.get(env.OIDC_ISSUER);
  if (hit && Date.now() - hit.at < 3_600_000) return hit;
  const res = await identity(`${env.OIDC_ISSUER}/.well-known/openid-configuration`).catch(() => null);
  if (!res?.ok) {
    // Endereços do GamePro ID quase nunca mudam: numa queda curta, os últimos conhecidos ainda servem.
    if (hit) return hit;
    throw new ApiError(502, 'identity_unavailable');
  }
  const meta = await res.json<Discovery>();
  if (meta.issuer !== env.OIDC_ISSUER) throw new ApiError(502, 'identity_unavailable');
  const entry = { meta, jwks: createRemoteJWKSet(new URL(meta.jwks_uri)), at: Date.now() };
  cache.set(env.OIDC_ISSUER, entry);
  return entry;
}

/** Só caminhos internos: impede redirecionamento aberto. */
export const safeReturn = (path: string | undefined) =>
  path && /^\/(?![/\\])[^\\\s]*$/.test(path) && !path.startsWith('/auth/') ? path : '/';

export async function loadUser(c: Ctx, db: Db): Promise<User | null> {
  const token = getCookie(c, SESSION);
  if (!token) return null;
  const user = await db.one<User>(
    `select u.id, u.sub, u.handle, u.display_name, u.avatar_url, u.locale, u.staff_role, u.suspended_until, u.ai_enabled, u.human_until
       from sessions s join users u on u.id = s.user_id where s.token_hash = $1 and s.expires_at > now()`,
    [await sha256(token)],
  );
  return user ?? null;
}
/** Hash da sessão atual, a que o aparelho fica preso. */
export async function sessionHash(c: Ctx): Promise<string> {
  const token = getCookie(c, SESSION);
  if (!token) throw new ApiError(401, 'login_required');
  return sha256(token);
}
export const hasSessionCookie = (c: Ctx) => Boolean(getCookie(c, SESSION));

async function upsertUser(db: Db, env: Env, claims: JWTPayload, acceptLanguage: string): Promise<string> {
  const str = (k: string) => (typeof claims[k] === 'string' && claims[k] ? claims[k] : null);
  const name = (str('nickname') ?? str('name') ?? 'Player').slice(0, 60);
  const staff = env.SUPER_ADMIN_SUBS.split(',')
    .map((s) => s.trim())
    .includes(claims.sub ?? '')
    ? 'super_admin'
    : null;
  const picture = str('picture')?.startsWith('https://') ? str('picture') : null;
  const existing = await db.one<{ id: string }>(
    `update users set avatar_url = $3, gamepro_id = $4, country = $5, last_seen_at = now(),
            staff_role = coalesce($6, staff_role)
      where iss = $1 and sub = $2 returning id`,
    [env.OIDC_ISSUER, claims.sub, picture, str('gamepro_id'), str('country'), staff],
  );
  if (existing) return existing.id;
  const base =
    name
      .normalize('NFD')
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '')
      .slice(0, 17) || 'player';
  const locale = pickLocale([
    str('locale') ?? '',
    ...acceptLanguage.split(',').map((l) => l.split(';')[0] ?? ''),
  ]);
  for (let attempt = 0; attempt < 6; attempt++) {
    const suffix = Array.from(crypto.getRandomValues(new Uint8Array(4)), (b) => (b % 36).toString(36)).join(
      '',
    );
    const handle = attempt === 0 && base.length >= 3 ? base : `${base}_${suffix}`;
    const row = await db.one<{ id: string }>(
      `insert into users (iss, sub, gamepro_id, handle, display_name, avatar_url, country, locale, staff_role)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict do nothing returning id`,
      [env.OIDC_ISSUER, claims.sub, str('gamepro_id'), handle, name, picture, str('country'), locale, staff],
    );
    if (row) return row.id;
    // Conflito pode ser de handle (tenta outro) ou login simultâneo da mesma pessoa (usa a conta criada).
    const raced = await db.one<{ id: string }>('select id from users where iss = $1 and sub = $2', [
      env.OIDC_ISSUER,
      claims.sub,
    ]);
    if (raced) return raced.id;
  }
  throw new ApiError(500, 'handle_unavailable');
}

export function authRoutes(app: Hono<App>) {
  app.use('/auth/*', async (c, next) => {
    const key = c.req.header('cf-connecting-ip') ?? 'local';
    if (!MACHINE.includes(c.req.path) && c.env.RL_AUTH && !(await c.env.RL_AUTH.limit({ key })).success)
      throw new ApiError(429, 'rate_limited');
    c.header('cache-control', 'no-store');
    await next();
  });

  app.get('/auth/login', async (c) => {
    const idp = await provider(c.env).catch(() => null);
    if (!idp) return c.redirect('/?auth_error=unavailable');
    const { meta } = idp;
    const login = { state: random(), nonce: random(), verifier: random(), to: safeReturn(c.req.query('to')) };
    setCookie(c, LOGIN, b64url(new TextEncoder().encode(JSON.stringify(login))), { ...cookie, maxAge: 600 });
    const url = new URL(meta.authorization_endpoint);
    url.search = new URLSearchParams({
      response_type: 'code',
      client_id: c.env.OIDC_CLIENT_ID,
      redirect_uri: `${c.env.APP_ORIGIN}/auth/callback`,
      scope: 'openid profile',
      state: login.state,
      nonce: login.nonce,
      code_challenge: await sha256(login.verifier),
      code_challenge_method: 'S256',
      ui_locales: pickLocale([c.req.query('lang') ?? '']),
    }).toString();
    return c.redirect(url.toString());
  });

  app.get('/auth/callback', async (c) => {
    const raw = getCookie(c, LOGIN);
    deleteCookie(c, LOGIN, cookie);
    const fail = (code: string) => c.redirect(`/?auth_error=${code}`);
    let login: { state: string; nonce: string; verifier: string; to: string };
    try {
      login = JSON.parse(atob((raw ?? '').replaceAll('-', '+').replaceAll('_', '/'))) as typeof login;
    } catch {
      return fail('expired');
    }
    if (!login.state || c.req.query('state') !== login.state) return fail('expired');
    if (c.req.query('error'))
      return fail(c.req.query('error') === 'access_denied' ? 'access_denied' : 'failed');
    const idp = await provider(c.env).catch(() => null);
    if (!idp) return fail('unavailable');
    const { meta, jwks } = idp;
    const res = await identity(meta.token_endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: c.env.OIDC_CLIENT_ID,
        code: c.req.query('code') ?? '',
        redirect_uri: `${c.env.APP_ORIGIN}/auth/callback`,
        code_verifier: login.verifier,
      }),
    }).catch(() => null);
    if (!res || res.status >= 500) return fail('unavailable');
    if (!res.ok) return fail('failed');
    const { id_token } = await res.json<{ id_token?: string }>();
    let claims: JWTPayload;
    try {
      claims = (
        await jwtVerify(id_token ?? '', jwks, { issuer: c.env.OIDC_ISSUER, audience: c.env.OIDC_CLIENT_ID })
      ).payload;
      if (claims.nonce !== login.nonce || !claims.sub) throw new Error('nonce');
    } catch {
      return fail('failed');
    }
    const db = c.get('db');
    // Sessão sempre nova após o login (sem fixação); a anterior deste navegador é encerrada.
    const token = random();
    const old = getCookie(c, SESSION);
    const oldHash = old ? await sha256(old) : null;
    await db.tx(async (tx) => {
      const userId = await upsertUser(tx, c.env, claims, c.req.header('accept-language') ?? '');
      if (oldHash) await tx.q('delete from sessions where token_hash = $1', [oldHash]);
      await tx.q('delete from sessions where user_id = $1 and expires_at < now()', [userId]);
      await tx.q(
        `insert into sessions (token_hash, user_id, sid, expires_at) values ($1,$2,$3, now() + $4 * interval '1 day')`,
        [await sha256(token), userId, typeof claims.sid === 'string' ? claims.sid : null, SESSION_DAYS],
      );
    });
    setCookie(c, SESSION, token, { ...cookie, maxAge: SESSION_DAYS * 86400 });
    return c.redirect(safeReturn(login.to));
  });

  // POST: um link ou imagem de outro site não consegue deslogar ninguém.
  app.post('/auth/logout', async (c) => {
    const token = getCookie(c, SESSION);
    if (token) {
      const gone = await c
        .get('db')
        .one<{ user_id: string }>('delete from sessions where token_hash = $1 returning user_id', [
          await sha256(token),
        ]);
      if (gone) disconnect(c, gone.user_id);
    }
    deleteCookie(c, SESSION, cookie);
    // A saída do Lobby já valeu. Sem o GamePro ID no ar, resta voltar ao início.
    const idp = await provider(c.env).catch(() => null);
    if (!idp) return c.json({ url: `${c.env.APP_ORIGIN}/` });
    const url = new URL(idp.meta.end_session_endpoint);
    url.search = new URLSearchParams({
      client_id: c.env.OIDC_CLIENT_ID,
      post_logout_redirect_uri: `${c.env.APP_ORIGIN}/`,
    }).toString();
    return c.json({ url: url.toString() });
  });

  // O GamePro ID avisa que a foto de alguém mudou. O aviso não traz a foto nem prova nada: só faz o Lobby ir conferir lá.
  app.post('/auth/profile-changed', async (c) => {
    const p = await c.req.json<{ gamepro_id?: unknown }>().catch(() => null);
    const id = typeof p?.gamepro_id === 'string' && /^[A-Za-z0-9]{6}$/.test(p.gamepro_id) ? p.gamepro_id : '';
    if (id && (!c.env.RL_AUTH || (await c.env.RL_AUTH.limit({ key: `photo:${id}` })).success)) {
      const db = c.get('db');
      const user = await db.one<{ id: string; gamepro_id: string }>(
        `select id, gamepro_id from users where gamepro_id = $1 and iss = $2`,
        [id, c.env.OIDC_ISSUER],
      );
      if (user) await syncPhoto(c.env, db, user);
    }
    // Sempre a mesma resposta: não revela quem tem conta no Lobby.
    return c.body(null, 204);
  });

  // OIDC Back-Channel Logout: sair do GamePro ID encerra o Lobby.
  app.post('/auth/backchannel-logout', async (c) => {
    const form = await c.req.parseBody();
    const { jwks } = await provider(c.env);
    let p: JWTPayload;
    try {
      p = (
        await jwtVerify(typeof form.logout_token === 'string' ? form.logout_token : '', jwks, {
          issuer: c.env.OIDC_ISSUER,
          audience: c.env.OIDC_CLIENT_ID,
          maxTokenAge: '5 minutes',
        })
      ).payload;
      const events = p.events as Record<string, unknown> | undefined;
      if (!events?.['http://schemas.openid.net/event/backchannel-logout'] || 'nonce' in p || !p.jti)
        throw new Error('claims');
      if (!p.sid && !p.sub) throw new Error('subject');
    } catch {
      throw new ApiError(400, 'invalid_logout_token');
    }
    const db = c.get('db');
    await db.q(`delete from logout_jtis where seen_at < now() - interval '1 hour'`);
    const fresh = await db.one(
      'insert into logout_jtis (jti) values ($1) on conflict do nothing returning jti',
      [p.jti],
    );
    if (!fresh) throw new ApiError(400, 'invalid_logout_token');
    const gone =
      typeof p.sid === 'string'
        ? await db.q<{ user_id: string }>('delete from sessions where sid = $1 returning user_id', [p.sid])
        : await db.q<{ user_id: string }>(
            'delete from sessions where user_id in (select id from users where iss = $1 and sub = $2) returning user_id',
            [c.env.OIDC_ISSUER, p.sub],
          );
    for (const id of new Set(gone.map((s) => s.user_id))) disconnect(c, id);
    return c.body(null, 200);
  });
}
