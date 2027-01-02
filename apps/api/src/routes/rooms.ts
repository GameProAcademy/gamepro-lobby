import { input, parseMedia, ROOM } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import { areFriends, blockedBetween, broadcast, notify, ROOM_OVER } from '../access';
import type { Db } from '../db';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  notFound,
  IN_MY_LANGUAGE,
  USER_CARD,
  uuid,
  writer,
  type App,
  type Ctx,
  type User,
} from '../http';
import { READABLE } from './forum';

/** Quem dirige o vídeo agora. Saiu da sala, o controle volta sozinho ao anfitrião. */
const DRIVER = {
  events: `coalesce((select p.user_id from event_participants p where p.event_id = w.event_id and p.user_id = w.controller_id), e.host_id)`,
  rooms: `coalesce((select m.user_id from conversation_members m where m.conversation_id = v.id and m.user_id = w.controller_id), w.host_id)`,
};
type Base = keyof typeof DRIVER;
const FROM = {
  events: `watch_parties w join events e on e.id = w.event_id join conversations v on v.event_id = e.id where e.id = $1`,
  rooms: `watch_parties w join conversations v on v.room_id = w.id where w.id = $1 and w.host_id is not null`,
};
/** `age` evita depender do relógio de cada aparelho para saber em que ponto o vídeo está. */
export const watchState = (db: Db, base: Base, id: string) =>
  db.one(
    `select w.provider, w.media_id as id, w.synced, w.playing, w.position_seconds as position,
            extract(epoch from now() - w.changed_at)::real as age, v.id as room, ${DRIVER[base]} as driver from ${FROM[base]}`,
    [id],
  );

/** O anfitrião ou quem ele escolheu, enquanto estiver na sala. Devolve também a conversa, por onde o estado é distribuído. */
async function control(
  db: Db,
  base: Base,
  id: string,
  user: User,
  by: 'driver' | 'host' | 'both' = 'driver',
) {
  const over = base === 'events' ? '(e.canceled_at is not null or e.ends_at < now())' : ROOM_OVER('w');
  const s = await db.one<{
    party: string;
    host_id: string;
    driver: string;
    over: boolean;
    synced: boolean;
    room: string;
  }>(
    `select w.id as party, ${base === 'events' ? 'e' : 'w'}.host_id, ${DRIVER[base]} as driver, ${over} as over, w.synced, v.id as room
       from ${FROM[base]} for update of w`,
    [uuid(id)],
  );
  if (!s) throw notFound();
  const may = { driver: [s.driver], host: [s.host_id], both: [s.driver, s.host_id] }[by];
  if (!may.includes(user.id)) throw forbidden();
  if (s.over) throw new ApiError(409, 'event_over');
  return s;
}

/** 32 letras: cada byte sorteado cai em todas com a mesma chance. */
const code = () =>
  [...crypto.getRandomValues(new Uint8Array(12))]
    .map((b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b & 31])
    .join('');

interface RoomRow {
  id: string;
  title: string;
  visibility: string;
  invite_code: string;
  host_id: string;
  over: boolean;
  joined: boolean;
  room: string;
  people: number;
}
/** Privada: só quem está nela ou tem o código do convite. Para os demais, não existe. */
export async function roomFor(
  db: Db,
  id: string,
  user: User | null,
  invite: string | null,
): Promise<RoomRow> {
  const r = await db.one<RoomRow>(
    `select w.id, w.name as title, w.visibility, w.invite_code, w.host_id, w.game_id, w.created_at, ${ROOM_OVER('w')} as over, v.id as room, ${USER_CARD('u')} as host,
            exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = $2) as joined,
            (select count(*) from conversation_members m where m.conversation_id = v.id) as people
       from watch_parties w join conversations v on v.room_id = w.id join users u on u.id = w.host_id where w.id = $1`,
    [uuid(id), user?.id ?? null],
  );
  if (!r) throw notFound();
  if (user && !r.joined && (await blockedBetween(db, user.id, r.host_id))) throw notFound();
  if (r.visibility === 'private' && !r.joined && invite !== r.invite_code) throw notFound();
  return r;
}

