// Aplica database/migrations em ordem, uma transação por arquivo. Arquivo já aplicado não pode mudar.
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import pg from 'pg';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('DATABASE_URL é obrigatória');
const dir = new URL('../database/migrations/', import.meta.url);
const db = new pg.Client({ connectionString: url });
await db.connect();
try {
  await db.query('select pg_advisory_lock(710001)');
  await db.query(
    'create table if not exists schema_migrations (name text primary key, checksum text not null, applied_at timestamptz not null default now())',
  );
  const done = new Map(
    (await db.query('select name, checksum from schema_migrations')).rows.map((r) => [r.name, r.checksum]),
  );
  for (const name of (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = await readFile(new URL(name, dir), 'utf8');
    const checksum = createHash('sha256').update(sql).digest('hex');
    if (done.has(name)) {
      if (done.get(name) !== checksum) throw new Error(`Migration ${name} foi alterada depois de aplicada`);
      continue;
    }
    await db.query('begin');
    try {
      await db.query(sql);
      await db.query('insert into schema_migrations (name, checksum) values ($1,$2)', [name, checksum]);
      await db.query('commit');
    } catch (err) {
      await db.query('rollback');
      throw err;
    }
    console.log(`aplicada ${name}`);
  }
} finally {
  await db.end();
}
