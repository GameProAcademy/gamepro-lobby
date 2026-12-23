import { input, parseMedia } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  areFriends,
  audit,
  blockedBetween,
  broadcast,
  celebrateSoon,
  communityAccess,
  mustCan,
  mustRead,
  notify,
  push,
} from '../access';
import { deliver, letters } from '../push';
import { attach } from './images';
import { calendarFile } from '../calendar';
import type { Db } from '../db';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  me,
  notFound,
  USER_CARD,
  uuid,
  writer,
  type App,
  type Ctx,
  type User,
} from '../http';
import { scheduleReminder } from '../reminders';
import { award } from '../xp';

/** Quem dirige o vídeo agora. Saiu do evento, o controle volta sozinho ao anfitrião. */
const DRIVER = `coalesce((select p.user_id from event_participants p where p.event_id = w.event_id and p.user_id = w.controller_id), e.host_id)`;

async function setCover(db: Db, user: User, ids: string[], cover: string) {
  await attach(db, user, [cover], 'event', ids[0] ?? '');
  await db.q('update events set cover = $2 where id = any($1::uuid[])', [ids, cover]);
}

/** Avisa todos os confirmados de uma vez: um evento pode ter milhares. Mesmas regras de `notify`. */
async function tell(c: Ctx, db: Db, actor: User, id: string, data: Record<string, unknown>, key: string) {
  const told = (
    await db.q<{ user_id: string }>(
      `insert into notifications (user_id, category, actor_id, link, data, dedupe_key)
       select p.user_id, 'event', $2, '/events/' || $1, $3, $4 from event_participants p
        where p.event_id = $1::uuid and p.user_id <> $2
          and not exists (select 1 from notification_prefs f where f.user_id = p.user_id and f.category = 'event' and not f.enabled)
          and not exists (select 1 from blocks b where b.blocker_id = p.user_id and b.blocked_id = $2)
       on conflict (user_id, dedupe_key) do nothing returning user_id`,
      [id, actor.id, JSON.stringify(data), key],
    )
  ).map((t) => t.user_id);
  after(c, () => Promise.allSettled(told.slice(0, 500).map((u) => push(c, u, { t: 'notify' }))));
  const mail = await letters(c.env, db, told, {
    category: 'event',
    actorId: actor.id,
    link: `/events/${id}`,
    data,
  });
  if (mail.length) after(c, () => deliver(c.env, mail));
}

