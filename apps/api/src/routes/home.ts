import type { Hono } from 'hono';
import { IN_MY_LANGUAGE, notFound, USER_CARD, type App } from '../http';
import { listCommunities } from './communities';
import { listTopics } from './forum';
import { listEvents, listLfg } from './play';
import { listRooms } from './rooms';
import { listPlayers } from './teams';

export function homeRoutes(app: Hono<App>) {
  // Tudo o que o Início mostra numa conexão só: antes eram cinco pedidos, cada um abrindo a sua.
  app.get('/api/home', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const people = user ? await listPlayers(db, user, {}, 6) : null;
    return c.json({
      // A página de visitante avisa que parte do movimento vem de contas automáticas do teste.
      beta: Boolean(await db.one('select 1 as ok from users where automated limit 1')),
      players: people?.players ?? [],
      availability: people?.mine ?? null,
      // Só o número, sem dizer quem: é o que um visitante vê. Quem está visível só para amigos não conta.
      ready:
        (
          await db.one<{ n: number }>(
            `select count(*) as n from availability a join users u on u.id = a.user_id
              where a.until > now() and a.starts_at <= now() and a.visibility = 'everyone' and not u.is_private
                and (u.suspended_until is null or u.suspended_until < now())
                and u.id is distinct from $1`,
            [user?.id ?? null],
          )
        )?.n ?? 0,
      rooms: await listRooms(c, db, user, 4),
      sessions: await listLfg(db, user, {}, 4),
      events: await listEvents(db, user, {}, 4),
      topics: await listTopics(db, user, { sort: 'active' }, 6),
      // Recomendar é mostrar o que falta conhecer: as em que já participa vão para o fim.
      communities: (await listCommunities(db, user, {}, 16))
        .sort((a, b) => Number(a.status === 'active') - Number(b.status === 'active'))
        .slice(0, 8),
      // O que amigos fizeram à vista de todos nas duas últimas semanas.
      friends: user
        ? await db.q(
            `with f as (select case when user_a = $1 then user_b else user_a end as id from friendships where $1 in (user_a, user_b) and status = 'accepted')
             select x.kind, x.ref, x.title, x.at, ${USER_CARD('u')} as card from (
               (select 'topic' as kind, t.id::text as ref, t.title, t.created_at as at, t.author_id as who from topics t join communities c on c.id = t.community_id
                 where t.author_id in (select id from f) and t.deleted_at is null and c.deleted_at is null and c.visibility = 'public' and ${IN_MY_LANGUAGE('t.lang', 't.author_id')} order by t.id desc limit 6)
               union all
               (select 'event', e.id::text, e.title, e.created_at, e.host_id from events e left join communities c on c.id = e.community_id
                 where e.host_id in (select id from f) and e.canceled_at is null and e.ends_at > now() and (c.id is null or (c.visibility = 'public' and c.deleted_at is null))
                   and ${IN_MY_LANGUAGE('e.lang', 'e.host_id')} order by e.created_at desc limit 6)
               union all
               (select 'lfg', s.id::text, s.title, s.created_at, s.host_id from lfg_sessions s
                 where s.host_id in (select id from f) and s.status = 'open' and s.starts_at > now() - interval '1 hour' and ${IN_MY_LANGUAGE('s.language', 's.host_id')} order by s.created_at desc limit 6)
             ) x join users u on u.id = x.who where x.at > now() - interval '14 days' and not u.is_private order by x.at desc limit 6`,
            [user.id],
          )
        : [],
    });
  });

  // Página de um jogo: o que há para fazer nele agora.
  app.get('/api/games/:id', async (c) => {
    const user = c.get('user');
    const db = c.get('db');
    const id = c.req.param('id');
    if (!(await db.one('select 1 as ok from games where id = $1 and active', [id]))) throw notFound();
    return c.json({
      players: user ? (await listPlayers(db, user, { game: id }, 6)).players : [],
      sessions: await listLfg(db, user, { game: id }, 6),
      events: await listEvents(db, user, { game: id }, 4),
      topics: await listTopics(db, user, { game: id, sort: 'active' }, 6),
      communities: await listCommunities(db, user, { game: id }, 8),
    });
  });
}
