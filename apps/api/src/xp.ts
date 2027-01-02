import {
  ACHIEVEMENTS,
  booksPrize,
  countsForMedal,
  levelForXp,
  medalsFor,
  tierForLevel,
  XP_RULES,
  type Achievement,
  type Metric,
  type XpAction,
  type XpRule,
} from '@lobby/shared';
import type { Db } from './db';
import type { Env } from './env';

/**
 * Motor de XP. Chamado só pelo servidor, dentro da transação da ação que gerou o ponto.
 *  - idempotente: unique (user_id, action, ref);
 *  - antifarming: limite diário e intervalo mínimo por ação;
 *  - ledger imutável: reverter grava uma linha negativa, nunca apaga.
 */
export async function award(
  db: Db,
  env: Env,
  userId: string,
  action: XpAction,
  ref: string,
  ctx: { gameId?: string | null; communityId?: string | null } = {},
): Promise<void> {
  const rule: XpRule =
    (await db.one<XpRule>('select xp, daily, cooldown from xp_rules where action = $1', [action])) ??
    XP_RULES[action];
  // A linha de progresso é a trava: concessões simultâneas da mesma pessoa entram em fila.
  await db.q('insert into user_progress (user_id) values ($1) on conflict do nothing', [userId]);
  await db.q('select 1 from user_progress where user_id = $1 for update', [userId]);
  const usage = await db.one<{ n: number; recent: boolean }>(
    `select count(*) as n, coalesce(max(created_at) > now() - $3 * interval '1 second', false) as recent
       from xp_transactions where user_id = $1 and action = $2 and created_at >= date_trunc('day', now(), 'UTC')`,
    [userId, action, rule.cooldown],
  );
  if (rule.xp && usage && usage.n < rule.daily && !(rule.cooldown > 0 && usage.recent))
    await credit(db, userId, action, ref, rule.xp, ctx);
  await unlock(db, env, userId);
}

export async function credit(
  db: Db,
  userId: string,
  action: string,
  ref: string,
  amount: number,
  ctx: { gameId?: string | null; communityId?: string | null } = {},
): Promise<boolean> {
  const tx = await db.one<{ id: number }>(
    `insert into xp_transactions (user_id, action, ref, amount, game_id, community_id)
     values ($1,$2,$3,$4,$5,$6) on conflict (user_id, action, ref) do nothing returning id`,
    [userId, action, ref, amount, ctx.gameId ?? null, ctx.communityId ?? null],
  );
  if (!tx) return false;
  const before = await db.one<{ xp: number; level: number }>(
    'select xp, level from user_progress where user_id = $1',
    [userId],
  );
  const xp = (before?.xp ?? 0) + amount;
  const level = levelForXp(xp);
  await db.q('update user_progress set xp = $2, level = $3 where user_id = $1', [userId, xp, level]);
  if (action !== 'achievement' && amount > 0) await celebrate(db, userId, 'xp', { action, amount });
  if (level > (before?.level ?? 1))
    await celebrate(db, userId, 'level', {
      level,
      from: before?.level ?? 1,
      tier: tierForLevel(level).id,
    });
  return true;
}

const celebrate = (db: Db, userId: string, kind: string, payload: object) =>
  db.q('insert into celebrations (user_id, kind, payload) values ($1,$2,$3)', [
    userId,
    kind,
    JSON.stringify(payload),
  ]);

const notice = (db: Db, userId: string, link: string, data: object, key: string) =>
  db.q(
    `insert into notifications (user_id, category, link, data, dedupe_key)
     select $1, 'achievement', $2, $3, $4
      where not exists (select 1 from notification_prefs where user_id = $1 and category = 'achievement' and not enabled)
     on conflict (user_id, dedupe_key) do nothing`,
    [userId, link, JSON.stringify(data), key],
  );

export async function metrics(db: Db, env: Env, userId: string): Promise<Record<Metric, number>> {
  const row = await db.one<Record<Metric, number>>(
    `select
      (exists (select 1 from xp_transactions where user_id = $1 and action = 'profile_completed'))::int as profile,
      (select count(*) from memberships m join communities c on c.id = m.community_id
        where m.user_id = $1 and m.status = 'active' and c.deleted_at is null) as communities,
      (select count(*) from topics where author_id = $1 and deleted_at is null) as topics,
      (select count(*) from replies where author_id = $1 and deleted_at is null and length(body) >= 20) as replies,
      (select coalesce(max(member_count), 0) from communities where owner_id = $1 and deleted_at is null) as owned_members,
      (select count(*) from topics t join replies r on r.id = t.solution_id
        where r.author_id = $1 and t.author_id <> $1 and t.deleted_at is null) as solutions,
      (select count(*) from xp_transactions where user_id = $1 and action = 'lfg_completed' and amount > 0) as lfg_completed,
      (select count(*) from event_participants p join events e on e.id = p.event_id
        where p.user_id = $1 and e.canceled_at is null and e.ends_at < now()) as events,
      (select count(distinct c.game_id) from memberships m join communities c on c.id = m.community_id
        where m.user_id = $1 and m.status = 'active' and c.game_id is not null and c.deleted_at is null) as games,
      (select level from user_progress where user_id = $1) as level,
      (select (created_at <= $2::timestamptz)::int from users where id = $1) as founder`,
    [userId, env.FOUNDER_UNTIL],
  );
  if (!row) throw new Error('metrics');
  return row;
}

