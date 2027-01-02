import { input, type Owner } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  areFriends,
  blockedBetween,
  broadcast,
  celebrateSoon,
  conversationAccess,
  mentioned,
  mustCan,
  notify,
  push,
} from '../access';
import type { Db } from '../db';
import { mustOwnEmotes, ownerOf } from '../emotes';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  IN_MY_LANGUAGE,
  int,
  me,
  NAMES_ME,
  notFound,
  USER_CARD,
  uuid,
  writer,
  type App,
} from '../http';
import { award } from '../xp';
import { attach, IMAGES_OF } from './images';
import { handOver } from './teams';

const MESSAGE = `select m.id, m.conversation_id, m.client_id, case when m.deleted_at is null then m.body else '' end as body, m.deleted_at is not null as deleted,
    m.reply_to, m.thread_id, (select count(*) from messages x where x.thread_id = m.id and x.deleted_at is null)::int as replies, m.pinned, m.lang, m.created_at, m.edited_at, ${USER_CARD('u')} as author,
    case when m.deleted_at is null then ${IMAGES_OF('message', 'm.id')} else '[]' end as images,
    case when m.deleted_at is null then m.gif end as gif,
    (select coalesce(json_agg(json_build_object('emoji', emoji, 'users', users)), '[]') from
      (select emoji, array_agg(user_id) as users from reactions where target_type = 'message' and target_id = m.id group by emoji) r) as reactions,
    (select json_build_object('body', case when p.deleted_at is not null then '' when p.body = '' and p.gif is not null then 'GIF' else left(p.body, 120) end, 'name', pu.display_name, 'by', p.author_id)
       from messages p join users pu on pu.id = p.author_id where p.id = m.reply_to) as parent
  from messages m join users u on u.id = m.author_id`;

async function canDm(db: Db, from: string, to: string) {
  const u = await db.one<{ dm_policy: string }>(
    `select dm_policy from users where id = $1 and iss <> 'deleted'`,
    [to],
  );
  if (!u) throw notFound();
  if (await blockedBetween(db, from, to)) throw forbidden('blocked');
  if (u.dm_policy === 'nobody' || (u.dm_policy === 'friends' && !(await areFriends(db, from, to))))
    throw forbidden('dm_closed');
}

