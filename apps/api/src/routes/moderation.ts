import { ACHIEVEMENTS, input, XP_RULES } from '@lobby/shared';
import { disconnect } from '../auth';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  alertModerators,
  audit,
  broadcast,
  communityAccess,
  conversationAccess,
  mustCan,
  mustStaff,
  notify,
} from '../access';
import { attach, IMAGES_OF } from './images';
import { roomFor } from './rooms';
import { limits } from '../health';
import { achievements, adjust, rules } from '../xp';
import { after, ApiError, body, int, me, notFound, USER_CARD, uuid, writer, type App } from '../http';

export function moderationRoutes(app: Hono<App>) {
  app.post('/api/reports', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.report);
    const db = c.get('db');
    let community: string | null = null;
    if (p.targetType === 'topic' || p.targetType === 'reply') {
      const sql =
        p.targetType === 'topic'
          ? 'select community_id from topics where id = $1'
          : 'select t.community_id from replies r join topics t on t.id = r.topic_id where r.id = $1';
      community = (await db.one<{ community_id: string }>(sql, [int(p.targetId)]))?.community_id ?? null;
      if (!community) throw notFound();
    } else if (p.targetType === 'message') {
      const m = await db.one<{ conversation_id: string }>(
        'select conversation_id from messages where id = $1',
        [int(p.targetId)],
      );
      if (!m) throw notFound();
      // Só quem participa da conversa pode denunciar a mensagem.
      community = (await conversationAccess(db, m.conversation_id, user)).conv.community_id;
    } else if (p.targetType === 'room') await roomFor(db, p.targetId, user, null);
    else uuid(p.targetId);
    const fresh = await db.one(
      `insert into reports (reporter_id, target_type, target_id, community_id, reason, details) values ($1,$2,$3,$4,$5,$6) on conflict do nothing returning 1 as ok`,
      [user.id, p.targetType, p.targetId, community, p.reason, p.details],
    );
    if (fresh) await alertModerators(c, db, 'report', community, user.id);
    return c.json({ ok: true }, 201);
  });

  // Fila: moderador da comunidade vê a dela; equipe vê tudo. O texto denunciado vem junto (inclusive de DM,
  // porque um participante o entregou ao denunciar).
  app.get('/api/reports', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const slug = c.req.query('community');
    let community: string | null = null;
    if (slug) {
      const a = await communityAccess(db, { slug }, user);
      mustCan(a, 'moderate');
      community = a.community.id;
    } else mustStaff(user, 'moderator');
    return c.json({
      reports: await db.q(
        `select r.id, r.target_type, r.target_id, r.reason, r.details, r.created_at, u.handle as reporter, c.slug as community,
           case r.target_type when 'topic' then (select title || ' — ' || left(body, 300) from topics where id::text = r.target_id)
             when 'reply' then (select left(body, 400) from replies where id::text = r.target_id)
             when 'message' then (select left(body, 400) from messages where id::text = r.target_id)
             when 'room' then (select name from watch_parties where id::text = r.target_id)
             when 'user' then (select handle from users where id::text = r.target_id) end as content,
           case r.target_type when 'topic' then ${IMAGES_OF('topic', '(select id from topics where id::text = r.target_id)')}
             when 'reply' then ${IMAGES_OF('reply', '(select id from replies where id::text = r.target_id)')}
             when 'message' then ${IMAGES_OF('message', '(select id from messages where id::text = r.target_id)')} else '[]' end as images,
           case when r.target_type = 'message' then (select gif from messages where id::text = r.target_id) end as gif
         from reports r join users u on u.id = r.reporter_id left join communities c on c.id = r.community_id
         where r.status = 'open' and ($1::uuid is null or r.community_id = $1) order by r.id limit 100`,
        [community],
      ),
    });
  });
  app.post('/api/reports/:id', async (c) => {
    const user = await writer(c);
    const p = await body(
      c,
      z.object({ status: z.enum(['actioned', 'dismissed']), reason: z.string().trim().min(3).max(300) }),
    );
    const closed = await c.get('db').tx(async (db) => {
      const r = await db.one<{
        id: number;
        community_id: string | null;
        reporter_id: string;
        target_type: string;
        target_id: string;
      }>(
        `select id, community_id, reporter_id, target_type, target_id from reports where id = $1 and status = 'open' for update`,
        [int(c.req.param('id'))],
      );
      if (!r) throw notFound();
      if (r.community_id) mustCan(await communityAccess(db, { id: r.community_id }, user), 'moderate');
      else mustStaff(user, 'moderator');
      await db.q('update reports set status = $2, handled_by = $3, handled_at = now() where id = $1', [
        r.id,
        p.status,
        user.id,
      ]);
      await audit(db, user, `report.${p.status}`, String(r.id), {
        communityId: r.community_id,
        reason: p.reason,
      });
      await notify(
        c,
        db,
        r.reporter_id,
        'moderation',
        null,
        '/',
        { action: 'report_reviewed' },
        `report:${r.id}`,
      );
      // Denúncia de sala aceita encerra a sala: ela não tem dono de comunidade para fazer isso.
      if (r.target_type !== 'room' || p.status !== 'actioned') return null;
      return db.one<{ room: string }>(
        `update watch_parties w set closed_at = coalesce(closed_at, now()), playing = false from conversations v
          where w.id = $1 and v.room_id = w.id returning v.id as room`,
        [r.target_id],
      );
    });
    if (closed) after(c, () => broadcast(c, closed.room, { t: 'media' }));
    return c.json({ ok: true });
  });

  // ───────────── Painel da plataforma
  app.get('/api/admin/overview', async (c) => {
    const user = me(c);
    mustStaff(user, 'admin');
    const db = c.get('db');
    return c.json({
      metrics: await db.one(
        `select (select count(*) from users where iss <> 'deleted') as users, (select count(*) from users where created_at > now() - interval '7 days') as new_users_7d,
           (select count(distinct user_id) from sessions where created_at > now() - interval '7 days') as signed_in_7d,
           (select count(*) from communities where deleted_at is null) as communities, (select count(*) from topics t join communities c on c.id = t.community_id where t.deleted_at is null and c.deleted_at is null) as topics,
           (select count(*) from messages where created_at > now() - interval '1 day') as messages_24h, (select count(*) from lfg_sessions) as lfg,
           (select count(*) from events) as events, (select count(*) from reports where status = 'open') as open_reports,
           (select count(*) from users where ai_enabled and iss <> 'deleted') as ai_users,
           (select coalesce(sum(bytes), 0) from images)::bigint as image_bytes, pg_database_size(current_database()) as db_bytes`,
      ),
      audit: await db.q(
        `select e.id, e.action, e.reason, e.created_at, u.handle as actor, t.handle as target
           from audit_events e left join users u on u.id = e.actor_id
           left join users t on (e.action like 'user.%' or e.action like 'member.%') and t.id::text = e.target
          order by e.id desc limit 50`,
      ),
    });
  });
  app.get('/api/admin/users', async (c) => {
    mustStaff(me(c), 'moderator');
    const q = (c.req.query('q') ?? '')
      .trim()
      .slice(0, 40)
      .replace(/[\\%_]/g, '\\$&');
    const only = c.req.query('only') ?? '';
    const page = int(c.req.query('page') ?? '1');
    const rows = await c.get('db').q(
      `select ${USER_CARD('u')} as card, u.gamepro_id, u.staff_role, u.created_at, u.last_seen_at,
              case when u.suspended_until > now() then u.suspended_until end as suspended_until,
              (select count(*) from reports r where r.target_type = 'user' and r.target_id = u.id::text and r.status = 'open') as reports
         from users u
        where u.iss <> 'deleted'
          and ($1 = '' or fold(u.handle || ' ' || u.display_name) like '%' || fold($1) || '%' or u.gamepro_id = $1)
          and ($2 <> 'suspended' or u.suspended_until > now()) and ($2 <> 'staff' or u.staff_role is not null)
        order by u.last_seen_at desc, u.id limit 31 offset $3`,
      [q, only, (page - 1) * 30],
    );
    return c.json({ users: rows.slice(0, 30), more: rows.length > 30 });
  });
  app.post('/api/admin/users/:id', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'moderator');
    const p = await body(
      c,
      z.discriminatedUnion('action', [
        z.object({
          action: z.literal('suspend'),
          days: z.number().int().min(1).max(3650),
          reason: z.string().trim().min(3).max(300),
        }),
        z.object({ action: z.literal('restore'), reason: z.string().trim().min(3).max(300) }),
        z.object({
          action: z.literal('role'),
          role: z.enum(['moderator', 'admin']).nullable(),
          reason: z.string().trim().min(3).max(300),
        }),
        z.object({
          action: z.literal('xp'),
          amount: z
            .number()
            .int()
            .min(-10_000)
            .max(10_000)
            .refine((n) => n !== 0),
          reason: z.string().trim().min(3).max(300),
        }),
      ]),
    );
    const target = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      if (p.action === 'role') mustStaff(user, 'super_admin');
      if (p.action === 'xp') mustStaff(user, 'admin');
      const rank = { moderator: 1, admin: 2, super_admin: 3 };
      const t = await db.one<{ staff_role: keyof typeof rank | null }>(
        'select staff_role from users where id = $1 for update',
        [target],
      );
      if (
        !t ||
        target === user.id ||
        (t.staff_role && rank[t.staff_role] >= rank[user.staff_role ?? 'moderator'])
      )
        throw notFound();
      let amount: number | undefined;
      if (p.action === 'role') await db.q('update users set staff_role = $2 where id = $1', [target, p.role]);
      else if (p.action === 'xp') amount = await adjust(db, target, p.amount, crypto.randomUUID());
      else
        await db.q(
          `update users set suspended_until = case when $2::int is null then null else now() + $2 * interval '1 day' end where id = $1`,
          [target, p.action === 'suspend' ? p.days : null],
        );
      if (p.action === 'suspend') disconnect(c, target);
      await audit(db, user, `user.${p.action}`, target, {
        reason: p.reason,
        ...(amount === undefined ? {} : { metadata: { amount } }),
      });
      await notify(c, db, target, 'moderation', null, p.action === 'suspend' ? '/appeals' : '/', {
        action: p.action,
        reason: p.reason,
      });
    });
    return c.json({ ok: true });
  });
  // Comunidades: destaque, remoção com motivo e volta atrás. Só o que a equipe removeu pode voltar por aqui.
  const REMOVED = `(select e.action from audit_events e where e.community_id = c.id and e.action in ('community.delete','community.remove')
                     order by e.id desc limit 1) = 'community.remove'`;
  app.get('/api/admin/communities', async (c) => {
    mustStaff(me(c), 'moderator');
    const q = (c.req.query('q') ?? '')
      .trim()
      .slice(0, 40)
      .replace(/[\\%_]/g, '\\$&');
    const page = Math.min(Math.max(Number(c.req.query('page')) || 1, 1), 500);
    const rows = await c.get('db').q(
      `select c.id, c.slug, c.name, c.visibility, c.game_id, c.member_count, c.featured, c.created_at, c.deleted_at is not null as removed,
              ${USER_CARD('u')} as owner,
              (select count(*) from topics t where t.community_id = c.id and t.deleted_at is null)::int as topics,
              (select count(*) from reports r where r.community_id = c.id and r.status = 'open')::int as reports
         from communities c join users u on u.id = c.owner_id
        where (c.deleted_at is null or ${REMOVED}) and ($1 = '' or fold(c.name || ' ' || c.slug) like '%' || fold($1) || '%')
        order by c.deleted_at is not null, reports desc, c.member_count desc, c.created_at desc limit 31 offset $2`,
      [q, (page - 1) * 30],
    );
    return c.json({ communities: rows.slice(0, 30), more: rows.length > 30 });
  });
  app.post('/api/admin/communities/:id', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const p = await body(
      c,
      z.discriminatedUnion('action', [
        z.object({ action: z.literal('feature'), on: z.boolean() }),
        z.object({ action: z.enum(['remove', 'restore']), reason: z.string().trim().min(3).max(300) }),
      ]),
    );
    await c.get('db').tx(async (db) => {
      const com = await db.one<{ id: string; name: string; owner_id: string }>(
        `select id, name, owner_id from communities c where id = $1
           and ${p.action === 'restore' ? `deleted_at is not null and ${REMOVED}` : 'deleted_at is null'} for update`,
        [uuid(c.req.param('id'))],
      );
      if (!com) throw notFound();
      if (p.action === 'feature')
        await db.q('update communities set featured = $2 where id = $1', [com.id, p.on]);
      else {
        await db.q(
          `update communities set deleted_at = ${p.action === 'remove' ? 'now()' : 'null'} where id = $1`,
          [com.id],
        );
        await notify(c, db, com.owner_id, 'moderation', null, '/communities', {
          action: `community_${p.action}`,
          community: com.name,
          reason: p.reason,
        });
      }
      await audit(db, user, `community.${p.action}`, com.id, {
        communityId: com.id,
        reason: p.action === 'feature' ? null : p.reason,
        ...(p.action === 'feature' ? { metadata: { on: p.on } } : {}),
      });
    });
    return c.json({ ok: true });
  });

  // ───────────── Regras de XP e conquistas: o padrão mora no código; aqui fica só o que a administração mudou.
  app.get('/api/admin/rules', async (c) => {
    mustStaff(me(c), 'admin');
    const db = c.get('db');
    const n = await db.q<{ id: string; n: number }>(
      'select achievement_id as id, count(*) as n from achievement_unlocks group by 1',
    );
    return c.json({
      rules: await rules(db),
      achievements: (await achievements(db)).map((a) => ({
        ...a,
        unlocks: n.find((x) => x.id === a.id)?.n ?? 0,
      })),
    });
  });
  app.put('/api/admin/rules/:action', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const action = c.req.param('action');
    if (!Object.hasOwn(XP_RULES, action)) throw notFound();
    const p = await body(
      c,
      z.object({
        xp: z.number().int().min(0).max(500),
        daily: z.number().int().min(0).max(100),
        cooldown: z.number().int().min(0).max(86_400),
      }),
    );
    await c.get('db').tx(async (db) => {
      await db.q(
        `insert into xp_rules (action, xp, daily, cooldown) values ($1,$2,$3,$4)
         on conflict (action) do update set xp = $2, daily = $3, cooldown = $4`,
        [action, p.xp, p.daily, p.cooldown],
      );
      await audit(db, user, 'xp.rule', action, { metadata: p });
    });
    return c.json({ ok: true });
  });
  app.put('/api/admin/achievements/:id', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const def = ACHIEVEMENTS.find((a) => a.id === c.req.param('id'));
    if (!def) throw notFound();
    const p = await body(
      c,
      z.object({
        xp: z.number().int().min(0).max(1000),
        goal: z.number().int().min(1).max(100_000),
        active: z.boolean(),
      }),
    );
    // Meta 1 é "fazer uma vez": o texto diz isso e, em perfil e fundador, outra meta seria impossível.
    if (def.goal === 1 ? p.goal !== 1 : p.goal < 2) throw new ApiError(422, 'invalid_input');
    await c.get('db').tx(async (db) => {
      await db.q(
        `insert into achievement_rules (id, xp, goal, active) values ($1,$2,$3,$4)
         on conflict (id) do update set xp = $2, goal = $3, active = $4`,
        [def.id, p.xp, p.goal, p.active],
      );
      await audit(db, user, 'achievement.save', def.id, { metadata: p });
    });
    return c.json({ ok: true });
  });
  app.get('/api/admin/health', async (c) => {
    mustStaff(me(c), 'admin');
    const db = c.get('db');
    const started = Date.now();
    await db.one('select 1 as ok');
    const ms = Date.now() - started;
    return c.json({
      version: c.env.VERSION ?? 'dev',
      dbMs: ms,
      limits: await limits(db),
      errors: await db.q(
        `select route, sum(n)::int as n, max(last_at) as last_at from ops_errors
          where day > (now() at time zone 'utc')::date - 7 group by route order by 2 desc limit 20`,
      ),
      jobs: await db.q('select job, ok, detail, ran_at from ops_jobs order by job'),
    });
  });

  app.get('/api/admin/games', async (c) => {
    mustStaff(me(c), 'admin');
    return c.json({
      games: await c.get('db').q(
        `select id, name, genre, accent, aliases, modes, ranks, roles, regions, max_party, active,
             (select i.id from images i where i.game_id = games.id) as cover from games order by sort_order, name`,
      ),
    });
  });
  app.put('/api/admin/games/:id', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const list = z.array(z.string().trim().min(1).max(40)).max(40);
    const p = await body(
      c,
      z.object({
        name: z.string().trim().min(2).max(60),
        genre: z.string().trim().min(2).max(40),
        accent: z.string().regex(/^#[0-9a-f]{6}$/),
        modes: list,
        ranks: list,
        roles: list,
        regions: list,
        maxParty: z.number().int().min(2).max(100),
        active: z.boolean(),
        aliases: z.string().trim().max(200).optional(),
        cover: z.uuid().nullish(),
      }),
    );
    const id = c.req.param('id');
    if (!/^[a-z0-9-]{2,40}$/.test(id)) throw notFound();
    await c.get('db').tx(async (db) => {
      await db.q(
        `insert into games (id, name, genre, accent, modes, ranks, roles, regions, max_party, active, aliases)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,coalesce($11,''))
         on conflict (id) do update set name = $2, genre = $3, accent = $4, modes = $5, ranks = $6, roles = $7, regions = $8, max_party = $9, active = $10,
           aliases = coalesce($11, games.aliases)`,
        [
          id,
          p.name,
          p.genre,
          p.accent,
          p.modes,
          p.ranks,
          p.roles,
          p.regions,
          p.maxParty,
          p.active,
          p.aliases,
        ],
      );
      if (p.cover !== undefined) {
        // A capa anterior fica solta e a limpeza diária a apaga.
        await db.q('update images set game_id = null where game_id = $1 and id is distinct from $2', [
          id,
          p.cover,
        ]);
        const same = await db.one('select 1 as ok from images where game_id = $1', [id]);
        if (p.cover && !same) await attach(db, user, [p.cover], 'game', id);
      }
      await audit(db, user, 'game.save', id);
    });
    return c.json({ ok: true });
  });
}
