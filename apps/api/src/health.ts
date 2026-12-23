import { IMAGES } from '@lobby/shared';
import { connect, type Db } from './db';
import type { Env } from './env';
import { deliver, letters } from './push';

/** O plano gratuito do Neon dá 1 GB por projeto. */
const DB_BYTES = 1_073_741_824;
const WARN_AT = 0.8;
const ERRORS_A_DAY = 20;

/** Rota sem identificadores: agrupa os erros e não guarda a que conteúdo se referiam. */
export const routeOf = (method: string, path: string) =>
  `${method} ${path
    .replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ':id')
    .replace(/\/\d+(?=\/|$)/g, '/:n')
    .replace(/^(\/api\/(?:communities|users|invites)\/)[^/]+/, '$1:nome')}`.slice(0, 120);

export async function countError(db: Db, method: string, path: string): Promise<void> {
  await db
    .q(
      `insert into ops_errors (day, route) values ((now() at time zone 'utc')::date, $1)
       on conflict (day, route) do update set n = ops_errors.n + 1, last_at = now()`,
      [routeOf(method, path)],
    )
    .catch(() => {});
}

export async function limits(db: Db) {
  const row = await db.one<{ db: number; images: number; errors: number; failed: string | null }>(
    `select pg_database_size(current_database()) as db, (select coalesce(sum(bytes), 0) from images)::bigint as images,
            (select coalesce(sum(n), 0) from ops_errors where day >= (now() at time zone 'utc')::date - 1)::int as errors,
            (select string_agg(job, ', ') from ops_jobs
              where not ok or (job = 'backup' and ran_at < now() - interval '48 hours')) as failed`,
  );
  return {
    db: { used: row?.db ?? 0, max: DB_BYTES },
    images: { used: row?.images ?? 0, max: IMAGES.totalBytes },
    errors: { used: row?.errors ?? 0, max: ERRORS_A_DAY },
    failed: row?.failed ?? null,
  };
}

/** Uma vez por dia: avisa a administração antes de um limite virar problema. */
async function alertAdmins(env: Env, db: Db): Promise<string> {
  const l = await limits(db);
  const problems = [
    ...(['db', 'images'] as const).filter((k) => l[k].used > l[k].max * WARN_AT),
    ...(l.errors.used >= l.errors.max ? ['errors'] : []),
    ...(l.failed ? ['jobs'] : []),
  ];
  if (!problems.length) return 'ok';
  const data = { action: 'ops_alert', problems };
  const told = await db.q<{ user_id: string }>(
    `insert into notifications (user_id, category, link, data, dedupe_key)
     select id, 'moderation', '/admin', $1, 'ops:' || (now() at time zone 'utc')::date from users
      where staff_role in ('admin','super_admin') on conflict (user_id, dedupe_key) do nothing returning user_id`,
    [JSON.stringify(data)],
  );
  const ids = told.map((t) => t.user_id);
  await Promise.allSettled(ids.map(async (id) => env.HUBS?.getByName(id).send({ t: 'notify' })));
  await deliver(
    env,
    await letters(env, db, ids, { category: 'moderation', actorId: null, link: '/admin', data }),
  );
  return problems.join(', ');
}

/** Tarefa diária. Cada parte roda mesmo que a anterior falhe, e o resultado fica no painel. */
export async function daily(env: Env, jobs: Record<string, () => Promise<unknown>>): Promise<void> {
  const { db, close } = await connect(env.DATABASE_URL);
  const run = async (job: string, fn: () => Promise<unknown>) => {
    let ok = true;
    let detail: string;
    try {
      const r = await fn();
      detail = typeof r === 'string' || typeof r === 'number' ? String(r) : '';
    } catch (e) {
      ok = false;
      detail = e instanceof Error ? e.name : 'erro';
      console.error(JSON.stringify({ level: 'error', at: 'cron', job, name: detail }));
    }
    await db.q(
      `insert into ops_jobs (job, ok, detail) values ($1,$2,$3)
       on conflict (job) do update set ok = $2, detail = $3, ran_at = now()`,
      [job, ok, detail.slice(0, 200)],
    );
  };
  try {
    for (const [job, fn] of Object.entries(jobs)) await run(job, fn);
    await db.q(`delete from ops_errors where day < now() - interval '30 days'`);
    await run('alerts', () => alertAdmins(env, db));
  } finally {
    await close();
  }
}