export function chatRoutes(app: Hono<App>) {
  // Central de Chat: diretas, grupos e canais numa consulta só. Salas de vídeo e de evento ficam na própria sala.
  app.get('/api/conversations', async (c) => {
    const user = me(c);
    const db = c.get('db');
    return c.json({
      conversations: await db.q(
        `select c.id, c.kind, c.name, c.last_message_at, (select t.id from teams t where t.conversation_id = c.id) as team,
           (select coalesce(json_agg(${USER_CARD('u')} order by o.joined_at), '[]') from conversation_members o join users u on u.id = o.user_id
             where o.conversation_id = c.id and o.user_id <> $1) as others,
           (select case when gif is not null and body = '' then 'GIF' else left(body, 90) end from messages where conversation_id = c.id and deleted_at is null order by id desc limit 1) as preview,
           (select count(*) from messages x where x.conversation_id = c.id and x.author_id <> $1 and x.deleted_at is null and x.id > coalesce(rs.last_read_id, 0)) as unread
         from conversation_members cm join conversations c on c.id = cm.conversation_id
         left join read_states rs on rs.conversation_id = c.id and rs.user_id = $1
         where cm.user_id = $1 and c.kind in ('dm','group') and c.deleted_at is null order by c.last_message_at desc nulls last limit 100`,
        [user.id],
      ),
      // Não lidas do canal contam a partir da entrada na comunidade, até 99: canal cheio não pode pesar no banco.
      channels: await db.q(
        `select v.id, v.name, v.last_message_at, c.slug, c.name as community, c.game_id,
                (select count(*) from (select 1 from messages x where x.conversation_id = v.id and x.id > coalesce(rs.last_read_id, 0)
                   and x.author_id <> $1 and x.deleted_at is null and (rs.last_read_id is not null or x.created_at > m.joined_at)
                   and (${IN_MY_LANGUAGE('x.lang', 'x.author_id')} or ${NAMES_ME('x.body')}) limit 99) n) as unread
           from memberships m join communities c on c.id = m.community_id and c.deleted_at is null
           join conversations v on v.community_id = c.id and v.deleted_at is null
           left join read_states rs on rs.conversation_id = v.id and rs.user_id = $1
          where m.user_id = $1 and m.status = 'active' order by c.name, c.id, v.position, v.created_at limit 200`,
        [user.id],
      ),
    });
  });

  app.post('/api/conversations', async (c) => {
    const user = await publisher(c);
    const p = await body(
      c,
      z.object({
        userIds: z.array(z.uuid()).min(1).max(9),
        name: z.string().trim().min(1).max(60).optional(),
      }),
    );
    const others = [...new Set(p.userIds)].filter((id) => id !== user.id);
    if (!others.length) throw new ApiError(422, 'invalid_input');
    const id = await c.get('db').tx(async (db) => {
      for (const o of others) await canDm(db, user.id, o);
      const dm = others.length === 1 && !p.name;
      const key = dm ? [user.id, others[0]].sort().join(':') : null;
      const made = await db.one<{ id: string }>(
        'insert into conversations (kind, name, dm_key) values ($1,$2,$3) on conflict (dm_key) do nothing returning id',
        [dm ? 'dm' : 'group', p.name ?? null, key],
      );
      if (!made)
        return (await db.one<{ id: string }>('select id from conversations where dm_key = $1', [key]))?.id;
      for (const u of [user.id, ...others])
        await db.q('insert into conversation_members (conversation_id, user_id) values ($1,$2)', [
          made.id,
          u,
        ]);
      return made.id;
    });
    return c.json({ id }, 201);
  });

  // Grupos: qualquer participante chama gente nova (respeitando bloqueios e quem aceita mensagens) e qualquer um sai.
  app.post('/api/conversations/:id/members', async (c) => {
    const user = await publisher(c);
    const { userId } = await body(c, z.object({ userId: z.uuid() }));
    const id = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      const { conv } = await conversationAccess(db, id, user);
      if (conv.kind !== 'group') throw notFound();
      // Numa equipe, a pessoa precisa aceitar o convite.
      if (await db.one('select 1 as ok from teams where conversation_id = $1', [id]))
        throw new ApiError(409, 'team_invite');
      await db.one('select 1 as ok from conversations where id = $1 for update', [id]);
      const n = await db.one<{ n: number }>(
        'select count(*) as n from conversation_members where conversation_id = $1',
        [id],
      );
      if ((n?.n ?? 0) >= 10) throw new ApiError(409, 'limit_reached');
      await canDm(db, user.id, userId);
      await db.q(
        'insert into conversation_members (conversation_id, user_id) values ($1,$2) on conflict do nothing',
        [id, userId],
      );
      await notify(
        c,
        db,
        userId,
        'message',
        user.id,
        `/chat/${id}`,
        { title: conv.name, group: true },
        `group:${id}`,
      );
    });
    return c.json({ ok: true });
  });
  app.delete('/api/conversations/:id/members/me', async (c) => {
    const user = me(c);
    const conv = await c.get('db').tx(async (db) => {
      const { conv } = await conversationAccess(db, uuid(c.req.param('id')), user);
      if (conv.kind !== 'group') throw notFound();
      await handOver(db, conv.id, user.id);
      await db.q('delete from conversation_members where conversation_id = $1 and user_id = $2', [
        conv.id,
        user.id,
      ]);
      return conv;
    });
    after(c, async () => c.env.ROOMS?.getByName(conv.id).kick(user.id));
    return c.json({ ok: true });
  });

  app.get('/api/conversations/:id/messages', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const { conv, access, moderator, closed } = await conversationAccess(db, uuid(c.req.param('id')), user);
    const before = Number(c.req.query('before')) || null;
    const since = Number(c.req.query('after')) || null;
    const q = (c.req.query('q') ?? '')
      .trim()
      .slice(0, 60)
      .replace(/[\\%_]/g, '\\$&');
    // `after` recupera o que chegou durante uma queda de conexão; `before` pagina o histórico.
    const rows = await db.q<{ id: number }>(
      `${MESSAGE} where m.conversation_id = $1 and ($2::bigint is null or m.id < $2) and ($3::bigint is null or m.id > $3)
         and ($5 = '' or (m.deleted_at is null and m.body ilike '%' || $5 || '%')) and (not $6 or m.pinned)
         and not exists (select 1 from blocks b where b.blocker_id = $4 and b.blocked_id = m.author_id)
         and ($7::bigint is null or m.id = $7 or m.thread_id = $7)
         -- Direta, grupo e equipe nunca são filtrados: ali cada um escolheu com quem fala.
         and ($8 or m.id = $7 or ${IN_MY_LANGUAGE('m.lang', 'm.author_id', '$4')} or ${NAMES_ME('m.body', '$4')}
              or m.reply_to in (select id from messages where conversation_id = $1 and author_id = $4))
       order by m.id ${since ? 'asc' : 'desc'} limit 51`,
      [
        conv.id,
        before,
        since,
        user.id,
        q,
        c.req.query('pinned') === '1',
        Number(c.req.query('thread')) || null,
        conv.kind === 'dm' || conv.kind === 'group',
      ],
    );
    const page = rows.slice(0, 50);
    if (!since) page.reverse();
    return c.json({
      conversation: {
        id: conv.id,
        kind: conv.kind,
        name: conv.name,
        communityName: access?.community.name ?? null,
        gameId: access?.community.game_id ?? null,
        team:
          conv.kind === 'group'
            ? ((await db.one<{ id: string }>('select id from teams where conversation_id = $1', [conv.id]))
                ?.id ?? null)
            : null,
        slowMode: conv.slow_mode_seconds,
        community: access?.community.slug ?? null,
        canSend: access ? access.can('reply') && !access.muted : !closed,
        canModerate: moderator,
        others: conv.community_id
          ? []
          : (
              await db.q<{ card: object }>(
                `select ${USER_CARD('u')} as card from conversation_members m join users u on u.id = m.user_id where m.conversation_id = $1 and u.id <> $2`,
                [conv.id, user.id],
              )
            ).map((r) => r.card),
      },
      messages: page,
      more: rows.length > 50,
    });
  });

  app.post('/api/conversations/:id/messages', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.message);
    const id = uuid(c.req.param('id'));
    const out = await c.get('db').tx(async (db) => {
      const { conv, access, moderator, closed } = await conversationAccess(db, id, user);
      if (access) mustCan(access, 'reply');
      if (closed) throw new ApiError(409, 'event_over');
      // Reenvio com o mesmo clientId devolve a mensagem já gravada (sem duplicar).
      const again = await db.one<{ id: number }>(
        'select id from messages where conversation_id = $1 and author_id = $2 and client_id = $3',
        [id, user.id, p.clientId],
      );
      if (again)
        return { message: await db.one(`${MESSAGE} where m.id = $1`, [again.id]), members: [], fresh: false };
      // Na sala de vídeo ninguém recebe aviso por mensagem: quem está nela já vê.
      const members = !['dm', 'group'].includes(conv.kind)
        ? []
        : (
            await db.q<{ user_id: string }>(
              'select user_id from conversation_members where conversation_id = $1 and user_id <> $2',
              [id, user.id],
            )
          ).map((m) => m.user_id);
      if (conv.kind === 'dm' && members[0]) await canDm(db, user.id, members[0]);
      if (
        conv.slow_mode_seconds > 0 &&
        !moderator &&
        (await db.one(
          `select 1 as ok from messages where conversation_id = $1 and author_id = $2 and created_at > now() - $3 * interval '1 second' limit 1`,
          [id, user.id, conv.slow_mode_seconds],
        ))
      )
        throw new ApiError(429, 'slow_mode');
      const parent = p.replyTo
        ? await db.one<{ id: number; thread_id: number | null; author_id: string }>(
            'select id, thread_id, author_id from messages where id = $1 and conversation_id = $2',
            [p.replyTo, id],
          )
        : undefined;
      if (p.replyTo && !parent) throw notFound();
      await mustOwnEmotes(db, user.id, p.body);
      const row = await db.one<{ id: number }>(
        `insert into messages (conversation_id, author_id, client_id, body, reply_to, thread_id, gif) values ($1,$2,$3,$4,$5,$6,$7)
         on conflict (conversation_id, author_id, client_id) do nothing returning id`,
        [
          id,
          user.id,
          p.clientId,
          p.body,
          parent?.id ?? null,
          parent ? (parent.thread_id ?? parent.id) : null,
          p.gif ? JSON.stringify(p.gif) : null,
        ],
      );
      if (!row) throw new ApiError(409, 'retry');
      await attach(db, user, p.images, 'message', row.id);
      await db.q('update conversations set last_message_at = now() where id = $1', [id]);
      const link = access ? `/c/${access.community.slug}/chat/${id}` : `/chat/${id}`;
      if (access) {
        const named = await mentioned(db, p.body, access.community.id);
        for (const m of named) await notify(c, db, m, 'mention', user.id, link, { channel: conv.name });
        // Quem foi respondido só recebe se ainda participa; um aviso por conversa a cada 10 minutos.
        if (
          parent &&
          !named.includes(parent.author_id) &&
          (await db.one(
            `select 1 as ok from memberships where community_id = $1 and user_id = $2 and status = 'active'`,
            [access.community.id, parent.author_id],
          ))
        )
          await notify(
            c,
            db,
            parent.author_id,
            'reply',
            user.id,
            link,
            { title: `#${conv.name}` },
            `thread:${parent.thread_id ?? parent.id}:${Math.floor(Date.now() / 600_000)}`,
          );
        if (p.body.length >= 10)
          await award(db, c.env, user.id, 'chat_active', new Date().toISOString().slice(0, 10), {
            gameId: access.community.game_id,
            communityId: access.community.id,
          });
      } else
        for (const m of members)
          await notify(
            c,
            db,
            m,
            'message',
            user.id,
            link,
            {},
            `dm:${id}:${Math.floor(Date.now() / 600_000)}`,
          );
      return { message: await db.one(`${MESSAGE} where m.id = $1`, [row.id]), members, fresh: true };
    });
    // Transação já confirmada: só agora a mensagem é distribuída e o cliente recebe sucesso.
    if (out.fresh) {
      after(c, () => broadcast(c, id, { t: 'message', message: out.message }));
      for (const m of out.members) after(c, () => push(c, m, { t: 'dm', id }));
      celebrateSoon(c, user.id);
    }
    return c.json({ message: out.message }, out.fresh ? 201 : 200);
  });

  app.patch('/api/messages/:id', async (c) => {
    const user = await writer(c);
    const p = await body(
      c,
      z.object({ body: z.string().trim().min(1).max(4000), pinned: z.boolean() }).partial(),
    );
    const msg = await c.get('db').tx(async (db) => {
      const m = await db.one<{ id: number; conversation_id: string; author_id: string; body: string }>(
        'select id, conversation_id, author_id, body from messages where id = $1 and deleted_at is null',
        [int(c.req.param('id'))],
      );
      if (!m) throw notFound();
      const { conv, access, moderator } = await conversationAccess(db, m.conversation_id, user);
      if (p.body !== undefined) {
        if (m.author_id !== user.id) throw forbidden();
        if (access) mustCan(access, 'reply');
        await mustOwnEmotes(db, user.id, p.body, m.body);
        await db.q(`insert into edit_history (target_type, target_id, previous) values ('message',$1,$2)`, [
          m.id,
          m.body,
        ]);
        await db.q('update messages set body = $2, edited_at = now() where id = $1', [m.id, p.body]);
      }
      if (p.pinned !== undefined) {
        if (access) mustCan(access, 'moderate');
        else if (conv.kind === 'event' && !moderator) throw forbidden();
        await db.q('update messages set pinned = $2 where id = $1', [m.id, p.pinned]);
      }
      return db.one<{ conversation_id: string }>(`${MESSAGE} where m.id = $1`, [m.id]);
    });
    after(c, () => broadcast(c, msg?.conversation_id ?? '', { t: 'update', message: msg }));
    return c.json({ message: msg });
  });
  app.delete('/api/messages/:id', async (c) => {
    const user = await writer(c);
    const m = await c.get('db').tx(async (db) => {
      const m = await db.one<{ id: number; conversation_id: string; author_id: string }>(
        'select id, conversation_id, author_id from messages where id = $1 and deleted_at is null',
        [int(c.req.param('id'))],
      );
      if (!m) throw notFound();
      const { access, moderator } = await conversationAccess(db, m.conversation_id, user);
      if (m.author_id !== user.id && !moderator) {
        if (access) mustCan(access, 'moderate');
        throw forbidden();
      }
      await db.q('update messages set deleted_at = now() where id = $1', [m.id]);
      return m;
    });
    after(c, () => broadcast(c, m.conversation_id, { t: 'delete', id: m.id }));
    return c.json({ ok: true });
  });
  app.put('/api/conversations/:id/read', async (c) => {
    const user = me(c);
    const { lastId } = await body(c, z.object({ lastId: z.number().int().positive() }));
    const db = c.get('db');
    const { conv } = await conversationAccess(db, uuid(c.req.param('id')), user);
    await db.q(
      `insert into read_states values ($1,$2,$3) on conflict (user_id, conversation_id) do update set last_read_id = greatest(read_states.last_read_id, excluded.last_read_id)`,
      [user.id, conv.id, lastId],
    );
    // Quem leu a conversa já viu o que o aviso anunciava. `/messages/` é o endereço dos avisos da versão 1.
    await db.q(
      `update notifications set read_at = now() where user_id = $1 and read_at is null and category in ('message','mention','reply')
         and (link in ('/chat/' || $2, '/messages/' || $2) or link like '/c/%/chat/' || $2)`,
      [user.id, conv.id],
    );
    return c.json({ ok: true });
  });

  // ───────────── WebSockets: autenticados pelo cookie, com checagem de Origin (contra sequestro entre sites)
  const upgrade = (c: Parameters<typeof me>[0], owner: Owner = { level: 1, pass: false }) => {
    if (c.req.header('upgrade') !== 'websocket') throw new ApiError(426, 'upgrade_required');
    if (c.req.header('origin') !== c.env.APP_ORIGIN) throw forbidden('origin');
    const user = me(c);
    return {
      user,
      req: new Request('https://do/', {
        headers: {
          upgrade: 'websocket',
          'x-lobby-user': user.id,
          'x-lobby-name': encodeURIComponent(user.display_name),
          'x-lobby-level': String(owner.level),
          'x-lobby-pass': owner.pass ? '1' : '0',
          'x-lobby-presence': user.presence,
          'x-lobby-hidden': user.is_private ? '1' : '0',
        },
      }),
    };
  };
  // Só recebe avisos próprios: suspenso também entra, para saber do recurso na hora.
  app.get('/ws/me', (c) => {
    const { user, req } = upgrade(c);
    if (!c.env.HUBS) throw new ApiError(503, 'realtime_unavailable');
    return c.env.HUBS.getByName(user.id).fetch(req);
  });
  app.get('/ws/rooms/:id', async (c) => {
    const { user } = upgrade(c);
    if (user.suspended_until && user.suspended_until > new Date()) throw forbidden('suspended');
    const db = c.get('db');
    const { conv } = await conversationAccess(db, uuid(c.req.param('id')), user);
    const { req } = upgrade(c, await ownerOf(db, user.id));
    if (!c.env.ROOMS) throw new ApiError(503, 'realtime_unavailable');
    await c.env.HUBS?.getByName(user.id).entered(conv.id);
    return c.env.ROOMS.getByName(conv.id).fetch(req);
  });
}
