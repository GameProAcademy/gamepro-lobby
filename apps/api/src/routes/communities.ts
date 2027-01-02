import { input } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  ALL_PERMISSIONS,
  audit,
  celebrateSoon,
  communityAccess,
  mustCan,
  mustRead,
  notify,
  type Access,
} from '../access';
import type { Db } from '../db';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  IN_MY_LANGUAGE,
  me,
  notFound,
  USER_CARD,
  uuid,
  writer,
  type App,
  type Ctx,
  type User,
} from '../http';
import { award } from '../xp';
import { attach } from './images';

const slugify = (name: string) =>
  name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 32)
    .replace(/-$/, '');

/** Tira a pessoa de todas as salas abertas da comunidade. */
export function evict(c: Ctx, db: Db, communityId: string, userId: string) {
  return db
    .q<{ id: string }>(
      'select id from conversations where community_id = $1 or event_id in (select id from events where community_id = $1)',
      [communityId],
    )
    .then((rooms) =>
      after(c, () => Promise.all(rooms.map(async (r) => c.env.ROOMS?.getByName(r.id).kick(userId)))),
    );
}

async function join(c: Ctx, db: Db, a: Access, userId: string, status: 'active' | 'pending') {
  const row = await db.one<{ status: string }>(
    `insert into memberships (community_id, user_id, role_id, status)
     select $1, $2, id, $3 from community_roles where community_id = $1 and is_default
     on conflict (community_id, user_id) do update set status = 'active'
       where memberships.status = 'pending' and $3 = 'active' returning status`,
    [a.community.id, userId, status],
  );
  if (row?.status !== 'active') return row?.status ?? a.status;
  await db.q('update communities set member_count = member_count + 1 where id = $1', [a.community.id]);
  await award(db, c.env, userId, 'community_joined', a.community.id, {
    gameId: a.community.game_id,
    communityId: a.community.id,
  });
  // Quem fundou evolui quando a comunidade cresce (conquista Community Builder é reavaliada na próxima ação).
  celebrateSoon(c, userId);
  return 'active';
}

export const listCommunities = (
  db: Db,
  user: User | null,
  f: { q?: string; game?: string | null; mine?: boolean } = {},
  limit = 60,
) =>
  db.q<{ status: string | null }>(
    `select c.id, c.slug, c.name, c.description, c.game_id, c.visibility, c.member_count, c.featured, m.status,
            (select i.id from images i where i.community_id = c.id) as cover
       from communities c left join memberships m on m.community_id = c.id and m.user_id = $1
      where c.deleted_at is null and (c.visibility <> 'invite' or m.status = 'active') and m.status is distinct from 'banned'
        and ($2 = '' or fold(c.name || ' ' || c.description) like '%' || fold($2) || '%')
        and ($3::text is null or c.game_id = $3) and (not $4 or m.status = 'active')
        and (m.status is not null or ${IN_MY_LANGUAGE('c.lang', 'c.owner_id')})
      order by c.featured desc, (c.game_id in (select game_id from user_games where user_id = $1)) desc nulls last,
               c.member_count desc, c.created_at desc limit ${limit}`,
    [user?.id ?? null, (f.q ?? '').replace(/[\\%_]/g, '\\$&'), f.game ?? null, Boolean(f.mine)],
  );

