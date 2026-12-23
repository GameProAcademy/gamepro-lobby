import type { Hono } from 'hono';
import { z } from 'zod';
import { alertModerators, audit, communityAccess, mustCan, mustStaff, notify } from '../access';
import type { Db } from '../db';
import {
  ApiError,
  body,
  forbidden,
  int,
  me,
  notFound,
  USER_CARD,
  writer,
  type App,
  type User,
} from '../http';

interface Sanction {
  id: number;
  kind: 'suspension' | 'ban';
  reason: string | null;
  until: Date | null;
  community: string | null;
  slug: string | null;
  community_id: string | null;
  actor_id: string | null;
}
/** Punições em vigor de uma pessoa. A punição é o último registro dela na auditoria. */
const sanctions = (db: Db, userId: string) =>
  db.q<Sanction>(
    `select e.id, 'suspension' as kind, e.reason, u.suspended_until as until, null as community, null as slug,
            null::uuid as community_id, e.actor_id
       from users u cross join lateral (select id, reason, actor_id from audit_events
             where action = 'user.suspend' and target = u.id::text order by id desc limit 1) e
      where u.id = $1 and u.suspended_until > now()
     union all
     select e.id, 'ban', e.reason, null, c.name, c.slug, c.id, e.actor_id
       from memberships m join communities c on c.id = m.community_id and c.deleted_at is null
       cross join lateral (select id, reason, actor_id from audit_events
             where action = 'member.ban' and target = m.user_id::text and community_id = c.id order by id desc limit 1) e
      where m.user_id = $1 and m.status = 'banned'`,
    [userId],
  );

/** Quem puniu não julga o próprio ato, a menos que não haja ninguém acima (dono da comunidade, super admin). */
async function judge(db: Db, user: User, communityId: string | null) {
  if (!communityId) {
    mustStaff(user, 'moderator');
    return user.staff_role === 'super_admin';
  }
  const a = await communityAccess(db, { id: communityId }, user);
  mustCan(a, 'moderate');
  return a.community.owner_id === user.id;
}

export function appealRoutes(app: Hono<App>) {
  // `me`, não `writer`: quem está suspenso precisa conseguir recorrer.
  app.get('/api/appeals/mine', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const [now, appeals] = [
      await sanctions(db, user.id),
      await db.q<{ sanction_id: number }>(
        `select a.sanction_id, a.status, a.answer, a.body, a.created_at, c.name as community, e.reason
           from appeals a join audit_events e on e.id = a.sanction_id left join communities c on c.id = a.community_id
          where a.user_id = $1 order by a.id desc limit 20`,
        [user.id],
      ),
    ];
    return c.json({
      sanctions: now.map((s) => ({
        id: s.id,
        kind: s.kind,
        reason: s.reason,
        until: s.until,
        community: s.community,
        appealed: appeals.some((a) => a.sanction_id === s.id),
      })),
      appeals,
    });
  });
  app.post('/api/appeals', async (c) => {
    const user = me(c);
    if (c.env.RL_WRITE && !(await c.env.RL_WRITE.limit({ key: user.id })).success)
      throw new ApiError(429, 'rate_limited');
    const p = await body(
      c,
      z.object({ sanctionId: z.number().int().positive(), body: z.string().trim().min(20).max(1000) }),
    );
    const db = c.get('db');
    const s = (await sanctions(db, user.id)).find((x) => x.id === p.sanctionId);
    if (!s) throw notFound();
    const row = await db.one(
      `insert into appeals (user_id, sanction_id, community_id, body) values ($1,$2,$3,$4)
       on conflict (sanction_id) do nothing returning 1 as ok`,
      [user.id, s.id, s.community_id, p.body],
    );
    if (!row) throw new ApiError(409, 'already_appealed');
    await alertModerators(c, db, 'appeal', s.community_id, user.id);
    return c.json({ ok: true }, 201);
  });

  app.get('/api/appeals', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const slug = c.req.query('community');
    const community = slug ? (await communityAccess(db, { slug }, user)).community.id : null;
    const top = await judge(db, user, community);
    return c.json({
      appeals: await db.q(
        `select a.id, a.body, a.created_at, ${USER_CARD('u')} as card, e.reason, e.created_at as punished_at, p.handle as by,
                ($2 or e.actor_id is distinct from $3) as mine_to_judge
           from appeals a join users u on u.id = a.user_id join audit_events e on e.id = a.sanction_id
           left join users p on p.id = e.actor_id
          where a.status = 'open' and a.community_id is not distinct from $1::uuid order by a.id limit 100`,
        [community, top, user.id],
      ),
    });
  });
  app.post('/api/appeals/:id', async (c) => {
    const user = await writer(c);
    const p = await body(c, z.object({ accept: z.boolean(), answer: z.string().trim().min(3).max(300) }));
    await c.get('db').tx(async (db) => {
      const a = await db.one<{
        id: number;
        user_id: string;
        community_id: string | null;
        sanction_id: number;
        actor_id: string | null;
        community: string | null;
      }>(
        `select a.id, a.user_id, a.community_id, a.sanction_id, e.actor_id, c.name as community
           from appeals a join audit_events e on e.id = a.sanction_id left join communities c on c.id = a.community_id
          where a.id = $1 and a.status = 'open' for update of a`,
        [int(c.req.param('id'))],
      );
      if (!a) throw notFound();
      const top = await judge(db, user, a.community_id);
      if (a.user_id === user.id) throw forbidden();
      if (a.actor_id === user.id && !top) throw forbidden('own_decision');
      await db.q(
        'update appeals set status = $2, answer = $3, handled_by = $4, handled_at = now() where id = $1',
        [a.id, p.accept ? 'accepted' : 'denied', p.answer, user.id],
      );
      // Só desfaz a punição de que a pessoa recorreu; uma mais nova continua valendo.
      const live = (await sanctions(db, a.user_id)).some((s) => s.id === a.sanction_id);
      if (p.accept && live)
        await (a.community_id
          ? db.q(`delete from memberships where community_id = $1 and user_id = $2 and status = 'banned'`, [
              a.community_id,
              a.user_id,
            ])
          : db.q('update users set suspended_until = null where id = $1', [a.user_id]));
      await notify(c, db, a.user_id, 'moderation', null, '/appeals', {
        action: p.accept ? 'appeal_accepted' : 'appeal_denied',
        community: a.community,
        reason: p.answer,
      });
      await audit(db, user, p.accept ? 'appeal.accept' : 'appeal.deny', a.user_id, {
        communityId: a.community_id,
        reason: p.answer,
      });
    });
    return c.json({ ok: true });
  });
}
