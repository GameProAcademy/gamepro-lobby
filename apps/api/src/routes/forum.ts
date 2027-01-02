import { input, TOPIC_CATEGORIES } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import {
  audit,
  celebrateSoon,
  communityAccess,
  conversationAccess,
  broadcast,
  mentioned,
  mustCan,
  mustRead,
  notify,
} from '../access';
import type { Db } from '../db';
import { mustOwnEmotes } from '../emotes';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  IN_MY_LANGUAGE,
  int,
  NAMES_ME,
  notFound,
  USER_CARD,
  writer,
  type App,
  type User,
} from '../http';
import { award, reverse } from '../xp';
import { attach, IMAGES_OF } from './images';

/** Comunidades cujo conteúdo a pessoa pode ler ($1 = usuário). */
export const READABLE = `(c.deleted_at is null and (c.visibility = 'public' or exists
  (select 1 from memberships m where m.community_id = c.id and m.user_id = $1 and m.status = 'active')) and not exists
  (select 1 from memberships m where m.community_id = c.id and m.user_id = $1 and m.status = 'banned'))`;
export const NOT_BLOCKED = (author: string) =>
  `not exists (select 1 from blocks b where b.blocker_id = $1 and b.blocked_id = ${author})`;

interface Topic {
  id: number;
  community_id: string;
  author_id: string;
  game_id: string | null;
  title: string;
  body: string;
  locked: boolean;
}
async function topicAccess(db: Db, id: number, user: User | null) {
  const topic = await db.one<Topic>(
    `select id, community_id, author_id, game_id, title, body, locked from topics
      where id = $1 and deleted_at is null`,
    [id],
  );
  if (!topic) throw notFound();
  const access = await communityAccess(db, { id: topic.community_id }, user);
  mustRead(access, user);
  return { topic, access };
}

/** O mesmo registro serve à visão geral e à comunidade: muda só o filtro. */
export function listTopics(
  db: Db,
  user: User | null,
  f: {
    q?: string;
    sort?: string | null;
    game?: string | null;
    community?: string | null;
    category?: string | null;
    tag?: string | null;
    favorites?: boolean;
  },
  limit: number,
  offset = 0,
) {
  const order =
    f.sort === 'new'
      ? 't.id desc'
      : f.sort === 'top'
        ? 't.reaction_count + t.reply_count desc, t.id desc'
        : 't.last_activity_at desc, t.id desc';
  return db.q(
    `select t.id, t.title, left(t.body, 400) as excerpt, t.category, t.tags, t.game_id, t.pinned, t.locked, t.solution_id is not null as solved,
            t.reply_count, t.reaction_count, t.created_at, t.last_activity_at,
            (select i.id from images i where i.topic_id = t.id order by i.position limit 1) as image, c.slug, c.name as community, ${USER_CARD('u')} as author
       from topics t join communities c on c.id = t.community_id join users u on u.id = t.author_id
      where t.deleted_at is null and ${READABLE} and ${NOT_BLOCKED('t.author_id')}
        and ($2 = '' or t.search @@ find_words($2)) and ($3::text is null or t.game_id = $3)
        and ($4::text is null or c.slug = $4) and ($5::text is null or t.category = $5) and ($6::text is null or $6 = any(t.tags))
        and case when $7 then exists (select 1 from favorites f where f.topic_id = t.id and f.user_id = $1)
                 else ${IN_MY_LANGUAGE('t.lang', 't.author_id')} end
      order by ${f.community ? 't.pinned desc,' : ''} ${order} limit $8 offset $9`,
    [
      user?.id ?? null,
      f.q ?? '',
      f.game ?? null,
      f.community ?? null,
      TOPIC_CATEGORIES.find((k) => k === f.category) ?? null,
      f.tag ?? null,
      Boolean(f.favorites),
      limit,
      offset,
    ],
  );
}

