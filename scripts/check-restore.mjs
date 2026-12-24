// Ensaio de recuperação: a cópia guardada no R2, restaurada num banco vazio, está inteira e o Lobby funciona com ela?
// O repositório é público: só contagens e nomes de tabela vão para o log.
import { spawn } from 'node:child_process';
import { readdir, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import pg from 'pg';

const TARGET = process.env.TARGET;
if (!TARGET || !/localhost|127\.0\.0\.1/.test(TARGET)) throw new Error('TARGET local é obrigatório');
const db = new pg.Client({ connectionString: TARGET });
await db.connect();
const q = async (sql, p) => (await db.query(sql, p)).rows;

// Migrations: as mesmas do repositório, com o mesmo conteúdo.
const done = new Map(
  (await q('select name, checksum from schema_migrations')).map((r) => [r.name, r.checksum]),
);
const files = (await readdir('database/migrations')).filter((f) => f.endsWith('.sql')).sort();
for (const f of files.filter((f) => done.has(f)))
  assert.equal(
    done.get(f),
    createHash('sha256')
      .update(await readFile(`database/migrations/${f}`, 'utf8'))
      .digest('hex'),
    f,
  );
assert.ok(
  [...done.keys()].every((n) => files.includes(n)),
  'migration desconhecida',
);
console.log(`migrations: ${done.size} de ${files.length}`);

// Integridade: toda chave estrangeira aponta para uma linha que existe, e os índices estão válidos.
const fks = await q(
  `select conrelid::regclass::text as t, conname from pg_constraint where contype = 'f' and not convalidated`,
);
assert.deepEqual(fks, [], 'chaves estrangeiras não validadas');
assert.deepEqual(await q('select indexrelid::regclass::text as i from pg_index where not indisvalid'), []);
const tables = (await q(`select tablename as t from pg_tables where schemaname = 'public' order by 1`)).map(
  (r) => r.t,
);
let rows = 0;
for (const t of tables) rows += Number((await q(`select count(*) as n from "${t}"`))[0].n);
console.log(`tabelas: ${tables.length}; linhas: ${rows}`);
const wrong = await q(
  `select p.user_id from user_progress p where p.xp <> (select coalesce(sum(x.amount), 0) from xp_transactions x where x.user_id = p.user_id)`,
);
assert.equal(wrong.length, 0, 'XP não bate com o extrato');
await db.end();

// O Worker de verdade sobe em cima da cópia e responde.
const ORIGIN = 'http://localhost:8787';
const vars = {
  DATABASE_URL: TARGET,
  APP_ORIGIN: ORIGIN,
  OIDC_ISSUER: 'http://localhost:1',
  SUPER_ADMIN_SUBS: 'ninguem',
};
const worker = spawn(
  'node_modules/.bin/wrangler',
  [
    'dev',
    '--port',
    '8787',
    '--local',
    '--log-level',
    'error',
    '--show-interactive-dev-session=false',
    ...Object.entries(vars).flatMap(([k, v]) => ['--var', `${k}:${v}`]),
  ],
  { cwd: 'apps/api', env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: 'ignore' },
);
try {
  for (let i = 0; ; i++) {
    if (
      await fetch(`${ORIGIN}/ready`).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    if (i > 60) throw new Error('Worker não subiu');
    await new Promise((r) => setTimeout(r, 1000));
  }
  for (const path of ['/api/games', '/api/communities', '/api/topics', '/api/search?q=cs2', '/api/events'])
    assert.equal((await fetch(ORIGIN + path)).status, 200, path);
  console.log('Lobby responde sobre a cópia');
} finally {
  worker.kill('SIGTERM');
}
process.exit(0);
