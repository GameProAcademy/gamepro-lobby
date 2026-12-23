// Carga local: Worker real (workerd) + Durable Objects + Postgres desta máquina. Mede o nosso código e as nossas
// consultas com volume; não mede a rede da Cloudflare nem o Neon. Nunca aponte para produção.
import { spawn, execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import pg from 'pg';

const DB = process.env.LOAD_DATABASE_URL;
if (!DB || !/localhost|127\.0\.0\.1/.test(DB)) throw new Error('LOAD_DATABASE_URL local é obrigatória');
const ORIGIN = 'http://localhost:8788';
const PEOPLE = 200;
const READERS = Number(process.env.LOAD_READERS ?? 25);
const SECONDS = Number(process.env.LOAD_SECONDS ?? 15);
const sql = new pg.Client({ connectionString: DB });
await sql.connect();
await sql.query('drop schema public cascade; create schema public');
execFileSync('node', ['scripts/migrate.mjs'], { env: { ...process.env, DATABASE_URL: DB } });

// ── Volume parecido com o de uma comunidade ativa
const one = async (q, p) => (await sql.query(q, p)).rows[0];
await sql.query(
  `insert into users (iss, sub, handle, display_name, human_until)
   select 'carga', 'c' || n, 'pessoa_' || n, 'Pessoa ' || n, now() + interval '1 day' from generate_series(1, 2000) n`,
);
const owner = (await one(`select id from users where handle = 'pessoa_1'`)).id;
await sql.query(
  `insert into communities (slug, name, owner_id, game_id, member_count) select 'carga-' || n, 'Comunidade ' || n, $1, 'cs2', 2000
     from generate_series(1, 40) n`,
  [owner],
);
await sql.query(
  `insert into community_roles (community_id, name, permissions, position, is_default)
   select id, 'Membro', '{publish,reply}', 0, true from communities`,
);
await sql.query(
  `insert into memberships (community_id, user_id, role_id) select r.community_id, u.id, r.id from community_roles r cross join users u`,
);
await sql.query(
  `insert into conversations (kind, community_id, name) select 'channel', id, 'geral' from communities`,
);
await sql.query(
  `insert into topics (community_id, author_id, game_id, title, body, last_activity_at)
   select c.id, u.id, 'cs2', 'Assunto numero ' || n, repeat('texto de exemplo ', 40), now() - n * interval '1 minute'
     from generate_series(1, 20000) n
     join lateral (select id from communities order by slug offset n % 40 limit 1) c on true
     join lateral (select id from users where handle = 'pessoa_' || (1 + n % 2000)) u on true`,
);
await sql.query(
  `insert into replies (topic_id, author_id, body) select 1 + n % 20000, u.id, 'resposta de exemplo ' || n
     from generate_series(1, 60000) n join users u on u.handle = 'pessoa_' || (1 + n % 2000)`,
);
const room = (
  await one(
    `select v.id from conversations v join communities c on c.id = v.community_id where c.slug = 'carga-1'`,
  )
).id;
await sql.query(
  `insert into messages (conversation_id, author_id, client_id, body)
   select v.id, u.id, gen_random_uuid(), 'mensagem ' || n from generate_series(1, 100000) n
     join lateral (select id from conversations order by id offset n % 40 limit 1) v on true
     join users u on u.handle = 'pessoa_' || (1 + n % 2000)`,
);
const cookies = [];
for (const { id } of (await sql.query(`select id from users order by created_at, handle limit ${PEOPLE}`))
  .rows) {
  const token = randomBytes(32).toString('base64url');
  const hash = createHash('sha256').update(token).digest('base64url');
  await sql.query(
    `insert into sessions (token_hash, user_id, expires_at) values ($1,$2, now() + interval '1 day')`,
    [hash, id],
  );
  cookies.push(`__Host-lobby_session=${token}`);
}
await sql.query('analyze');

const vars = {
  DATABASE_URL: DB,
  APP_ORIGIN: ORIGIN,
  OIDC_ISSUER: 'http://localhost:1',
  SUPER_ADMIN_SUBS: 'ninguem',
};
const worker = spawn(
  'node_modules/.bin/wrangler',
  [
    'dev',
    '--port',
    '8788',
    '--local',
    '--log-level',
    'error',
    '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
  ],
  { cwd: 'apps/api', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: 'ignore' },
);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rank = (list, p) => {
  const s = [...list].sort((a, b) => a - b);
  return Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))] ?? 0);
};
const row = (name, times, bad) =>
  console.log(
    `${name.padEnd(34)} ${String(times.length).padStart(6)}  p50 ${String(rank(times, 0.5)).padStart(5)} ms  p95 ${String(rank(times, 0.95)).padStart(5)} ms  p99 ${String(rank(times, 0.99)).padStart(5)} ms  erros ${bad}`,
  );