async function unlock(db: Db, env: Env, userId: string): Promise<void> {
  const have = new Set<string>(
    (
      await db.q<{ id: string }>('select achievement_id as id from achievement_unlocks where user_id = $1', [
        userId,
      ])
    ).map((r) => r.id),
  );
  if (have.size === ACHIEVEMENTS.length) return;
  const all = await achievements(db);
  const pending = all.filter((a) => a.active && !have.has(a.id));
  const m = await metrics(db, env, userId);
  let news = false;
  for (const a of pending) {
    if ((m[a.metric] ?? 0) < a.goal) continue;
    const row = await db.one(
      'insert into achievement_unlocks (user_id, achievement_id) values ($1,$2) on conflict do nothing returning 1 as ok',
      [userId, a.id],
    );
    if (!row) continue;
    have.add(a.id);
    news = true;
    await celebrate(db, userId, 'achievement', { id: a.id, xp: a.xp, rarity: a.rarity, goal: a.goal });
    // Também fica na central de avisos, para quem não viu o popup. Sem som: a comemoração já aparece na tela.
    await notice(db, userId, '/progress/achievements', { achievement: a.id }, `achievement:${a.id}`);
    if (a.xp) await credit(db, userId, 'achievement', a.id, a.xp);
  }
  if (!news) return;
  const goals = all.filter((a) => a.active && countsForMedal(a.id, have));
  const medal = medalsFor(goals.filter((a) => have.has(a.id)).length, goals.length);
  const before = await db.one<{ medal: number }>('select medal from user_progress where user_id = $1', [
    userId,
  ]);
  await db.q('update user_progress set achievements = $2, medal = greatest(medal, $3) where user_id = $1', [
    userId,
    have.size,
    medal,
  ]);
  if (medal > (before?.medal ?? 0)) await celebrate(db, userId, 'medal', { medal });
  // Uma vez só: a comemoração gravada é a prova de que o prêmio já foi anunciado.
  if (
    booksPrize(have) &&
    !(await db.one(
      `select 1 as ok from celebrations where user_id = $1 and kind = 'prize' and payload->>'prize' = 'books'`,
      [userId],
    ))
  ) {
    await celebrate(db, userId, 'prize', { prize: 'books' });
    await notice(db, userId, '/progress/emotes', { prize: 'books' }, 'prize:books');
  }
}

/** Conquistas com os ajustes da administração por cima do padrão. */
export async function achievements(db: Db): Promise<(Achievement & { active: boolean })[]> {
  const own = new Map(
    (
      await db.q<{ id: string; xp: number; goal: number; active: boolean }>(
        'select id, xp, goal, active from achievement_rules',
      )
    ).map((r) => [r.id, r]),
  );
  return ACHIEVEMENTS.map((a) => ({ ...a, active: true, ...own.get(a.id) }));
}
export async function rules(db: Db): Promise<Record<string, XpRule>> {
  const own = await db.q<XpRule & { action: string }>('select action, xp, daily, cooldown from xp_rules');
  return {
    ...XP_RULES,
    ...Object.fromEntries(
      own.map(({ action, xp, daily, cooldown }) => [action, { xp, daily, cooldown }] as const),
    ),
  };
}

/** Correção manual da administração, com motivo na auditoria. Nunca deixa o saldo negativo. */
export async function adjust(db: Db, userId: string, amount: number, ref: string): Promise<number> {
  await db.q('insert into user_progress (user_id) values ($1) on conflict do nothing', [userId]);
  const p = await db.one<{ xp: number }>('select xp from user_progress where user_id = $1 for update', [
    userId,
  ]);
  const real = Math.max(amount, -(p?.xp ?? 0));
  if (real) await credit(db, userId, 'adjustment', ref, real);
  return real;
}

/** Reverte o XP ligado a um conteúdo removido pela moderação. */
export async function reverse(db: Db, action: XpAction, ref: string): Promise<void> {
  const rows = await db.q<{ id: number; user_id: string; amount: number }>(
    `select id, user_id, amount from xp_transactions t where action = $1 and ref = $2 and amount > 0
        and not exists (select 1 from xp_transactions r where r.reverses = t.id)`,
    [action, ref],
  );
  for (const r of rows) {
    const p = await db.one<{ xp: number }>('select xp from user_progress where user_id = $1 for update', [
      r.user_id,
    ]);
    const xp = Math.max(0, (p?.xp ?? 0) - r.amount);
    await db.q(
      `insert into xp_transactions (user_id, action, ref, amount, reverses) values ($1,'reversal',$2,$3,$4)`,
      [r.user_id, String(r.id), -r.amount, r.id],
    );
    await db.q('update user_progress set xp = $2, level = $3 where user_id = $1', [
      r.user_id,
      xp,
      levelForXp(xp),
    ]);
  }
}

/**
 * O GamePro ID avisou a situação do Passe. Vale o aviso mais novo. Na primeira vez que vira assinante, comemora e avisa.
 * Devolve se mudou alguma coisa para a pessoa.
 */
export async function setPass(db: Db, userId: string, pass: PassState, version: number): Promise<boolean> {
  const was = await db.one<{ pass: PassState; pass_version: string }>(
    'select pass, pass_version from users where id = $1 for update',
    [userId],
  );
  if (!was || Number(was.pass_version) >= version) return false;
  await db.q('update users set pass = $2, pass_version = $3 where id = $1', [userId, pass, version]);
  if (was.pass === pass) return false;
  if (
    pass === 'subscriber' &&
    !(await db.one(
      `select 1 as ok from celebrations where user_id = $1 and kind = 'prize' and payload->>'prize' = 'pass'`,
      [userId],
    ))
  ) {
    await celebrate(db, userId, 'prize', { prize: 'pass' });
    await notice(db, userId, '/progress/emotes', { prize: 'pass' }, 'prize:pass');
  }
  return true;
}
export type PassState = 'access' | 'subscriber' | null;