export function communityRoutes(app: Hono<App>) {
  app.get('/api/communities', async (c) =>
    c.json({
      communities: await listCommunities(c.get('db'), c.get('user'), {
        q: (c.req.query('q') ?? '').trim().slice(0, 60),
        game: c.req.query('game') || null,
        mine: c.req.query('mine') === '1',
      }),
    }),
  );

  app.post('/api/communities', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.community);
    const base = slugify(p.name);
    if (base.length < 3) throw new ApiError(422, 'invalid_input');
    const slug = await c.get('db').tx(async (db) => {
      const recent = await db.one<{ n: number }>(
        `select count(*) as n from communities where owner_id = $1 and created_at > now() - interval '1 day'`,
        [user.id],
      );
      if ((recent?.n ?? 0) >= 3) throw new ApiError(429, 'daily_limit');
      if (p.gameId && !(await db.one('select 1 as ok from games where id = $1 and active', [p.gameId])))
        throw new ApiError(422, 'invalid_input');
      const taken = await db.one('select 1 as ok from communities where slug = $1', [base]);
      const slug = taken ? `${base}-${crypto.randomUUID().slice(0, 5)}` : base;
      const com = await db.one<{ id: string }>(
        `insert into communities (slug, name, description, rules, game_id, visibility, owner_id, member_count)
         values ($1,$2,$3,$4,$5,$6,$7,1) returning id`,
        [slug, p.name, p.description, p.rules, p.gameId ?? null, p.visibility, user.id],
      );
      const id = com?.id;
      if (p.cover) await attach(db, user, [p.cover], 'community', id ?? '');
      const roles = await db.q<{ id: string; name: string }>(
        `insert into community_roles (community_id, name, permissions, position, is_default) values
          ($1,'Admin','{administer}',30,false),
          ($1,'Moderator','{publish,reply,moderate,manage_invites,manage_events}',20,false),
          ($1,'Member','{publish,reply}',0,true) returning id, name`,
        [id],
      );
      await db.q('insert into memberships (community_id, user_id, role_id) values ($1,$2,$3)', [
        id,
        user.id,
        roles.find((r) => r.name === 'Admin')?.id,
      ]);
      await db.q(`insert into conversations (kind, community_id, name) values ('channel',$1,'general')`, [
        id,
      ]);
      await award(db, c.env, user.id, 'community_created', id ?? '', { gameId: p.gameId, communityId: id });
      return slug;
    });
    celebrateSoon(c, user.id);
    return c.json({ slug }, 201);
  });

  app.get('/api/communities/:slug', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
    // Privada: quem não é membro vê só o cartão (para pedir entrada). Só por convite: nem isso.
    const limited = a.community.visibility === 'private' && a.status !== 'active' && !user?.staff_role;
    if (!limited || a.status === 'banned') mustRead(a, user);
    const info = await db.one(
      'select description, rules, member_count, created_at, (select i.id from images i where i.community_id = communities.id) as cover from communities where id = $1',
      [a.community.id],
    );
    const permissions = ALL_PERMISSIONS.filter((p) => a.can(p as never));
    const head = {
      ...a.community,
      ...info,
      status: a.status,
      permissions,
      limited,
      isOwner: user?.id === a.community.owner_id,
    };
    if (limited) return c.json({ community: { ...head, rules: '' }, channels: [], roles: [], members: [] });
    return c.json({
      community: head,
      channels: await db.q(
        `select id, name, slow_mode_seconds, last_message_at from conversations where community_id = $1 and deleted_at is null order by position, created_at`,
        [a.community.id],
      ),
      roles: await db.q(
        'select id, name, permissions, position, is_default from community_roles where community_id = $1 order by position desc',
        [a.community.id],
      ),
      members: await db.q(
        `select ${USER_CARD('u')} as card, r.name as role, r.id as "roleId", m.status, m.timeout_until
           from memberships m join users u on u.id = m.user_id join community_roles r on r.id = m.role_id
          where m.community_id = $1 and (m.status = 'active' or $2) order by r.position desc, m.joined_at limit 100`,
        [a.community.id, a.can('manage_members') || a.can('moderate')],
      ),
    });
  });

  app.patch('/api/communities/:slug', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.communityEdit);
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, 'edit_community');
      await db.q(
        `update communities set name = coalesce($2,name), description = coalesce($3,description), rules = coalesce($4,rules),
           visibility = coalesce($5,visibility) where id = $1`,
        [a.community.id, p.name, p.description, p.rules, p.visibility],
      );
      if (p.cover !== undefined) {
        // A capa anterior fica solta e a limpeza diária a apaga.
        await db.q(
          'update images set community_id = null where community_id = $1 and id is distinct from $2',
          [a.community.id, p.cover],
        );
        const same = await db.one('select 1 as ok from images where community_id = $1', [a.community.id]);
        if (p.cover && !same) await attach(db, user, [p.cover], 'community', a.community.id);
      }
      await audit(db, user, 'community.edit', a.community.id, { communityId: a.community.id });
    });
    return c.json({ ok: true });
  });
  app.delete('/api/communities/:slug', async (c) => {
    const user = await writer(c);
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      if (a.community.owner_id !== user.id && user.staff_role !== 'super_admin') throw forbidden();
      await db.q('update communities set deleted_at = now() where id = $1', [a.community.id]);
      await audit(db, user, 'community.delete', a.community.id, { communityId: a.community.id });
    });
    return c.json({ ok: true });
  });

  app.post('/api/communities/:slug/join', async (c) => {
    const user = await writer(c);
    const status = await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      if (a.status === 'banned') throw forbidden('banned');
      if (a.community.visibility === 'invite') throw notFound();
      return join(c, db, a, user.id, a.community.visibility === 'private' ? 'pending' : 'active');
    });
    return c.json({ status });
  });
  app.post('/api/communities/:slug/leave', async (c) => {
    const user = await writer(c);
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      if (a.community.owner_id === user.id) throw new ApiError(409, 'owner_cannot_leave');
      // Banido não apaga o próprio banimento saindo.
      const gone = await db.one<{ status: string }>(
        `delete from memberships where community_id = $1 and user_id = $2 and status <> 'banned' returning status`,
        [a.community.id, user.id],
      );
      if (gone?.status === 'active')
        await db.q('update communities set member_count = member_count - 1 where id = $1', [a.community.id]);
      await evict(c, db, a.community.id, user.id);
    });
    return c.json({ ok: true });
  });

  const memberAction = z.discriminatedUnion('action', [
    z.object({ action: z.literal('approve') }),
    z.object({ action: z.literal('role'), roleId: z.uuid() }),
    z.object({
      action: z.literal('timeout'),
      minutes: z.number().int().min(1).max(40320),
      reason: z.string().trim().min(3).max(300),
    }),
    z.object({ action: z.enum(['kick', 'ban', 'unban']), reason: z.string().trim().min(3).max(300) }),
  ]);
  app.post('/api/communities/:slug/members/:id', async (c) => {
    const user = await writer(c);
    const target = uuid(c.req.param('id'));
    const p = await body(c, memberAction);
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, p.action === 'approve' || p.action === 'role' ? 'manage_members' : 'moderate');
      const id = a.community.id;
      const t = await db.one<{ status: string; position: number }>(
        `select m.status, r.position from memberships m join community_roles r on r.id = m.role_id
          where m.community_id = $1 and m.user_id = $2 for update of m`,
        [id, target],
      );
      if (!t) throw notFound();
      // Hierarquia: ninguém age sobre o dono, sobre si mesmo ou sobre cargo igual/superior.
      if (target === a.community.owner_id || target === user.id || t.position >= a.position)
        throw forbidden('hierarchy');
      // Banido só sai do banimento por "desbanir": expulsar, por exemplo, apagaria o registro e liberaria a volta.
      if ((t.status === 'banned') !== (p.action === 'unban')) throw notFound();
      const link = `/c/${a.community.slug}`;
      if (p.action === 'approve') {
        const ta = await communityAccess(db, { id }, { ...user, id: target, staff_role: null });
        await join(c, db, ta, target, 'active');
        await notify(c, db, target, 'invite', user.id, link, { community: a.community.name, approved: true });
      } else if (p.action === 'role') {
        const role = await db.one<{ position: number }>(
          'select position from community_roles where id = $1 and community_id = $2',
          [p.roleId, id],
        );
        if (!role) throw notFound();
        if (role.position >= a.position) throw forbidden('hierarchy');
        await db.q('update memberships set role_id = $3 where community_id = $1 and user_id = $2', [
          id,
          target,
          p.roleId,
        ]);
      } else if (p.action === 'timeout') {
        await db.q(
          `update memberships set timeout_until = now() + $3 * interval '1 minute' where community_id = $1 and user_id = $2`,
          [id, target, p.minutes],
        );
      } else if (p.action === 'unban') {
        await db.q(`delete from memberships where community_id = $1 and user_id = $2 and status = 'banned'`, [
          id,
          target,
        ]);
      } else {
        if (p.action === 'ban')
          await db.q(`update memberships set status = 'banned' where community_id = $1 and user_id = $2`, [
            id,
            target,
          ]);
        else await db.q('delete from memberships where community_id = $1 and user_id = $2', [id, target]);
        if (t.status === 'active')
          await db.q('update communities set member_count = member_count - 1 where id = $1', [id]);
        await evict(c, db, id, target);
      }
      const reason = 'reason' in p ? p.reason : null;
      if (reason)
        await notify(c, db, target, 'moderation', null, p.action === 'ban' ? '/appeals' : link, {
          community: a.community.name,
          action: p.action,
          reason,
        });
      await audit(db, user, `member.${p.action}`, target, { communityId: id, reason });
    });
    return c.json({ ok: true });
  });

  app.post('/api/communities/:slug/roles', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.role);
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, 'administer');
      // Ninguém cria cargo mais forte que o próprio: só o dono concede "administer".
      if (p.permissions.includes('administer') && a.community.owner_id !== user.id)
        throw forbidden('hierarchy');
      const n = await db.one<{ n: number }>(
        'select count(*) as n from community_roles where community_id = $1',
        [a.community.id],
      );
      // Cargo existente só muda se estiver abaixo do de quem edita; o cargo Admin (30) é fixo.
      const saved = await db.one(
        `insert into community_roles (community_id, name, permissions, position) values ($1,$2,$3,10)
         on conflict (community_id, name) do update set permissions = excluded.permissions
           where community_roles.position < least($4::bigint, 30) returning id`,
        [a.community.id, p.name, p.permissions, a.position],
      );
      if (!saved) throw forbidden('hierarchy');
      if ((n?.n ?? 0) > 25) throw new ApiError(409, 'limit_reached');
      await audit(db, user, 'role.save', p.name, {
        communityId: a.community.id,
        metadata: { permissions: p.permissions },
      });
    });
    return c.json({ ok: true });
  });

  app.delete('/api/communities/:slug/roles/:id', async (c) => {
    const user = await writer(c);
    const id = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, 'administer');
      const role = await db.one<{ name: string; position: number; is_default: boolean }>(
        'select name, position, is_default from community_roles where id = $1 and community_id = $2 for update',
        [id, a.community.id],
      );
      if (!role) throw notFound();
      if (role.is_default || role.position >= Math.min(a.position, 30)) throw forbidden('hierarchy');
      // Quem tinha o cargo volta ao de membro comum.
      await db.q(
        `update memberships set role_id = (select id from community_roles where community_id = $1 and is_default)
          where community_id = $1 and role_id = $2`,
        [a.community.id, id],
      );
      await db.q('delete from community_roles where id = $1', [id]);
      await audit(db, user, 'role.delete', role.name, { communityId: a.community.id });
    });
    return c.json({ ok: true });
  });

  app.post('/api/communities/:slug/channels', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.channel);
    const id = await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, 'manage_channels');
      const n = await db.one<{ n: number }>(
        'select count(*) as n from conversations where community_id = $1 and deleted_at is null',
        [a.community.id],
      );
      if ((n?.n ?? 0) >= 50) throw new ApiError(409, 'limit_reached');
      const row = await db.one<{ id: string }>(
        `insert into conversations (kind, community_id, name, slow_mode_seconds, position) values ('channel',$1,$2,$3,$4) returning id`,
        [a.community.id, p.name, p.slowModeSeconds, n?.n ?? 0],
      );
      await audit(db, user, 'channel.create', row?.id ?? '', { communityId: a.community.id });
      return row?.id;
    });
    return c.json({ id }, 201);
  });

  app.post('/api/communities/:slug/invites', async (c) => {
    const user = await writer(c);
    const code = await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
      mustCan(a, 'manage_invites');
      const code = crypto.randomUUID().replaceAll('-', '').slice(0, 16);
      await db.q(
        `insert into invites (code, community_id, created_by, expires_at) values ($1,$2,$3, now() + interval '7 days')`,
        [code, a.community.id, user.id],
      );
      await audit(db, user, 'invite.create', a.community.id, { communityId: a.community.id });
      return code;
    });
    return c.json({ code }, 201);
  });
  app.get('/api/invites/:code', async (c) => {
    me(c);
    const row = await c.get('db').one(
      `select c.name, c.description, c.member_count, c.game_id from invites i join communities c on c.id = i.community_id
        where i.code = $1 and i.revoked_at is null and i.expires_at > now() and i.uses < i.max_uses and c.deleted_at is null`,
      [c.req.param('code')],
    );
    if (!row) throw new ApiError(410, 'invite_invalid');
    return c.json({ community: row });
  });
  app.post('/api/invites/:code/accept', async (c) => {
    const user = await writer(c);
    const slug = await c.get('db').tx(async (db) => {
      const inv = await db.one<{ community_id: string }>(
        `select community_id from invites where code = $1 and revoked_at is null and expires_at > now() and uses < max_uses for update`,
        [c.req.param('code')],
      );
      if (!inv) throw new ApiError(410, 'invite_invalid');
      const a = await communityAccess(db, { id: inv.community_id }, user);
      if (a.status === 'banned') throw forbidden('banned');
      if (a.status !== 'active') {
        await join(c, db, a, user.id, 'active');
        await db.q('update invites set uses = uses + 1 where code = $1', [c.req.param('code')]);
      }
      return a.community.slug;
    });
    return c.json({ slug });
  });

  app.get('/api/communities/:slug/audit', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const a = await communityAccess(db, { slug: c.req.param('slug') }, user);
    mustCan(a, 'moderate');
    return c.json({
      events: await db.q(
        `select e.id, e.action, e.target, e.reason, e.created_at, u.handle as actor from audit_events e left join users u on u.id = e.actor_id
          where e.community_id = $1 order by e.id desc limit 100`,
        [a.community.id],
      ),
    });
  });
}