let failed = 0;
try {
  for (let i = 0; ; i++) {
    const up = await fetch(`${ORIGIN}/ready`).then(
      (r) => r.ok,
      () => false,
    );
    if (up) break;
    if (i > 60) throw new Error('Worker não subiu');
    await sleep(1000);
  }

  // ── Leitura: ${READERS} pessoas navegando sem pausa
  const paths = {
    início: '/api/topics',
    'fórum, busca': '/api/topics?q=exemplo',
    'fórum, página 50': '/api/topics?page=50',
    tópico: '/api/topics/77',
    comunidade: '/api/communities/carga-1',
    comunidades: '/api/communities',
    'chat, mensagens': `/api/conversations/${room}/messages`,
    ranking: '/api/leaderboard?period=week',
    'quem sou eu': '/api/me',
    eventos: '/api/events',
  };
  const seen = Object.fromEntries(Object.keys(paths).map((k) => [k, { times: [], bad: 0 }]));
  const end = Date.now() + SECONDS * 1000;
  await Promise.all(
    Array.from({ length: READERS }, async (_, w) => {
      const names = Object.keys(paths);
      for (let i = w; Date.now() < end; i++) {
        const name = names[i % names.length];
        const t = performance.now();
        const r = await fetch(ORIGIN + paths[name], { headers: { cookie: cookies[w] } }).catch(() => null);
        await r?.arrayBuffer();
        seen[name].times.push(performance.now() - t);
        if (!r?.ok) seen[name].bad++;
      }
    }),
  );
  const all = Object.values(seen).flatMap((s) => s.times);
  console.log(
    `\nLeitura: ${READERS} pessoas sem pausa por ${SECONDS} s = ${Math.round(all.length / SECONDS)} pedidos/s`,
  );
  for (const [k, s] of Object.entries(seen)) {
    row(k, s.times, s.bad);
    failed += s.bad;
  }

  // ── Chat: 200 pessoas na mesma sala
  let bytes = 0;
  let presence = 0;
  const got = new Map();
  const t0 = performance.now();
  const enter = (cookie) =>
    new Promise((ok, no) => {
      const ws = new WebSocket(`${ORIGIN.replace('http', 'ws')}/ws/rooms/${room}`, {
        headers: { cookie, origin: ORIGIN },
      });
      ws.onopen = () => ok(ws);
      ws.onerror = () => no(new Error('WebSocket recusado'));
      ws.onmessage = (m) => {
        bytes += m.data.length;
        const e = JSON.parse(m.data);
        if (e.t === 'presence') presence++;
        if (e.t === 'message') {
          const at = got.get(e.message.client_id) ?? [];
          at.push(performance.now());
          got.set(e.message.client_id, at);
        }
      };
    });
  // Em levas de 40: cada entrada abre uma conexão, e o Postgres local não tem o pooler do Neon.
  const sockets = [];
  for (let i = 0; i < cookies.length; i += 40)
    sockets.push(...(await Promise.all(cookies.slice(i, i + 40).map(enter))));
  const joined = performance.now() - t0;
  await sleep(2500);
  console.log(
    `\nSala: ${sockets.length} pessoas entraram em ${Math.round(joined)} ms; presença: ${presence} avisos, ${(bytes / 1_048_576).toFixed(1)} MB`,
  );
  const sent = new Map();
  const post = [];
  let refused = 0;
  const until = Date.now() + SECONDS * 1000;
  const posts = [];
  for (let i = 0; Date.now() < until; i++) {
    const id = randomUUID();
    const t = performance.now();
    sent.set(id, t);
    posts.push(
      fetch(`${ORIGIN}/api/conversations/${room}/messages`, {
        method: 'POST',
        headers: { cookie: cookies[i % PEOPLE], origin: ORIGIN, 'content-type': 'application/json' },
        body: JSON.stringify({ clientId: id, body: `oi ${i}` }),
      }).then((r) => {
        post.push(performance.now() - t);
        if (r.status !== 201) {
          refused++;
          sent.delete(id);
        }
      }),
    );
    await sleep(100);
  }
  await Promise.all(posts);
  await sleep(2000);
  const lag = [...sent].flatMap(([id, t]) => (got.get(id) ?? []).map((x) => x - t));
  const lost = sent.size * sockets.length - lag.length;
  console.log(`Chat: 10 mensagens/s para ${sockets.length} pessoas`);
  row('gravar a mensagem', post, refused);
  row('chegar na tela de cada pessoa', lag, lost);
  failed += refused + Math.abs(lost);
  for (const ws of sockets) ws.close();
} finally {
  worker.kill('SIGTERM');
  await sql.end();
}
if (failed) {
  console.error(`\n${failed} falhas`);
  process.exit(1);
}
process.exit(0);
