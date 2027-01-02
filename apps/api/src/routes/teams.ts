import { AVAILABILITY, input, PLAY_MATCHES, TEAM, type PlayMatch } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import { areFriends, blockedBetween, notify, push } from '../access';
import type { Db } from '../db';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  me,
  notFound,
  OWN_LANGUAGE,
  USER_CARD,
  uuid,
  writer,
  type App,
  type Ctx,
  type User,
} from '../http';

const FRIEND = `exists (select 1 from friendships f where f.user_a = least(u.id, $1::uuid) and f.user_b = greatest(u.id, $1::uuid) and f.status = 'accepted')`;
/** Quem se pôs à disposição e pode ser visto por $1. Perfil privado só aparece para amigos. */
const VISIBLE = `u.id <> $1 and u.iss <> 'deleted' and a.until > now() and (u.suspended_until is null or u.suspended_until < now())
  and ((a.visibility = 'everyone' and not u.is_private) or ${FRIEND})
  and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_id = $1) or (b.blocker_id = $1 and b.blocked_id = u.id))`;

interface PlayGame {
  gameId: string;
  rank: string | null;
  role: string | null;
  mode: string | null;
  region: string | null;
}
interface Ready {
  style: string;
  party: string;
  languages: string[];
  mic: boolean;
  note: string;
  starts_at: Date;
  until: Date;
  games: PlayGame[];
}
interface PlayerRow extends Ready {
  card: { id: string };
  can_message: boolean;
}
const READY = `a.style, a.party, a.languages, a.mic, a.note, a.starts_at, a.until,
  (select coalesce(json_agg(json_build_object('gameId', x.game_id, 'rank', ug.rank, 'role', ug.role, 'mode', x.mode, 'region', x.region) order by g.sort_order), '[]')
     from availability_games x join games g on g.id = x.game_id and g.active
     left join user_games ug on ug.user_id = x.user_id and ug.game_id = x.game_id where x.user_id = a.user_id) as games`;

async function myReady(db: Db, user: User) {
  return db.one<Ready & { visibility: string; now: boolean }>(
    `select ${READY}, a.visibility, a.starts_at <= now() as now from availability a where a.user_id = $1 and a.until > now()`,
    [user.id],
  );
}

export interface PlayerFilter {
  game?: string | null;
  rank?: string | null;
  role?: string | null;
  region?: string | null;
  language?: string | null;
  mode?: string | null;
  style?: string | null;
  now?: boolean;
  mic?: boolean;
}
export async function listPlayers(db: Db, user: User, f: PlayerFilter, limit = 60) {
  const rows = await db.q<PlayerRow>(
    `select ${USER_CARD('u')} as card, (u.dm_policy = 'everyone' or (u.dm_policy = 'friends' and ${FRIEND})) as can_message, ${READY}
       from availability a join users u on u.id = a.user_id
      where ${VISIBLE}
        and exists (select 1 from availability_games x left join user_games ug on ug.user_id = x.user_id and ug.game_id = x.game_id
              where x.user_id = a.user_id and ($2::text is null or x.game_id = $2) and ($3::text is null or ug.rank = $3)
                and ($4::text is null or ug.role = $4) and ($5::text is null or x.region = $5) and ($6::text is null or x.mode = $6))
        and ($7::text is null or $7 = any(a.languages))
        and ($7 is not null or coalesce(${OWN_LANGUAGE()} = any(case when a.languages = '{}' then array[u.locale] else a.languages end), true))
        and ($8::text is null or a.style in ('any', $8))
        and (not $9 or a.starts_at <= now()) and (not $10 or a.mic)
      order by a.starts_at <= now() desc, a.starts_at, a.updated_at desc limit 200`,
    [
      user.id,
      f.game || null,
      f.rank || null,
      f.role || null,
      f.region || null,
      f.mode || null,
      f.language || null,
      f.style && f.style !== 'any' ? f.style : null,
      Boolean(f.now),
      Boolean(f.mic),
    ],
  );
  const mine = await myReady(db, user);
  // Sem disponibilidade própria, vale o que está no perfil.
  const games =
    mine?.games ??
    (await db.q<PlayGame>(
      `select game_id as "gameId", rank, role, null as mode, null as region from user_games where user_id = $1`,
      [user.id],
    ));
  const ranks = new Map(
    (await db.q<{ id: string; ranks: string[] }>('select id, ranks from games where active')).map((g) => [
      g.id,
      g.ranks,
    ]),
  );
  const languages = mine?.languages.length ? mine.languages : [user.locale];
  const why = (p: PlayerRow): PlayMatch[] => {
    const found = new Set<PlayMatch>();
    for (const g of p.games) {
      const own = games.find((x) => x.gameId === g.gameId);
      if (!own) continue;
      found.add('game');
      const scale = ranks.get(g.gameId) ?? [];
      if (own.rank && g.rank && Math.abs(scale.indexOf(own.rank) - scale.indexOf(g.rank)) <= 1)
        found.add('rank');
      if (own.region && own.region === g.region) found.add('region');
      if (own.mode && own.mode === g.mode) found.add('mode');
      // Funções diferentes se completam.
      if (own.role && g.role && own.role !== g.role) found.add('role');
    }
    if (p.languages.some((l) => languages.includes(l))) found.add('language');
    if (mine && mine.style !== 'any' && mine.style === p.style) found.add('style');
    return PLAY_MATCHES.filter((k) => found.has(k));
  };
  const now = Date.now();
  const players = rows
    .map((p) => ({ ...p, now: p.starts_at.getTime() <= now, match: why(p) }))
    .sort((a, b) => Number(b.now) - Number(a.now) || b.match.length - a.match.length)
    .slice(0, limit);
  return { players, mine: mine ?? null };
}

