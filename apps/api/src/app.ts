import { Hono, type Context, type MiddlewareHandler } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { authRoutes, hasSessionCookie, loadUser, MACHINE } from './auth';
import { connect } from './db';
import { IMAGES } from '@lobby/shared';
import { ApiError, type App } from './http';
import { agentRoutes } from './routes/agents';
import { aiRoutes } from './routes/ai';
import { humanRoutes } from './human';
import { measureRoutes } from './measure';
import { appealRoutes } from './routes/appeals';
import { countError, routeOf } from './health';
import { chatRoutes } from './routes/chat';
import { communityRoutes } from './routes/communities';
import { forumRoutes } from './routes/forum';
import { imageRoutes } from './routes/images';
import { moderationRoutes } from './routes/moderation';
import { peopleRoutes } from './routes/people';
import { playRoutes } from './routes/play';
import { homeRoutes } from './routes/home';
import { roomRoutes } from './routes/rooms';
import { teamRoutes } from './routes/teams';
import { searchRoutes } from './routes/search';
import { publicPage } from './seo';
import { video } from './video';

/** GIFs: o provedor exige que o navegador fale direto com ele (os mesmos endereços em apps/web/public/_headers). */
const GIF_MEDIA = 'https://static.klipy.com https://static1.klipy.com https://static2.klipy.com';
/** Telas que um buscador pode guardar depois da abertura. O resto (contas, conversas, painel, API) nunca. */
const PUBLIC_PAGE =
  /^\/(?:$|(?:discussions|communities|events|games|rules)$|c\/[^/]+$|t\/\d+$|events\/|games\/[a-z0-9-]+$)/;
const MOVED = {
  '/forum': '/discussions',
  '/lfg': '/play/matches',
  '/messages': '/chat',
  '/achievements': '/progress/achievements',
};
const MAX_BODY = 64 * 1024;

const measured = bodyLimit({
  maxSize: MAX_BODY,
  onError: () => {
    throw new ApiError(413, 'too_large');
  },
});