/** Salas abertas agora: as independentes e as de eventos que já começaram. */
export async function listRooms(c: Ctx, db: Db, user: User | null, limit = 24) {
  const rows = await db.q<{ id: string; room: string }>(
    `select * from (
       select w.id, 'room' as kind, w.name as title, w.visibility, w.game_id, w.provider, w.synced, w.active_at as at, v.id as room, ${USER_CARD('u')} as host,
              (select count(*) from conversation_members m where m.conversation_id = v.id) as people,
              exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = $1) as joined
         from watch_parties w join conversations v on v.room_id = w.id join users u on u.id = w.host_id
        where not ${ROOM_OVER('w')} and (w.visibility = 'public' or exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = $1))
          and not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = w.host_id) or (b.blocker_id = w.host_id and b.blocked_id = $1))
          and (${IN_MY_LANGUAGE('w.lang', 'w.host_id')} or exists (select 1 from conversation_members m where m.conversation_id = v.id and m.user_id = $1))
       union all
       select e.id, 'event', e.title, 'public', e.game_id, w.provider, w.synced, e.starts_at, v.id, ${USER_CARD('u')}, e.participant_count,
              exists (select 1 from event_participants p where p.event_id = e.id and p.user_id = $1)
         from watch_parties w join events e on e.id = w.event_id join conversations v on v.event_id = e.id join users u on u.id = e.host_id
              left join communities c on c.id = e.community_id
        where e.canceled_at is null and e.starts_at < now() + interval '15 minutes' and e.ends_at > now() and (c.id is null or ${READABLE})
          and not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = e.host_id) or (b.blocker_id = e.host_id and b.blocked_id = $1))
          and (${IN_MY_LANGUAGE('e.lang', 'e.host_id')} or exists (select 1 from event_participants p where p.event_id = e.id and p.user_id = $1))
     ) r order by joined desc, at desc limit ${limit}`,
    [user?.id ?? null],
  );
  const live = await Promise.all(
    rows.map(async (r, i) => (i < 12 ? ((await c.env.ROOMS?.getByName(r.room).count()) ?? 0) : 0)),
  );
  return rows.map((r, i) => ({ ...r, room: undefined, live: live[i] ?? 0 }));
}