/** Saiu da equipe: o comando passa a quem está há mais tempo; sem ninguém, a equipe acaba. */
export async function handOver(db: Db, conversationId: string, userId: string): Promise<void> {
  const t = await db.one<{ id: string }>(
    'select id from teams where conversation_id = $1 and owner_id = $2 for update',
    [conversationId, userId],
  );
  if (!t) return;
  const next = await db.one<{ user_id: string }>(
    'select user_id from conversation_members where conversation_id = $1 and user_id <> $2 order by joined_at, user_id limit 1',
    [conversationId, userId],
  );
  if (next) await db.q('update teams set owner_id = $2 where id = $1', [t.id, next.user_id]);
  else await db.q('update teams set closed_at = now() where id = $1', [t.id]);
}

/** Entra na equipe, com a linha travada: aceites simultâneos não passam do tamanho. */
export async function enterTeam(db: Db, teamId: string, userId: string): Promise<void> {
  const t = await db.one<{ conversation_id: string; size: number; closed: boolean }>(
    'select conversation_id, size, closed_at is not null as closed from teams where id = $1 for update',
    [teamId],
  );
  if (!t || t.closed) throw new ApiError(409, 'team_closed');
  const n = await db.one<{ n: number }>(
    'select count(*) as n from conversation_members where conversation_id = $1 and user_id <> $2',
    [t.conversation_id, userId],
  );
  if ((n?.n ?? 0) >= t.size) throw new ApiError(409, 'full');
  await db.q(
    'insert into conversation_members (conversation_id, user_id) values ($1,$2) on conflict do nothing',
    [t.conversation_id, userId],
  );
}

interface Team {
  id: string;
  conversation_id: string;
  owner_id: string;
  game_id: string;
  size: number;
  closed_at: Date | null;
  name: string;
}
const TEAM_ROW = `select t.*, v.name from teams t join conversations v on v.id = t.conversation_id`;
async function ownTeam(db: Db, id: string, user: User): Promise<Team> {
  const t = await db.one<Team>(`${TEAM_ROW} where t.id = $1 for update of t`, [uuid(id)]);
  if (!t) throw notFound();
  if (t.owner_id !== user.id) throw forbidden();
  if (t.closed_at) throw new ApiError(409, 'team_closed');
  return t;
}
async function rolesOf(db: Db, gameId: string, roles: string[], size?: number) {
  const g = await db.one<{ roles: string[]; max_party: number }>(
    'select roles, max_party from games where id = $1 and active',
    [gameId],
  );
  if (!g || roles.some((r) => !g.roles.includes(r)) || (size ?? 2) > g.max_party)
    throw new ApiError(422, 'invalid_input');
}