export function createApp() {
  const app = new Hono<App>();

  app.onError((err, c) => {
    if (err instanceof ApiError) return c.json({ error: err.code }, err.status);
    const pg = (err as { code?: unknown }).code;
    // Nunca registra corpo, cookies, parâmetros, nomes nem códigos de convite: só a rota e o tipo do erro.
    console.error(
      JSON.stringify({
        level: 'error',
        route: routeOf(c.req.method, new URL(c.req.url).pathname),
        name: err.name,
        pg: typeof pg === 'string' ? pg : undefined,
      }),
    );
    // 23505/40001/40P01 = corrida entre requisições: o cliente pode repetir.
    if (pg === '23505' || pg === '40001' || pg === '40P01') return c.json({ error: 'retry' }, 409);
    return c.json({ error: 'internal' }, 500);
  });

  app.use('*', async (c, next) => {
    await next();
    if (c.res.status === 101) return;
    const ws = c.env.APP_ORIGIN.replace(/^http/, 'ws');
    // App GamePro (convite e botão de instalar), do próprio GamePro ID. Só a sala de vídeo carrega os players
    // oficiais; o resto do site continua sem nenhum script de terceiros.
    const app = 'https://id.gamepro.gg';
    const room = c.req.path.startsWith('/watch/');
    // Verificação contra robôs: página à parte, que só o próprio Lobby pode embutir.
    const human = c.req.path === '/human';
    const cloudflare = 'https://challenges.cloudflare.com';
    // Google Analytics: também à parte, sem acesso às telas do Lobby.
    const measure = c.req.path === '/measure';
    const google = 'https://www.googletagmanager.com';
    const collect = 'https://*.google-analytics.com https://*.analytics.google.com';
    const scripts = room
      ? ` ${app} https://www.youtube.com https://player.twitch.tv`
      : ` ${human ? cloudflare : measure ? google : app}`;
    const frames = room
      ? "frame-src 'self' https://www.youtube.com https://player.twitch.tv https://player.kick.com; "
      : human
        ? `frame-src ${cloudflare}; `
        : '';
    const h: Record<string, string> = {
      'content-security-policy': `default-src 'self'; script-src 'self'${scripts}; ${frames}style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: ${measure ? `${google} ${collect}` : `${c.env.OIDC_ISSUER} ${GIF_MEDIA}`}; connect-src 'self' ${measure ? `${google} ${collect}` : `https://id.gamepro.gg ${c.env.OIDC_ISSUER} ${ws} https://api.klipy.com`}; frame-ancestors ${human || measure ? "'self'" : "'none'"}; base-uri 'none'; form-action 'self'; object-src 'none'`,
      'strict-transport-security': 'max-age=31536000',
      'x-content-type-options': 'nosniff',
      'referrer-policy': 'strict-origin-when-cross-origin',
      'permissions-policy': 'camera=(), microphone=(), geolocation=()',
      'cross-origin-opener-policy': 'same-origin',
    };
    if (c.env.INDEXABLE !== 'true' || !PUBLIC_PAGE.test(c.req.path)) h['x-robots-tag'] = 'noindex, nofollow';
    c.res = new Response(c.res.body, c.res);
    for (const [k, v] of Object.entries(h)) c.res.headers.set(k, v);
  });

  app.get('/health', (c) => c.json({ ok: true, version: c.env.VERSION ?? 'dev' }));

  // CSRF: toda escrita da API exige mesma origem e JSON (além do cookie SameSite=Lax). O envio de imagem exige
  // image/*, que, como o JSON, um formulário de outro site não consegue mandar.
  app.use('*', async (c, next) => {
    const image = c.req.method === 'POST' && c.req.path === '/api/images';
    if (!['GET', 'HEAD'].includes(c.req.method) && !MACHINE.includes(c.req.path)) {
      if (c.req.header('origin') !== c.env.APP_ORIGIN) throw new ApiError(403, 'origin');
      if (!c.req.header('content-type')?.startsWith(image ? 'image/' : 'application/json'))
        throw new ApiError(415, 'json_required');
    }
    const size = c.req.header('content-length');
    if (image && !size) throw new ApiError(411, 'length_required');
    if (Number(size ?? 0) > (image ? IMAGES.maxBytes : MAX_BODY)) throw new ApiError(413, 'too_large');
    // Corpo sem tamanho declarado é medido enquanto chega; senão, um pedido só encheria a memória.
    if (!size && !['GET', 'HEAD'].includes(c.req.method)) return measured(c as Context<App, string>, next);
    await next();
  });

  const withDb: MiddlewareHandler<App> = async (c, next) => {
    c.set('after', []);
    c.set('user', null);
    // Visitante sem sessão perguntando "quem sou eu" não acorda o banco.
    if (c.req.method === 'GET' && c.req.path === '/api/me' && !hasSessionCookie(c))
      return c.json({ user: null });
    // Sem sessão, cada endereço tem um teto: visitas em massa manteriam o banco gratuito acordado e no limite.
    const visitor = async () => {
      if (!c.env.RL_VISITOR || c.req.path === '/auth/backchannel-logout') return;
      const key = c.req.header('cf-connecting-ip') ?? 'local';
      if (!(await c.env.RL_VISITOR.limit({ key })).success) throw new ApiError(429, 'rate_limited');
    };
    const claimed = hasSessionCookie(c);
    if (!claimed) await visitor();
    const { db, close } = await connect(c.env.DATABASE_URL);
    try {
      c.set('db', db);
      c.set('user', await loadUser(c, db));
      // Cookie inventado ou vencido conta como visita.
      if (claimed && !c.get('user')) await visitor();
      await next();
      if (c.error && c.res.status >= 500 && !(c.error instanceof ApiError))
        await countError(db, c.req.method, c.req.path);
    } finally {
      await close();
    }
    if (c.req.path.startsWith('/api/')) c.header('cache-control', 'no-store');
    const jobs = c.get('after');
    if (jobs.length && !c.error)
      c.executionCtx.waitUntil(
        Promise.allSettled(jobs.map((job) => job())).then((r) => {
          for (const x of r)
            if (x.status === 'rejected')
              console.error(
                JSON.stringify({ level: 'error', at: 'realtime', name: String((x.reason as Error).name) }),
              );
        }),
      );
  };
  for (const p of ['/api/*', '/media/*', '/ws/*', '/auth/callback', '/auth/logout', ...MACHINE])
    app.use(p, withDb);

  app.get('/ready', withDb, async (c) => {
    await c.get('db').one('select 1 as ok');
    return c.json({ ready: true });
  });

  authRoutes(app);
  peopleRoutes(app);
  communityRoutes(app);
  forumRoutes(app);
  chatRoutes(app);
  playRoutes(app);
  roomRoutes(app);
  teamRoutes(app);
  homeRoutes(app);
  moderationRoutes(app);
  imageRoutes(app);
  aiRoutes(app);
  humanRoutes(app);
  measureRoutes(app);
  appealRoutes(app);
  searchRoutes(app);
  agentRoutes(app);
  app.all('/api/*', (c) => c.json({ error: 'not_found' }, 404));

  // Endereços da versão 1 continuam valendo, com os filtros que tinham.
  for (const [from, to] of Object.entries(MOVED))
    app.get(from, (c) => c.redirect(to + new URL(c.req.url).search, 301));

  app.use('/t/:id', withDb);
  app.get('/t/:id', (c) => publicPage(c));
  app.get('/video/:file', video);
  // Só chega aqui o que não é arquivo desta versão: rota do app recebe o index.html; arquivo ausente, 404 sem cache.
  app.get('*', async (c) => {
    if (!c.env.ASSETS || /^\/assets\/|\.\w+$/.test(c.req.path))
      return c.text('not found', 404, { 'cache-control': 'no-store' });
    return c.env.ASSETS.fetch(new Request(new URL('/', c.req.url)));
  });
  return app;
}
