import { SEARCH, SEARCH_TYPES, type SearchType } from '@lobby/shared';
import type { Hono } from 'hono';
import { ApiError, IN_MY_LANGUAGE, USER_CARD, type App } from '../http';
import { NOT_BLOCKED, READABLE } from './forum';

/** Nenhum dos dois bloqueou o outro ($1 = quem busca). */
const NO_BLOCKS = (other: string) =>
  `not exists (select 1 from blocks b where (b.blocker_id = $1 and b.blocked_id = ${other}) or (b.blocker_id = ${other} and b.blocked_id = $1))`;
/** `like` do texto buscado ($2, já sem curingas) em qualquer posição. */
const HAS = (text: string) => `fold(${text}) like '%' || fold($2) || '%'`;
const STARTS = (text: string) => `fold(${text}) like fold($2) || '%'`;
const GAME = `(g.id is not null and ${HAS(`g.name || ' ' || g.id || ' ' || g.aliases`)})`;

/** Cada consulta só devolve o que a pessoa já poderia abrir. Mensagens de chat e DMs não entram aqui, de propósito. */
const QUERIES: Record<SearchType, string> = {
  communities: `
    select c.id, c.slug, c.name, c.description, c.game_id, c.visibility, c.member_count, m.status,
           (select i.id from images i where i.community_id = c.id) as cover
      from communities c left join games g on g.id = c.game_id left join memberships m on m.community_id = c.id and m.user_id = $1
     where c.deleted_at is null and (c.visibility <> 'invite' or m.status = 'active') and m.status is distinct from 'banned'
       and (${HAS(`c.name || ' ' || c.description`)} or ${GAME}) and (m.status is not null or ${IN_MY_LANGUAGE('c.lang', 'c.owner_id')})
     order by ${STARTS('c.name')} desc, ${HAS('c.name')} desc, c.member_count desc, c.id`,
  topics: `
    select t.id, t.title, left(t.body, 400) as excerpt, t.category, t.tags, t.game_id, t.pinned, t.locked,
           t.solution_id is not null as solved, t.reply_count, t.reaction_count, t.last_activity_at,
           (select i.id from images i where i.topic_id = t.id order by i.position limit 1) as image,
           c.slug, c.name as community, ${USER_CARD('u')} as author
      from topics t join communities c on c.id = t.community_id join users u on u.id = t.author_id
     where t.deleted_at is null and ${READABLE} and ${NOT_BLOCKED('t.author_id')} and t.search @@ find_words($3)
       and ${IN_MY_LANGUAGE('t.lang', 't.author_id')}
     order by ${HAS('t.title')} desc, ts_rank(t.search, find_words($3)) desc, t.last_activity_at desc, t.id desc`,
  replies: `
    select r.id, r.topic_id, t.title, t.game_id, left(r.body, 400) as excerpt, r.created_at, r.id = t.solution_id as solution,
           c.name as community, ${USER_CARD('u')} as author
      from replies r join topics t on t.id = r.topic_id join communities c on c.id = t.community_id join users u on u.id = r.author_id
     where r.deleted_at is null and t.deleted_at is null and ${READABLE} and ${NOT_BLOCKED('r.author_id')}
       and ${NOT_BLOCKED('t.author_id')} and r.search @@ find_words($3) and ${IN_MY_LANGUAGE('r.lang', 'r.author_id')}
     order by ts_rank(r.search, find_words($3)) desc, r.id desc`,
  players: `
    select ${USER_CARD('u')} as card, u.bio
      from users u left join user_progress p on p.user_id = u.id
     where $1::uuid is not null and not u.is_private and u.iss <> 'deleted' and u.last_seen_at > 'epoch' and ${HAS(`u.handle || ' ' || u.display_name`)}
       and ${NO_BLOCKS('u.id')}
     order by u.handle = fold($2) desc, (${STARTS('u.handle')} or ${STARTS('u.display_name')}) desc, coalesce(p.xp, 0) desc, u.id`,
  lfg: `
    select s.id, s.game_id, s.mode, s.rank_min, s.region, s.language, s.roles_wanted, s.slots, s.starts_at, s.mic_required,
           s.title, s.description, s.status, ${USER_CARD('u')} as host,
           (select count(*) from lfg_applications a where a.session_id = s.id and a.status = 'accepted') as filled
      from lfg_sessions s join users u on u.id = s.host_id join games g on g.id = s.game_id
     where s.status = 'open' and s.starts_at > now() - interval '1 hour' and ${NO_BLOCKS('s.host_id')}
       and (${HAS(`s.title || ' ' || s.description`)} or ${GAME}) and ${IN_MY_LANGUAGE('s.language', 's.host_id')}
     order by ${HAS('s.title')} desc, s.starts_at, s.id`,
  events: `
    select e.id, e.kind, e.title, e.description, e.game_id, e.starts_at, e.ends_at, e.capacity, e.participant_count, e.cover,
           c.name as community, c.slug as community_slug
      from events e left join communities c on c.id = e.community_id left join games g on g.id = e.game_id
     where e.canceled_at is null and e.ends_at > now() and (c.id is null or ${READABLE}) and ${NOT_BLOCKED('e.host_id')}
       and (${HAS(`e.title || ' ' || e.description`)} or ${GAME}) and ${IN_MY_LANGUAGE('e.lang', 'e.host_id')}
     order by ${HAS('e.title')} desc, e.starts_at, e.id`,
  games: `
    select g.id, g.name, g.accent, g.genre from games g
     where g.active and ${HAS(`g.name || ' ' || g.id || ' ' || g.aliases || ' ' || g.genre`)} order by g.sort_order, g.id`,
};

export function searchRoutes(app: Hono<App>) {
  app.get('/api/search', async (c) => {
    const user = c.get('user');
    const q = (c.req.query('q') ?? '').trim().replace(/\s+/g, ' ').slice(0, SEARCH.max);
    if ([...q].length < SEARCH.min) throw new ApiError(422, 'invalid_input');
    const key = user?.id ?? c.req.header('cf-connecting-ip') ?? 'local';
    if (c.env.RL_SEARCH && !(await c.env.RL_SEARCH.limit({ key })).success)
      throw new ApiError(429, 'rate_limited');
    const only = SEARCH_TYPES.find((k) => k === c.req.query('type'));
    const page = Math.min(Math.max(Math.trunc(Number(c.req.query('page'))) || 1, 1), 25);
    const size = only ? SEARCH.page : SEARCH.preview;
    // Uma ida ao banco para tudo. Pede um a mais de cada para saber se há continuação.
    const found = await c
      .get('db')
      .one<Record<SearchType, unknown[]>>(
        `select ${(only ? [only] : SEARCH_TYPES)
          .map(
            (k) =>
              `(select coalesce(json_agg(r), '[]') from (${QUERIES[k]} limit ${size + 1} offset ${only ? (page - 1) * size : 0}) r) as ${k}`,
          )
          .join(', ')}, $1::uuid as who, $2::text as term, $3::text as words`,
        [user?.id ?? null, q.replace(/[\\%_]/g, '\\$&'), q],
      );
    const results = Object.fromEntries(
      SEARCH_TYPES.map((k) => [
        k,
        { items: (found?.[k] ?? []).slice(0, size), more: (found?.[k]?.length ?? 0) > size },
      ]),
    );
    return c.json({ results });
  });
}