/** Convite só para amigos ou para quem está à disposição, nunca atravessando bloqueio. */
async function invite(c: Ctx, db: Db, user: User, team: Team, ids: string[]) {
  const pending = await db.one<{ n: number }>(
    `select count(*) as n from team_invites i join teams t on t.id = i.team_id
      where t.owner_id = $1 and i.status = 'pending' and i.created_at > now() - interval '7 days'`,
    [user.id],
  );
  const list = [...new Set(ids)].filter((id) => id !== user.id);
  if ((pending?.n ?? 0) + list.length > TEAM.invites) throw new ApiError(429, 'limit_reached');
  for (const id of list) {
    if (await blockedBetween(db, user.id, id)) throw forbidden('blocked');
    const open = await db.one(
      `select 1 as ok from availability a join users u on u.id = a.user_id where u.id = $2 and ${VISIBLE}`,
      [user.id, id],
    );
    if (!open && !(await areFriends(db, user.id, id))) throw forbidden('not_available');
    if (
      await db.one('select 1 as ok from conversation_members where conversation_id = $1 and user_id = $2', [
        team.conversation_id,
        id,
      ])
    )
      continue;
    // Quem recusou só pode ser chamado de novo no dia seguinte.
    const sent = await db.one(
      `insert into team_invites (team_id, user_id, invited_by) values ($1,$2,$3)
       on conflict (team_id, user_id) do update set status = 'pending', invited_by = $3, created_at = now(), answered_at = null
         where team_invites.status in ('accepted','canceled')
            or (team_invites.status = 'declined' and team_invites.answered_at < now() - interval '1 day')
       returning 1 as ok`,
      [team.id, id, user.id],
    );
    if (sent)
      await notify(
        c,
        db,
        id,
        'lfg',
        user.id,
        `/play/team/${team.id}`,
        { title: team.name, team: 'invite' },
        `team:${team.id}:${new Date().toISOString().slice(0, 13)}`,
      );
  }
}