export function playRoutes(app: Hono<App>) {
  app.get('/api/lfg', async (c) => {
    const user = c.get('user');
    const f = (k: string) => c.req.query(k) || null;
    return c.json({
      sessions: await c.get('db').q(
        `select s.*, ${USER_CARD('u')} as host, (select count(*) from lfg_applications a where a.session_id = s.id and a.status = 'accepted') as filled,
                (select status from lfg_applications a where a.session_id = s.id and a.user_id = $1) as mine
           from lfg_sessions s join users u on u.id = s.host_id
          where (case when $6 then (s.host_id = $1 or exists (select 1 from lfg_applications a where a.session_id = s.id and a.user_id = $1))
                 else s.status = 'open' and s.starts_at > now() - interval '1 hour' end)
            and ($2::text is null or s.game_id = $2) and ($3::text is null or s.region = $3) and ($4::text is null or s.language = $4)
            and ($5::text is null or s.mode = $5)
            and not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = s.host_id) or (b.blocker_id = s.host_id and b.blocked_id = $1))
          order by s.starts_at limit 60`,
        [
          user?.id ?? null,
          f('game'),
          f('region'),
          f('language'),
          f('mode'),
          c.req.query('mine') === '1' && Boolean(user),
        ],
      ),
    });
  });
  app.post('/api/lfg', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.lfg);
    const start = Date.parse(p.startsAt);
    if (start < Date.now() - 600_000 || start > Date.now() + 30 * 864e5)
      throw new ApiError(422, 'invalid_date');
    const id = await c.get('db').tx(async (db) => {
      const g = await db.one<{
        modes: string[];
        ranks: string[];
        roles: string[];
        regions: string[];
        max_party: number;
      }>('select modes, ranks, roles, regions, max_party from games where id = $1 and active', [p.gameId]);
      // Cada jogo valida os próprios modos, ranks, funções e regiões.
      const ok = (v: string | null | undefined, list?: string[]) => !v || list?.includes(v);
      if (
        !g ||
        !ok(p.mode, g.modes) ||
        !ok(p.rankMin, g.ranks) ||
        !ok(p.rankMax, g.ranks) ||
        !ok(p.region, g.regions) ||
        p.roles.some((r) => !g.roles.includes(r)) ||
        p.slots >= g.max_party
      )
        throw new ApiError(422, 'invalid_input');
      const n = await db.one<{ n: number }>(
        `select count(*) as n from lfg_sessions where host_id = $1 and status in ('open','full') and starts_at > now() - interval '12 hours'`,
        [user.id],
      );
      if ((n?.n ?? 0) >= 3) throw new ApiError(429, 'limit_reached');
      const row = await db.one<{ id: string }>(
        `insert into lfg_sessions (host_id, game_id, mode, rank_min, rank_max, region, language, roles_wanted, slots, starts_at, duration_minutes, mic_required, title, description)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) returning id`,
        [
          user.id,
          p.gameId,
          p.mode,
          p.rankMin,
          p.rankMax,
          p.region,
          p.language,
          p.roles,
          p.slots,
          p.startsAt,
          p.durationMinutes,
          p.micRequired,
          p.title,
          p.description,
        ],
      );
      return row?.id;
    });
    return c.json({ id }, 201);
  });
  app.get('/api/lfg/:id', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const s = await db.one<{ host_id: string }>(
      `select s.*, ${USER_CARD('u')} as host from lfg_sessions s join users u on u.id = s.host_id where s.id = $1`,
      [uuid(c.req.param('id'))],
    );
    if (!s || (await blockedBetween(db, user.id, s.host_id))) throw notFound();
    const host = s.host_id === user.id;
    // Candidatos pendentes e recusados só aparecem para o anfitrião e para o próprio candidato.
    return c.json({
      session: s,
      isHost: host,
      applications: await db.q(
        `select ${USER_CARD('u')} as card, a.role, a.note, a.status from lfg_applications a join users u on u.id = a.user_id
          where a.session_id = $1 and (a.status = 'accepted' or $2 or a.user_id = $3) order by a.created_at`,
        [c.req.param('id'), host, user.id],
      ),
    });
  });
  app.post('/api/lfg/:id/apply', async (c) => {
    const user = await publisher(c);
    const p = await body(
      c,
      z.object({ role: z.string().max(40).nullish(), note: z.string().trim().max(300).default('') }),
    );
    await c.get('db').tx(async (db) => {
      const s = await db.one<{ host_id: string; status: string; title: string }>(
        'select host_id, status, title from lfg_sessions where id = $1',
        [uuid(c.req.param('id'))],
      );
      if (!s || (await blockedBetween(db, user.id, s.host_id))) throw notFound();
      if (s.host_id === user.id) throw forbidden();
      if (s.status !== 'open') throw new ApiError(409, 'session_closed');
      await db.q(
        'insert into lfg_applications (session_id, user_id, role, note) values ($1,$2,$3,$4) on conflict do nothing',
        [c.req.param('id'), user.id, p.role ?? null, p.note],
      );
      await notify(
        c,
        db,
        s.host_id,
        'lfg',
        user.id,
        `/lfg/${c.req.param('id')}`,
        { title: s.title },
        `lfg:${c.req.param('id')}:${user.id}`,
      );
    });
    return c.json({ ok: true });
  });
  app.post('/api/lfg/:id/applications/:user', async (c) => {
    const user = await writer(c);
    const { accept } = await body(c, z.object({ accept: z.boolean() }));
    const target = uuid(c.req.param('user'));
    await c.get('db').tx(async (db) => {
      // Trava a sessão: duas aceitações simultâneas não estouram as vagas.
      const s = await db.one<{ host_id: string; status: string; slots: number; title: string }>(
        'select host_id, status, slots, title from lfg_sessions where id = $1 for update',
        [uuid(c.req.param('id'))],
      );
      if (!s) throw notFound();
      if (s.host_id !== user.id) throw forbidden();
      if (s.status === 'closed' || s.status === 'completed') throw new ApiError(409, 'session_closed');
      if (accept) {
        const n = await db.one<{ n: number }>(
          `select count(*) as n from lfg_applications where session_id = $1 and status = 'accepted' and user_id <> $2`,
          [c.req.param('id'), target],
        );
        if ((n?.n ?? 0) >= s.slots) throw new ApiError(409, 'full');
      }
      const row = await db.one(
        'update lfg_applications set status = $3 where session_id = $1 and user_id = $2 returning 1 as ok',
        [c.req.param('id'), target, accept ? 'accepted' : 'declined'],
      );
      if (!row) throw notFound();
      await db.q(
        `update lfg_sessions set status = case when (select count(*) from lfg_applications where session_id = $1 and status = 'accepted') >= slots then 'full' else 'open' end where id = $1`,
        [c.req.param('id')],
      );
      await notify(c, db, target, 'lfg', user.id, `/lfg/${c.req.param('id')}`, {
        title: s.title,
        accepted: accept,
      });
    });
    return c.json({ ok: true });
  });
  app.post('/api/lfg/:id/finish', async (c) => {
    const user = await writer(c);
    const { completed } = await body(c, z.object({ completed: z.boolean() }));
    const team = await c.get('db').tx(async (db) => {
      const s = await db.one<{
        id: string;
        host_id: string;
        status: string;
        game_id: string;
        started: boolean;
      }>(
        'select id, host_id, status, game_id, starts_at <= now() as started from lfg_sessions where id = $1 for update',
        [uuid(c.req.param('id'))],
      );
      if (!s) throw notFound();
      if (s.host_id !== user.id) throw forbidden();
      if (s.status === 'closed' || s.status === 'completed') throw new ApiError(409, 'session_closed');
      const players = (
        await db.q<{ user_id: string }>(
          `select user_id from lfg_applications where session_id = $1 and status = 'accepted' order by user_id`,
          [s.id],
        )
      ).map((r) => r.user_id);
      if (completed && (!s.started || !players.length)) throw new ApiError(409, 'not_started');
      await db.q('update lfg_sessions set status = $2 where id = $1', [
        s.id,
        completed ? 'completed' : 'closed',
      ]);
      if (!completed) return [];
      const all = [s.host_id, ...players].sort();
      for (const u of all) await award(db, c.env, u, 'lfg_completed', s.id, { gameId: s.game_id });
      return all;
    });
    for (const u of team) celebrateSoon(c, u);
    return c.json({ ok: true });
  });

  // ───────────── Eventos
  app.get('/api/events', async (c) => {
    const user = c.get('user');
    return c.json({
      events: await c.get('db').q(
        `select e.*, c.slug as community_slug, c.name as community, ${USER_CARD('u')} as host,
                exists (select 1 from event_participants p where p.event_id = e.id and p.user_id = $1) as joined
           from events e join users u on u.id = e.host_id left join communities c on c.id = e.community_id
          where e.canceled_at is null and e.ends_at > now() and ($2::text is null or e.game_id = $2) and ($3::text is null or c.slug = $3)
            and (c.id is null or (c.deleted_at is null and (c.visibility = 'public' or exists (select 1 from memberships m where m.community_id = c.id and m.user_id = $1 and m.status = 'active'))))
          order by e.starts_at limit 200`,
        [user?.id ?? null, c.req.query('game') || null, c.req.query('community') || null],
      ),
    });
  });
  app.post('/api/events', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.event);
    const media = p.kind === 'watch_party' ? parseMedia(p.media ?? '') : null;
    if (p.kind === 'watch_party' && !media) throw new ApiError(422, 'media_invalid');
    for (const d of p.dates) {
      const [s, e] = [Date.parse(d.startsAt), Date.parse(d.endsAt)];
      // Folga de 5 min no início: "começar agora" e relógios um pouco fora.
      if (s < Date.now() - 300_000 || e <= s || e - s > 14 * 864e5 || s > Date.now() + 365 * 864e5)
        throw new ApiError(422, 'invalid_date');
    }
    const ids = await c.get('db').tx(async (db) => {
      let game = p.gameId ?? null;
      if (p.communityId) {
        const a = await communityAccess(db, { id: p.communityId }, user);
        mustCan(a, 'manage_events');
        game ??= a.community.game_id;
      }
      if (game && !(await db.one('select 1 as ok from games where id = $1 and active', [game])))
        throw new ApiError(422, 'invalid_input');
      const open = await db.one<{ n: number }>(
        'select count(*) as n from events where host_id = $1 and canceled_at is null and ends_at > now()',
        [user.id],
      );
      if ((open?.n ?? 0) + p.dates.length > 30) throw new ApiError(409, 'limit_reached');
      const ids: string[] = [];
      for (const d of p.dates) {
        const row = await db.one<{ id: string }>(
          `insert into events (community_id, game_id, host_id, kind, title, description, starts_at, ends_at, capacity, participant_count) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,1) returning id`,
          [
            p.communityId ?? null,
            game,
            user.id,
            p.kind,
            p.title,
            p.description,
            d.startsAt,
            d.endsAt,
            p.capacity ?? null,
          ],
        );
        const id = row?.id ?? '';
        await db.q('insert into event_participants (event_id, user_id) values ($1,$2)', [id, user.id]);
        if (media) {
          await db.q(
            'insert into watch_parties (event_id, provider, media_id, synced) values ($1,$2,$3,$4)',
            [id, media.provider, media.id, media.synced],
          );
          await db.q(`insert into conversations (kind, event_id, name) values ('event',$1,$2)`, [
            id,
            p.title.slice(0, 60),
          ]);
        }
        ids.push(id);
      }
      if (p.cover) await setCover(db, user, ids, p.cover);
      return ids;
    });
    after(c, () => Promise.all(ids.map((id, i) => scheduleReminder(c.env, id, p.dates[i]?.startsAt ?? ''))));
    return c.json({ id: ids[0], ids }, 201);
  });

  // Editar: mesmas regras de criar. Mudou o horário, os confirmados são avisados e o lembrete é remarcado.
  app.patch('/api/events/:id', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.eventEdit);
    const id = uuid(c.req.param('id'));
    const moved = await c.get('db').tx(async (db) => {
      const e = await db.one<{
        community_id: string | null;
        host_id: string;
        title: string;
        starts_at: Date;
        ends_at: Date;
        participant_count: number;
        cover: string | null;
        over: boolean;
      }>(
        `select community_id, host_id, title, starts_at, ends_at, participant_count, cover,
                (canceled_at is not null or ends_at < now()) as over from events where id = $1 for update`,
        [id],
      );
      if (!e) throw notFound();
      if (e.host_id !== user.id) {
        if (!e.community_id) throw forbidden();
        mustCan(await communityAccess(db, { id: e.community_id }, user), 'manage_events');
      }
      if (e.over) throw new ApiError(409, 'event_over');
      const start = p.startsAt ? new Date(p.startsAt) : e.starts_at;
      const end = p.endsAt ? new Date(p.endsAt) : e.ends_at;
      const changed = start.getTime() !== e.starts_at.getTime();
      if (
        end <= start ||
        end.getTime() < Date.now() ||
        end.getTime() - start.getTime() > 14 * 864e5 ||
        (changed && (start.getTime() < Date.now() - 300_000 || start.getTime() > Date.now() + 365 * 864e5))
      )
        throw new ApiError(422, 'invalid_date');
      if (p.capacity && p.capacity < e.participant_count) throw new ApiError(409, 'capacity_low');
      await db.q(
        `update events set title = coalesce($2, title), description = coalesce($3, description), starts_at = $4, ends_at = $5,
                capacity = case when $6 then $7 else capacity end where id = $1`,
        [id, p.title, p.description, start, end, p.capacity !== undefined, p.capacity ?? null],
      );
      if (p.cover !== undefined && p.cover !== e.cover) {
        // A imagem solta só some se nenhuma outra data da série a usa.
        await db.q('update events set cover = null where id = $1', [id]);
        if (e.cover)
          await db.q(
            `update images i set event_id = (select id from events where cover = i.id order by starts_at limit 1) where id = $1`,
            [e.cover],
          );
        if (p.cover) await setCover(db, user, [id], p.cover);
      }
      if (changed) {
        const title = p.title ?? e.title;
        await db.q(`delete from notifications where dedupe_key = 'remind:' || $1`, [id]);
        await tell(c, db, user, id, { title, moved: true }, `event-move:${id}:${start.getTime()}`);
      }
      if (e.community_id) await audit(db, user, 'event.edit', id, { communityId: e.community_id });
      return changed ? start : null;
    });
    if (moved) after(c, () => scheduleReminder(c.env, id, moved));
    return c.json({ ok: true });
  });

  /** Quem controla a sala: o anfitrião ou quem ele escolheu, enquanto estiver confirmado. Devolve também a conversa, por onde o estado é distribuído. */
  const control = async (db: Db, id: string, user: User, by: 'driver' | 'host' | 'both' = 'driver') => {
    const e = await db.one<{
      host_id: string;
      driver: string;
      over: boolean;
      synced: boolean;
      room: string;
    }>(
      `select e.host_id, ${DRIVER} as driver, (e.canceled_at is not null or e.ends_at < now()) as over, w.synced, v.id as room
         from events e join watch_parties w on w.event_id = e.id join conversations v on v.event_id = e.id
        where e.id = $1 for update of w`,
      [uuid(id)],
    );
    if (!e) throw notFound();
    const may = { driver: [e.driver], host: [e.host_id], both: [e.driver, e.host_id] }[by];
    if (!may.includes(user.id)) throw forbidden();
    if (e.over) throw new ApiError(409, 'event_over');
    return e;
  };
  app.put('/api/events/:id/playback', async (c) => {
    const user = await writer(c);
    const p = await body(c, z.object({ playing: z.boolean(), position: z.number().min(0).max(172_800) }));
    const id = c.req.param('id');
    const room = await c.get('db').tx(async (db) => {
      const e = await control(db, id, user);
      if (!e.synced) throw new ApiError(409, 'not_synced');
      await db.q(
        'update watch_parties set playing = $2, position_seconds = $3, changed_at = now() where event_id = $1',
        [id, p.playing, p.position],
      );
      return e.room;
    });
    after(c, () => broadcast(c, room, { t: 'playback', playing: p.playing, position: p.position }));
    return c.json({ ok: true });
  });
  // Passar o controle: o anfitrião escolhe um confirmado ou retoma; quem recebeu só pode devolver.
  app.put('/api/events/:id/controller', async (c) => {
    const user = await writer(c);
    const { userId } = await body(c, z.object({ userId: z.uuid().nullable() }));
    const id = c.req.param('id');
    const room = await c.get('db').tx(async (db) => {
      const e = await control(db, id, user, 'both');
      if (e.host_id !== user.id && userId) throw forbidden();
      const next = userId === e.host_id ? null : userId;
      if (
        next &&
        !(await db.one('select 1 as ok from event_participants where event_id = $1 and user_id = $2', [
          id,
          next,
        ]))
      )
        throw notFound();
      await db.q('update watch_parties set controller_id = $2 where event_id = $1', [id, next]);
      return e.room;
    });
    after(c, () => broadcast(c, room, { t: 'media' }));
    return c.json({ ok: true });
  });
  app.put('/api/events/:id/media', async (c) => {
    const user = await writer(c);
    const media = parseMedia((await body(c, z.object({ url: z.string().max(300) }))).url);
    if (!media) throw new ApiError(422, 'media_invalid');
    const id = c.req.param('id');
    const room = await c.get('db').tx(async (db) => {
      const e = await control(db, id, user, 'host');
      await db.q(
        `update watch_parties set provider = $2, media_id = $3, synced = $4, playing = false, position_seconds = 0, changed_at = now() where event_id = $1`,
        [id, media.provider, media.id, media.synced],
      );
      return e.room;
    });
    after(c, () => broadcast(c, room, { t: 'media' }));
    return c.json({ ok: true });
  });
  // Convite: só para amigos, uma vez por evento, e só se a pessoa puder ver o evento.
  app.post('/api/events/:id/invite', async (c) => {
    const user = await publisher(c);
    const { userId } = await body(c, z.object({ userId: z.uuid() }));
    const id = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      const e = await db.one<{ community_id: string | null; title: string; watch: boolean }>(
        `select community_id, title, kind = 'watch_party' as watch from events where id = $1 and canceled_at is null and ends_at > now()`,
        [id],
      );
      if (!e) throw notFound();
      if (!(await areFriends(db, user.id, userId))) throw forbidden();
      if (e.community_id)
        for (const who of [user, { ...user, id: userId, staff_role: null }])
          mustRead(await communityAccess(db, { id: e.community_id }, who), who);
      await notify(
        c,
        db,
        userId,
        'event',
        user.id,
        `/events/${id}`,
        { title: e.title, invited: true },
        `event-invite:${id}:${user.id}`,
      );
    });
    return c.json({ ok: true });
  });
  app.get('/api/events/:id/calendar.ics', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const e = await db.one<{
      id: string;
      community_id: string | null;
      title: string;
      description: string;
      starts_at: Date;
      ends_at: Date;
      canceled_at: Date | null;
    }>(
      'select id, community_id, title, description, starts_at, ends_at, canceled_at from events where id = $1',
      [uuid(c.req.param('id'))],
    );
    if (!e) throw notFound();
    if (e.community_id) mustRead(await communityAccess(db, { id: e.community_id }, user), user);
    return c.body(calendarFile(e, c.env.APP_ORIGIN), 200, {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="evento.ics"',
    });
  });

  app.get('/api/events/:id', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const e = await db.one<{ community_id: string | null; host_id: string }>(
      `select e.*, ${USER_CARD('u')} as host, exists (select 1 from event_participants p where p.event_id = e.id and p.user_id = $2) as joined
         from events e join users u on u.id = e.host_id where e.id = $1`,
      [uuid(c.req.param('id')), user?.id ?? null],
    );
    if (!e) throw notFound();
    const a = e.community_id ? await communityAccess(db, { id: e.community_id }, user) : null;
    if (a) mustRead(a, user);
    // `age` evita depender do relógio de cada aparelho para saber em que ponto o vídeo está.
    const watch = await db.one(
      `select w.provider, w.media_id as id, w.synced, w.playing, w.position_seconds as position,
              extract(epoch from now() - w.changed_at)::real as age, v.id as room, ${DRIVER} as driver
         from watch_parties w join conversations v on v.event_id = w.event_id join events e on e.id = w.event_id where w.event_id = $1`,
      [c.req.param('id')],
    );
    return c.json({
      event: { ...e, community: a?.community.name, community_slug: a?.community.slug },
      canManage: e.host_id === user?.id || (a?.can('manage_events') ?? false),
      watch: watch ?? null,
      participants: user
        ? (
            await db.q<{ card: object }>(
              `select ${USER_CARD('u')} as card from event_participants p join users u on u.id = p.user_id where p.event_id = $1 order by p.joined_at limit 100`,
              [c.req.param('id')],
            )
          ).map((r) => r.card)
        : [],
    });
  });
  app.put('/api/events/:id/join', async (c) => {
    const user = await writer(c);
    const joined = await c.get('db').tx(async (db) => {
      const e = await db.one<{
        id: string;
        community_id: string | null;
        game_id: string | null;
        capacity: number | null;
        participant_count: number;
        host_id: string;
        over: boolean;
      }>(
        'select id, community_id, game_id, capacity, participant_count, host_id, (canceled_at is not null or ends_at < now()) as over from events where id = $1 for update',
        [uuid(c.req.param('id'))],
      );
      if (!e) throw notFound();
      if (e.community_id) mustRead(await communityAccess(db, { id: e.community_id }, user), user);
      if (e.over) throw new ApiError(409, 'event_over');
      const gone = await db.one(
        'delete from event_participants where event_id = $1 and user_id = $2 returning 1 as ok',
        [e.id, user.id],
      );
      if (!gone) {
        if (e.capacity && e.participant_count >= e.capacity) throw new ApiError(409, 'full');
        await db.q('insert into event_participants (event_id, user_id) values ($1,$2)', [e.id, user.id]);
        if (e.host_id !== user.id)
          await award(db, c.env, user.id, 'event_joined', e.id, {
            gameId: e.game_id,
            communityId: e.community_id,
          });
      }
      await db.q('update events set participant_count = participant_count + $2 where id = $1', [
        e.id,
        gone ? -1 : 1,
      ]);
      if (gone && e.host_id !== user.id) {
        const room = await db.one<{ id: string }>('select id from conversations where event_id = $1', [e.id]);
        const drove = await db.one(
          'update watch_parties set controller_id = null where event_id = $1 and controller_id = $2 returning 1 as ok',
          [e.id, user.id],
        );
        if (room)
          after(c, async () => {
            await c.env.ROOMS?.getByName(room.id).kick(user.id);
            if (drove) await broadcast(c, room.id, { t: 'media' });
          });
      }
      return !gone;
    });
    celebrateSoon(c, user.id);
    return c.json({ joined });
  });
  app.delete('/api/events/:id', async (c) => {
    const user = await writer(c);
    await c.get('db').tx(async (db) => {
      const e = await db.one<{ id: string; community_id: string | null; host_id: string; title: string }>(
        'select id, community_id, host_id, title from events where id = $1 and canceled_at is null',
        [uuid(c.req.param('id'))],
      );
      if (!e) throw notFound();
      if (e.host_id !== user.id) {
        if (!e.community_id) throw forbidden();
        mustCan(await communityAccess(db, { id: e.community_id }, user), 'manage_events');
      }
      await db.q('update events set canceled_at = now() where id = $1', [e.id]);
      await tell(c, db, user, e.id, { title: e.title, canceled: true }, `event-cancel:${e.id}`);
      if (e.community_id) await audit(db, user, 'event.cancel', e.id, { communityId: e.community_id });
    });
    return c.json({ ok: true });
  });
}