export function roomRoutes(app: Hono<App>) {
  for (const base of ['events', 'rooms'] as const) {
    app.put(`/api/${base}/:id/playback`, async (c) => {
      const user = await writer(c);
      const p = await body(c, z.object({ playing: z.boolean(), position: z.number().min(0).max(172_800) }));
      const id = c.req.param('id') ?? '';
      const room = await c.get('db').tx(async (db) => {
        const s = await control(db, base, id, user);
        if (!s.synced) throw new ApiError(409, 'not_synced');
        await db.q(
          'update watch_parties set playing = $2, position_seconds = $3, changed_at = now(), active_at = now() where id = $1',
          [s.party, p.playing, p.position],
        );
        return s.room;
      });
      after(c, () => broadcast(c, room, { t: 'playback', playing: p.playing, position: p.position }));
      return c.json({ ok: true });
    });
    // Passar o controle: o anfitrião escolhe alguém da sala ou retoma; quem recebeu só pode devolver.
    app.put(`/api/${base}/:id/controller`, async (c) => {
      const user = await writer(c);
      const { userId } = await body(c, z.object({ userId: z.uuid().nullable() }));
      const id = c.req.param('id') ?? '';
      const room = await c.get('db').tx(async (db) => {
        const s = await control(db, base, id, user, 'both');
        if (s.host_id !== user.id && userId) throw forbidden();
        const next = userId === s.host_id ? null : userId;
        const inside =
          base === 'events'
            ? 'select 1 as ok from event_participants where event_id = $1 and user_id = $2'
            : 'select 1 as ok from conversation_members where conversation_id = $1 and user_id = $2';
        if (next && !(await db.one(inside, [base === 'events' ? id : s.room, next]))) throw notFound();
        await db.q('update watch_parties set controller_id = $2 where id = $1', [s.party, next]);
        return s.room;
      });
      after(c, () => broadcast(c, room, { t: 'media' }));
      return c.json({ ok: true });
    });
    app.put(`/api/${base}/:id/media`, async (c) => {
      const user = await writer(c);
      const media = parseMedia((await body(c, z.object({ url: z.string().max(300) }))).url);
      if (!media) throw new ApiError(422, 'media_invalid');
      const id = c.req.param('id') ?? '';
      const room = await c.get('db').tx(async (db) => {
        const s = await control(db, base, id, user, 'host');
        await db.q(
          `update watch_parties set provider = $2, media_id = $3, synced = $4, playing = false, position_seconds = 0, changed_at = now(), active_at = now() where id = $1`,
          [s.party, media.provider, media.id, media.synced],
        );
        return s.room;
      });
      after(c, () => broadcast(c, room, { t: 'media' }));
      return c.json({ ok: true });
    });
  }

  app.get('/api/rooms', async (c) => c.json({ rooms: await listRooms(c, c.get('db'), c.get('user')) }));
  app.post('/api/rooms', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.room);
    const media = parseMedia(p.media);
    if (!media) throw new ApiError(422, 'media_invalid');
    const id = await c.get('db').tx(async (db) => {
      const open = await db.one<{ n: number }>(
        `select count(*) as n from watch_parties w where w.host_id = $1 and not ${ROOM_OVER('w')}`,
        [user.id],
      );
      if ((open?.n ?? 0) >= ROOM.open) throw new ApiError(409, 'limit_reached');
      if (p.gameId && !(await db.one('select 1 as ok from games where id = $1 and active', [p.gameId])))
        throw new ApiError(422, 'invalid_input');
      const w = await db.one<{ id: string }>(
        `insert into watch_parties (provider, media_id, synced, host_id, name, game_id, visibility, invite_code) values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`,
        [media.provider, media.id, media.synced, user.id, p.name, p.gameId ?? null, p.visibility, code()],
      );
      const v = await db.one<{ id: string }>(
        `insert into conversations (kind, room_id, name) values ('room',$1,$2) returning id`,
        [w?.id, p.name],
      );
      await db.q('insert into conversation_members (conversation_id, user_id) values ($1,$2)', [
        v?.id,
        user.id,
      ]);
      return w?.id;
    });
    return c.json({ id }, 201);
  });
  app.get('/api/rooms/:id', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const { invite_code, room, ...r } = await roomFor(
      db,
      c.req.param('id'),
      user,
      c.req.query('code') ?? null,
    );
    return c.json({
      // O código só aparece para quem já está dentro, para poder chamar mais gente.
      room: { ...r, code: r.joined ? invite_code : null },
      watch: await watchState(db, 'rooms', r.id),
      participants: r.joined
        ? (
            await db.q<{ card: object }>(
              `select ${USER_CARD('u')} as card from conversation_members m join users u on u.id = m.user_id where m.conversation_id = $1 order by m.joined_at limit 100`,
              [room],
            )
          ).map((x) => x.card)
        : [],
    });
  });
  app.post('/api/rooms/:id/join', async (c) => {
    const user = await writer(c);
    const { code: invite } = await body(c, z.object({ code: z.string().max(40).nullish() }));
    const room = await c.get('db').tx(async (db) => {
      const id = uuid(c.req.param('id'));
      await db.one('select 1 as ok from watch_parties where id = $1 for update', [id]);
      const r = await roomFor(db, id, user, invite ?? null);
      if (r.over) throw new ApiError(409, 'event_over');
      if (!r.joined && r.people >= ROOM.people) throw new ApiError(409, 'full');
      await db.q(
        'insert into conversation_members (conversation_id, user_id) values ($1,$2) on conflict do nothing',
        [r.room, user.id],
      );
      await db.q('update watch_parties set active_at = now() where id = $1', [id]);
      return r.room;
    });
    after(c, () => broadcast(c, room, { t: 'media' }));
    return c.json({ ok: true });
  });
  // Sair, ou o anfitrião encerrar para todos.
  app.post('/api/rooms/:id/leave', async (c) => {
    const user = await writer(c);
    const out = await c.get('db').tx(async (db) => {
      const r = await roomFor(db, c.req.param('id'), user, null);
      if (!r.joined) throw notFound();
      const host = r.host_id === user.id;
      if (host)
        await db.q('update watch_parties set closed_at = now(), playing = false where id = $1', [r.id]);
      else {
        await db.q('delete from conversation_members where conversation_id = $1 and user_id = $2', [
          r.room,
          user.id,
        ]);
        await db.q('update watch_parties set controller_id = null where id = $1 and controller_id = $2', [
          r.id,
          user.id,
        ]);
      }
      return { room: r.room, host };
    });
    if (!out.host) after(c, async () => c.env.ROOMS?.getByName(out.room).kick(user.id));
    after(c, () => broadcast(c, out.room, { t: 'media' }));
    return c.json({ ok: true });
  });
  app.post('/api/rooms/:id/invite', async (c) => {
    const user = await publisher(c);
    const { userId } = await body(c, z.object({ userId: z.uuid() }));
    await c.get('db').tx(async (db) => {
      const r = await roomFor(db, c.req.param('id'), user, null);
      if (!r.joined) throw forbidden();
      if (r.over) throw new ApiError(409, 'event_over');
      if (!(await areFriends(db, user.id, userId))) throw forbidden();
      const link = `/watch/room/${r.id}${r.visibility === 'private' ? `?code=${r.invite_code}` : ''}`;
      await notify(c, db, userId, 'watch', user.id, link, { title: r.title }, `room:${r.id}:${user.id}`);
    });
    return c.json({ ok: true });
  });
}