export function teamRoutes(app: Hono<App>) {
  // ───────────── Disponibilidade
  app.get('/api/play/players', async (c) => {
    const user = me(c);
    const f = (k: string) => c.req.query(k) || null;
    return c.json(
      await listPlayers(c.get('db'), user, {
        game: f('game'),
        rank: f('rank'),
        role: f('role'),
        region: f('region'),
        language: f('language'),
        mode: f('mode'),
        style: f('style'),
        now: c.req.query('now') === '1',
        mic: c.req.query('mic') === '1',
      }),
    );
  });
  app.put('/api/play/availability', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.availability);
    const start = p.startsAt ? Date.parse(p.startsAt) : Date.now();
    if (start < Date.now() - 300_000 || start > Date.now() + AVAILABILITY.aheadDays * 864e5)
      throw new ApiError(422, 'invalid_date');
    await c.get('db').tx(async (db) => {
      await db.q(
        `insert into availability (user_id, style, party, languages, mic, note, visibility, starts_at, until)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9)
         on conflict (user_id) do update set style = excluded.style, party = excluded.party, languages = excluded.languages,
           mic = excluded.mic, note = excluded.note, visibility = excluded.visibility, starts_at = excluded.starts_at,
           until = excluded.until, updated_at = now()`,
        [
          user.id,
          p.style,
          p.party,
          [...new Set(p.languages)],
          p.mic,
          p.note,
          p.visibility,
          new Date(start),
          new Date(start + p.hours * 3_600_000),
        ],
      );
      await db.q('delete from availability_games where user_id = $1', [user.id]);
      for (const g of p.games) {
        // Só entra o que existe no cadastro do jogo. Rank e função são os do perfil, num lugar só.
        const ok = await db.one(
          `insert into availability_games (user_id, game_id, mode, region)
           select $1, id, case when $3 = any(modes) then $3 end, case when $4 = any(regions) then $4 end
             from games where id = $2 and active on conflict do nothing returning 1 as ok`,
          [user.id, g.gameId, g.mode ?? null, g.region ?? null],
        );
        if (!ok) throw new ApiError(422, 'invalid_input');
        await db.q(
          `insert into user_games (user_id, game_id, rank, role)
           select $1, id, case when $3 = any(ranks) then $3 end, case when $4 = any(roles) then $4 end from games where id = $2
           on conflict (user_id, game_id) do update set rank = excluded.rank, role = excluded.role`,
          [user.id, g.gameId, g.rank ?? null, g.role ?? null],
        );
      }
    });
    return c.json({ ok: true });
  });
  app.delete('/api/play/availability', async (c) => {
    const user = me(c);
    await c.get('db').q('delete from availability where user_id = $1', [user.id]);
    return c.json({ ok: true });
  });

  // ───────────── Equipes
  app.get('/api/teams', async (c) => {
    const user = me(c);
    const db = c.get('db');
    return c.json({
      teams: await db.q(
        `select t.id, v.id as room, v.name, t.game_id, t.size, t.roles_wanted, t.owner_id = $1 as owner,
                (select coalesce(json_agg(${USER_CARD('u')} order by m.joined_at), '[]') from conversation_members m join users u on u.id = m.user_id where m.conversation_id = v.id) as members
           from teams t join conversations v on v.id = t.conversation_id join conversation_members cm on cm.conversation_id = v.id and cm.user_id = $1
          where t.closed_at is null order by v.last_message_at desc nulls last, t.created_at desc limit 30`,
        [user.id],
      ),
      invites: await db.q(
        `select t.id, v.name, t.game_id, t.size, i.created_at, ${USER_CARD('u')} as from
           from team_invites i join teams t on t.id = i.team_id join conversations v on v.id = t.conversation_id join users u on u.id = i.invited_by
          where i.user_id = $1 and i.status = 'pending' and t.closed_at is null
            and not exists (select 1 from blocks b where b.blocker_id = $1 and b.blocked_id = u.id)
          order by i.created_at desc limit 20`,
        [user.id],
      ),
    });
  });
  app.post('/api/teams', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.team);
    if (p.invite.length >= p.size) throw new ApiError(422, 'invalid_input');
    const id = await c.get('db').tx(async (db) => {
      await rolesOf(db, p.gameId, p.roles, p.size);
      const n = await db.one<{ n: number }>(
        'select count(*) as n from teams where owner_id = $1 and closed_at is null',
        [user.id],
      );
      if ((n?.n ?? 0) >= TEAM.open) throw new ApiError(409, 'limit_reached');
      const v = await db.one<{ id: string }>(
        `insert into conversations (kind, name) values ('group',$1) returning id`,
        [p.name],
      );
      const room = v?.id ?? '';
      await db.q('insert into conversation_members (conversation_id, user_id) values ($1,$2)', [
        room,
        user.id,
      ]);
      const t = await db.one<Team>(
        `insert into teams (conversation_id, owner_id, game_id, size, roles_wanted, note) values ($1,$2,$3,$4,$5,$6) returning *`,
        [room, user.id, p.gameId, p.size, p.roles, p.note],
      );
      if (!t) throw new Error('team');
      await invite(c, db, user, { ...t, name: p.name }, p.invite);
      return t.id;
    });
    return c.json({ id }, 201);
  });
  app.get('/api/teams/:id', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const t = await db.one<Team & { member: boolean; invited: boolean }>(
      `select t.id, t.owner_id, t.game_id, t.size, t.roles_wanted, t.note, t.closed_at, t.conversation_id, v.name,
              exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = $2) as member,
              exists (select 1 from team_invites i where i.team_id = t.id and i.user_id = $2 and i.status = 'pending') as invited
         from teams t join conversations v on v.id = t.conversation_id where t.id = $1`,
      [uuid(c.req.param('id')), user.id],
    );
    // Equipe não é pública: só quem está nela ou foi chamado.
    if (!t || (!t.member && !t.invited)) throw notFound();
    const { conversation_id: room, ...team } = t;
    return c.json({
      team: { ...team, room: t.member ? room : null, owner: t.owner_id === user.id },
      members: await db.q(
        `select ${USER_CARD('u')} as card, ug.rank, ug.role from conversation_members m join users u on u.id = m.user_id
           left join user_games ug on ug.user_id = u.id and ug.game_id = $2 where m.conversation_id = $1 order by m.joined_at, u.handle`,
        [room, t.game_id],
      ),
      invites: t.member
        ? await db.q(
            `select ${USER_CARD('u')} as card, i.status from team_invites i join users u on u.id = i.user_id
              where i.team_id = $1 and i.status in ('pending','declined') and u.iss <> 'deleted' order by i.created_at desc limit 30`,
            [t.id],
          )
        : [],
      openings: await db.q(
        `select id, title, status from lfg_sessions where team_id = $1 and status in ('open','full') and starts_at > now() - interval '12 hours' order by starts_at`,
        [t.id],
      ),
    });
  });
  app.patch('/api/teams/:id', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.teamEdit);
    await c.get('db').tx(async (db) => {
      const t = await ownTeam(db, c.req.param('id'), user);
      await rolesOf(db, t.game_id, p.roles ?? [], p.size);
      const n = await db.one<{ n: number }>(
        'select count(*) as n from conversation_members where conversation_id = $1',
        [t.conversation_id],
      );
      if (p.size && p.size < (n?.n ?? 0)) throw new ApiError(409, 'capacity_low');
      await db.q(
        'update teams set size = coalesce($2, size), roles_wanted = coalesce($3, roles_wanted), note = coalesce($4, note) where id = $1',
        [t.id, p.size, p.roles, p.note],
      );
      if (p.name) await db.q('update conversations set name = $2 where id = $1', [t.conversation_id, p.name]);
    });
    return c.json({ ok: true });
  });
  app.post('/api/teams/:id/invites', async (c) => {
    const user = await publisher(c);
    const { userIds } = await body(c, z.object({ userIds: z.array(z.uuid()).min(1).max(TEAM.max) }));
    await c
      .get('db')
      .tx(async (db) => invite(c, db, user, await ownTeam(db, c.req.param('id'), user), userIds));
    return c.json({ ok: true });
  });
  app.post('/api/teams/:id/answer', async (c) => {
    const user = await writer(c);
    const { accept } = await body(c, z.object({ accept: z.boolean() }));
    const id = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      const i = await db.one<{ invited_by: string }>(
        `update team_invites set status = $3, answered_at = now() where team_id = $1 and user_id = $2 and status = 'pending' returning invited_by`,
        [id, user.id, accept ? 'accepted' : 'declined'],
      );
      if (!i) throw notFound();
      if (accept) await enterTeam(db, id, user.id);
      const t = await db.one<Team>(`${TEAM_ROW} where t.id = $1`, [id]);
      await notify(
        c,
        db,
        t?.owner_id ?? i.invited_by,
        'lfg',
        user.id,
        `/play/team/${id}`,
        { title: t?.name, team: accept ? 'join' : 'no' },
        null,
      );
    });
    after(c, () => push(c, user.id, { t: 'dm' }));
    return c.json({ ok: true });
  });
  app.delete('/api/teams/:id/invites/:user', async (c) => {
    const user = await writer(c);
    const target = uuid(c.req.param('user'));
    await c.get('db').tx(async (db) => {
      const t = await ownTeam(db, c.req.param('id'), user);
      await db.q(
        `update team_invites set status = 'canceled' where team_id = $1 and user_id = $2 and status = 'pending'`,
        [t.id, target],
      );
    });
    return c.json({ ok: true });
  });
  // Quem comanda tira alguém; qualquer um sai.
  app.delete('/api/teams/:id/members/:user', async (c) => {
    const user = await writer(c);
    const target = uuid(c.req.param('user'));
    const room = await c.get('db').tx(async (db) => {
      const t = await db.one<Team>(`${TEAM_ROW} where t.id = $1 for update of t`, [uuid(c.req.param('id'))]);
      if (!t) throw notFound();
      if (target !== user.id && t.owner_id !== user.id) throw forbidden();
      await handOver(db, t.conversation_id, target);
      const gone = await db.one(
        'delete from conversation_members where conversation_id = $1 and user_id = $2 returning 1 as ok',
        [t.conversation_id, target],
      );
      if (!gone) throw notFound();
      return t.conversation_id;
    });
    after(c, async () => c.env.ROOMS?.getByName(room).kick(target));
    after(c, () => push(c, target, { t: 'dm' }));
    return c.json({ ok: true });
  });
}