export function forumRoutes(app: Hono<App>) {
  app.get('/api/topics', async (c) => {
    const page = Math.min(Math.max(Number(c.req.query('page')) || 1, 1), 50);
    const f = (k: string) => c.req.query(k) || null;
    const rows = await listTopics(
      c.get('db'),
      c.get('user'),
      {
        q: (c.req.query('q') ?? '').trim().slice(0, 100),
        sort: f('sort'),
        game: f('game'),
        community: f('community'),
        category: f('category'),
        tag: f('tag'),
        favorites: c.req.query('favorites') === '1',
      },
      21,
      (page - 1) * 20,
    );
    return c.json({ topics: rows.slice(0, 20), more: rows.length > 20 });
  });

  app.post('/api/topics', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.topic);
    const id = await c.get('db').tx(async (db) => {
      const a = await communityAccess(db, { id: p.communityId }, user);
      mustCan(a, 'publish');
      const dup = await db.one(
        `select 1 as ok from topics where author_id = $1 and deleted_at is null and created_at > now() - interval '1 day' and (title = $2 or created_at > now() - interval '20 seconds')`,
        [user.id, p.title],
      );
      if (dup) throw new ApiError(429, 'slow_down');
      await mustOwnEmotes(db, user.id, p.body);
      const t = await db.one<{ id: number }>(
        `insert into topics (community_id, author_id, game_id, category, title, body, tags) values ($1,$2,$3,$4,$5,$6,$7) returning id`,
        [a.community.id, user.id, a.community.game_id, p.category, p.title, p.body, [...new Set(p.tags)]],
      );
      const id = t?.id ?? 0;
      await attach(db, user, p.images, 'topic', id);
      if (p.poll) await db.q('insert into polls (topic_id, options) values ($1,$2)', [id, p.poll]);
      for (const m of await mentioned(db, p.body, a.community.id))
        await notify(c, db, m, 'mention', user.id, `/t/${id}`, { title: p.title }, `mention:t${id}`);
      if (p.body.length >= 40)
        await award(db, c.env, user.id, 'topic_created', String(id), {
          gameId: a.community.game_id,
          communityId: a.community.id,
        });
      return id;
    });
    celebrateSoon(c, user.id);
    return c.json({ id }, 201);
  });

  app.get('/api/topics/:id', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const { topic, access } = await topicAccess(db, int(c.req.param('id')), user);
    const cursor = Math.max(Number(c.req.query('after')) || 0, 0);
    const full = await db.one(
      `select t.id, t.title, t.body, t.category, t.tags, t.game_id, t.pinned, t.locked, t.solution_id, t.reply_count, t.created_at, t.edited_at,
              ${IMAGES_OF('topic', 't.id')} as images, ${USER_CARD('u')} as author, exists (select 1 from favorites f where f.topic_id = t.id and f.user_id = $2) as favorite
         from topics t join users u on u.id = t.author_id where t.id = $1`,
      [topic.id, user?.id ?? null],
    );
    const replies = await db.q<{ id: number }>(
      `select r.id, r.parent_id, case when r.deleted_at is null then r.body else '' end as body, r.deleted_at is not null as deleted,
              case when r.deleted_at is null then ${IMAGES_OF('reply', 'r.id')} else '[]' end as images,
              r.created_at, r.edited_at, ${USER_CARD('u')} as author
         from replies r join users u on u.id = r.author_id
        where r.topic_id = $2 and r.id > $3 and ${NOT_BLOCKED('r.author_id')}
          -- No próprio tópico, em resposta a mim ou me chamando: aparece em qualquer idioma.
          and ($4 or ${IN_MY_LANGUAGE('r.lang', 'r.author_id')} or ${NAMES_ME('r.body')}
               or r.parent_id in (select id from replies where topic_id = $2 and author_id = $1))
        order by r.id limit 51`,
      [user?.id ?? null, topic.id, cursor, topic.author_id === user?.id],
    );
    const reactions = await db.q(
      `select target_type, target_id, emoji, count(*) as n, coalesce(bool_or(user_id = $1), false) as mine from reactions
        where (target_type = 'topic' and target_id = $2) or (target_type = 'reply' and target_id = any($3)) group by 1,2,3`,
      [user?.id ?? null, topic.id, replies.map((r) => r.id)],
    );
    const poll = await db.one(
      `select options, (select coalesce(json_object_agg(option_index, n), '{}') from
         (select option_index, count(*) as n from poll_votes where topic_id = $1 group by 1) v) as votes,
         (select option_index from poll_votes where topic_id = $1 and user_id = $2) as mine from polls where topic_id = $1`,
      [topic.id, user?.id ?? null],
    );
    return c.json({
      topic: full,
      replies: replies.slice(0, 50),
      more: replies.length > 50,
      reactions,
      poll: poll ?? null,
      community: { slug: access.community.slug, name: access.community.name, status: access.status },
      can: {
        reply: access.can('reply') && !access.muted && (!topic.locked || access.can('moderate')),
        moderate: access.can('moderate'),
        own: user?.id === topic.author_id,
      },
    });
  });

  app.patch('/api/topics/:id', async (c) => {
    const user = await writer(c);
    const p = await body(
      c,
      z
        .object({
          title: input.topic.shape.title,
          body: input.topic.shape.body,
          pinned: z.boolean(),
          locked: z.boolean(),
        })
        .partial(),
    );
    await c.get('db').tx(async (db) => {
      const { topic, access } = await topicAccess(db, int(c.req.param('id')), user);
      if (p.title !== undefined || p.body !== undefined) {
        if (topic.author_id !== user.id) throw forbidden();
        mustCan(access, 'publish');
        await mustOwnEmotes(db, user.id, p.body ?? '', topic.body);
        await db.q(`insert into edit_history (target_type, target_id, previous) values ('topic',$1,$2)`, [
          topic.id,
          `${topic.title}\n\n${topic.body}`,
        ]);
        await db.q(
          'update topics set title = coalesce($2,title), body = coalesce($3,body), edited_at = now() where id = $1',
          [topic.id, p.title, p.body],
        );
      }
      if (p.pinned !== undefined || p.locked !== undefined) {
        mustCan(access, 'moderate');
        await db.q(
          'update topics set pinned = coalesce($2,pinned), locked = coalesce($3,locked) where id = $1',
          [topic.id, p.pinned, p.locked],
        );
        await audit(db, user, 'topic.flags', String(topic.id), {
          communityId: topic.community_id,
          metadata: { pinned: p.pinned, locked: p.locked },
        });
      }
    });
    return c.json({ ok: true });
  });
  app.delete('/api/topics/:id', async (c) => {
    const user = await writer(c);
    await c.get('db').tx(async (db) => {
      const { topic, access } = await topicAccess(db, int(c.req.param('id')), user);
      const own = topic.author_id === user.id;
      if (!own) mustCan(access, 'moderate');
      await db.q('update topics set deleted_at = now() where id = $1', [topic.id]);
      await reverse(db, 'topic_created', String(topic.id));
      if (!own) await audit(db, user, 'topic.remove', String(topic.id), { communityId: topic.community_id });
    });
    return c.json({ ok: true });
  });

  app.post('/api/topics/:id/replies', async (c) => {
    const user = await publisher(c);
    const p = await body(c, input.reply);
    const id = await c.get('db').tx(async (db) => {
      const { topic, access } = await topicAccess(db, int(c.req.param('id')), user);
      mustCan(access, 'reply');
      if (topic.locked && !access.can('moderate')) throw forbidden('locked');
      const parent = p.parentId
        ? await db.one<{ author_id: string }>(
            'select author_id from replies where id = $1 and topic_id = $2 and deleted_at is null',
            [p.parentId, topic.id],
          )
        : undefined;
      if (p.parentId && !parent) throw notFound();
      if (
        await db.one(
          `select 1 as ok from replies where author_id = $1 and topic_id = $2 and body = $3 and created_at > now() - interval '1 hour'`,
          [user.id, topic.id, p.body],
        )
      )
        throw new ApiError(429, 'slow_down');
      await mustOwnEmotes(db, user.id, p.body);
      const r = await db.one<{ id: number }>(
        'insert into replies (topic_id, author_id, parent_id, body) values ($1,$2,$3,$4) returning id',
        [topic.id, user.id, p.parentId ?? null, p.body],
      );
      const id = r?.id ?? 0;
      await attach(db, user, p.images, 'reply', id);
      await db.q('update topics set reply_count = reply_count + 1, last_activity_at = now() where id = $1', [
        topic.id,
      ]);
      const link = `/t/${topic.id}#r${id}`;
      const told = new Set([topic.author_id, ...(parent ? [parent.author_id] : [])]);
      for (const u of told) await notify(c, db, u, 'reply', user.id, link, { title: topic.title });
      for (const m of await mentioned(db, p.body, topic.community_id))
        if (!told.has(m)) await notify(c, db, m, 'mention', user.id, link, { title: topic.title });
      if (p.body.length >= 20)
        await award(db, c.env, user.id, 'reply_created', String(id), {
          gameId: topic.game_id,
          communityId: topic.community_id,
        });
      return id;
    });
    celebrateSoon(c, user.id);
    return c.json({ id }, 201);
  });
  const replyAccess = async (db: Db, id: number, user: User) => {
    const r = await db.one<{ id: number; topic_id: number; author_id: string; body: string }>(
      'select id, topic_id, author_id, body from replies where id = $1 and deleted_at is null',
      [id],
    );
    if (!r) throw notFound();
    return { reply: r, ...(await topicAccess(db, r.topic_id, user)) };
  };
  app.patch('/api/replies/:id', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.reply.pick({ body: true }));
    await c.get('db').tx(async (db) => {
      const { reply, access } = await replyAccess(db, int(c.req.param('id')), user);
      if (reply.author_id !== user.id) throw forbidden();
      mustCan(access, 'reply');
      await mustOwnEmotes(db, user.id, p.body, reply.body);
      await db.q(`insert into edit_history (target_type, target_id, previous) values ('reply',$1,$2)`, [
        reply.id,
        reply.body,
      ]);
      await db.q('update replies set body = $2, edited_at = now() where id = $1', [reply.id, p.body]);
    });
    return c.json({ ok: true });
  });
  app.delete('/api/replies/:id', async (c) => {
    const user = await writer(c);
    await c.get('db').tx(async (db) => {
      const { reply, topic, access } = await replyAccess(db, int(c.req.param('id')), user);
      const own = reply.author_id === user.id;
      if (!own) mustCan(access, 'moderate');
      await db.q('update replies set deleted_at = now() where id = $1', [reply.id]);
      await db.q(
        'update topics set reply_count = reply_count - 1, solution_id = nullif(solution_id, $2) where id = $1',
        [topic.id, reply.id],
      );
      await reverse(db, 'reply_created', String(reply.id));
      await reverse(db, 'solution_given', String(topic.id));
      if (!own) await audit(db, user, 'reply.remove', String(reply.id), { communityId: topic.community_id });
    });
    return c.json({ ok: true });
  });

  app.put('/api/topics/:id/solution/:reply', async (c) => {
    const user = await writer(c);
    const author = await c.get('db').tx(async (db) => {
      const { topic, reply } = await replyAccess(db, int(c.req.param('reply')), user);
      if (topic.id !== int(c.req.param('id'))) throw notFound();
      if (topic.author_id !== user.id) throw forbidden();
      await db.q('update topics set solution_id = $2 where id = $1', [topic.id, reply.id]);
      if (reply.author_id !== user.id) {
        // ref = tópico: trocar a solução várias vezes não gera XP novo para a mesma pessoa.
        await award(db, c.env, reply.author_id, 'solution_given', String(topic.id), {
          gameId: topic.game_id,
          communityId: topic.community_id,
        });
        await notify(
          c,
          db,
          reply.author_id,
          'reply',
          user.id,
          `/t/${topic.id}#r${reply.id}`,
          { title: topic.title, solution: true },
          `solution:${topic.id}`,
        );
      }
      return reply.author_id;
    });
    celebrateSoon(c, author);
    return c.json({ ok: true });
  });
  app.put('/api/topics/:id/favorite', async (c) => {
    const user = await writer(c);
    const db = c.get('db');
    const { topic } = await topicAccess(db, int(c.req.param('id')), user);
    const gone = await db.one(
      'delete from favorites where user_id = $1 and topic_id = $2 returning 1 as ok',
      [user.id, topic.id],
    );
    if (!gone)
      await db.q('insert into favorites (user_id, topic_id) values ($1,$2) on conflict do nothing', [
        user.id,
        topic.id,
      ]);
    return c.json({ favorite: !gone });
  });
  app.put('/api/topics/:id/vote', async (c) => {
    const user = await writer(c);
    const { option } = await body(c, z.object({ option: z.number().int().min(0).max(7) }));
    const db = c.get('db');
    const { topic, access } = await topicAccess(db, int(c.req.param('id')), user);
    mustCan(access, 'reply');
    const ok = await db.one(
      `insert into poll_votes (topic_id, user_id, option_index) select topic_id, $2, $3 from polls where topic_id = $1 and $3 < cardinality(options)
       on conflict (topic_id, user_id) do update set option_index = excluded.option_index returning 1 as ok`,
      [topic.id, user.id, option],
    );
    if (!ok) throw notFound();
    return c.json({ ok: true });
  });

  app.put('/api/reactions/:type/:id', async (c) => {
    const user = await writer(c);
    const { emoji } = await body(c, input.react);
    const type = c.req.param('type');
    const id = int(c.req.param('id'));
    const out = await c.get('db').tx(async (db) => {
      let author: string;
      let link = '';
      let room: string | null = null;
      let ctx: { gameId?: string | null; communityId?: string | null } = {};
      if (type === 'topic' || type === 'reply') {
        const r =
          type === 'reply'
            ? await replyAccess(db, id, user)
            : { ...(await topicAccess(db, id, user)), reply: null };
        mustCan(r.access, 'reply');
        author = r.reply?.author_id ?? r.topic.author_id;
        link = `/t/${r.topic.id}${r.reply ? `#r${r.reply.id}` : ''}`;
        ctx = { gameId: r.topic.game_id, communityId: r.topic.community_id };
      } else if (type === 'message') {
        const m = await db.one<{ author_id: string; conversation_id: string }>(
          'select author_id, conversation_id from messages where id = $1 and deleted_at is null',
          [id],
        );
        if (!m) throw notFound();
        await conversationAccess(db, m.conversation_id, user);
        author = m.author_id;
        room = m.conversation_id;
      } else throw notFound();
      const gone = await db.one(
        'delete from reactions where target_type = $1 and target_id = $2 and user_id = $3 and emoji = $4 returning 1 as ok',
        [type, id, user.id, emoji],
      );
      // Tirar a própria reação vale sempre; pôr exige o nível, mesmo que outra pessoa já tenha posto.
      if (!gone) await mustOwnEmotes(db, user.id, emoji);
      if (!gone)
        await db.q('insert into reactions (target_type, target_id, user_id, emoji) values ($1,$2,$3,$4)', [
          type,
          id,
          user.id,
          emoji,
        ]);
      if (type === 'topic')
        await db.q('update topics set reaction_count = greatest(0, reaction_count + $2) where id = $1', [
          id,
          gone ? -1 : 1,
        ]);
      if (type === 'reply')
        await db.q('update replies set reaction_count = greatest(0, reaction_count + $2) where id = $1', [
          id,
          gone ? -1 : 1,
        ]);
      if (!gone && !room && author !== user.id) {
        // ref por pessoa+conteúdo: tirar e pôr a reação não rende de novo.
        await award(db, c.env, author, 'reaction_received', `${type}:${id}:${user.id}`, ctx);
        await notify(c, db, author, 'reaction', user.id, link, { emoji }, `react:${type}:${id}:${user.id}`);
      }
      return { on: !gone, room, author };
    });
    if (out.room) after(c, () => broadcast(c, out.room ?? '', { t: 'reaction', id }));
    else celebrateSoon(c, out.author);
    return c.json({ on: out.on });
  });
}
