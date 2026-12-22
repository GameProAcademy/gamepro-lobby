// Cria/atualiza o papel lobby_app (só leitura e escrita, não é dono de nada) com senha nova e grava a URL do
// Worker num arquivo de segredos. A senha nunca é impressa.
import { randomBytes } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import pg from 'pg';

const [out] = process.argv.slice(2);
const owner = process.env.DATABASE_URL;
if (!owner || !out)
  throw new Error('Uso: DATABASE_URL=<url do dono> node scripts/runtime-role.mjs <arquivo.json>');
const password = randomBytes(32).toString('hex');
const db = new pg.Client({ connectionString: owner });
await db.connect();
try {
  await db.query('begin');
  const exists = await db.query(`select 1 from pg_roles where rolname = 'lobby_app'`);
  // Senha em hexadecimal: segura para interpolar (CREATE ROLE não aceita parâmetros).
  await db.query(`${exists.rowCount ? 'alter' : 'create'} role lobby_app login password '${password}'`);
  await db.query(`grant usage on schema public to lobby_app`);
  await db.query(`grant select, insert, update, delete on all tables in schema public to lobby_app`);
  await db.query(`grant usage on all sequences in schema public to lobby_app`);
  await db.query(`revoke all on schema_migrations from lobby_app`);
  // Ledger e auditoria não podem ser reescritos pela aplicação.
  await db.query(`revoke update on xp_transactions from lobby_app`);
  await db.query(`revoke update, delete on audit_events from lobby_app`);
  await db.query('commit');
} catch (err) {
  await db.query('rollback');
  throw err;
} finally {
  await db.end();
}
const url = new URL(owner);
url.username = 'lobby_app';
url.password = password;
url.searchParams.delete('channel_binding');
if (url.hostname.endsWith('.neon.tech') && !url.hostname.includes('-pooler.'))
  url.hostname = url.hostname.replace('.', '-pooler.');
await writeFile(out, JSON.stringify({ DATABASE_URL: url.toString() }), { mode: 0o600 });
console.log('papel lobby_app pronto');
