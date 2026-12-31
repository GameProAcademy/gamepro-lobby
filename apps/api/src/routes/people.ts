import { input, LOCALES, NOTICES, NOTIFICATION_CATEGORIES, xpForLevel } from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import { blockedBetween, celebrateSoon, communityAccess, mustRead, notify, push } from '../access';
import { disconnect, sessionHash } from '../auth';
import { deliver, publicKey, pushService } from '../push';
import { publisher } from '../human';
import {
  after,
  ApiError,
  body,
  forbidden,
  int,
  me,
  notFound,
  USER_CARD,
  uuid,
  writer,
  type App,
  type Ctx,
} from '../http';
import { syncPhoto, syncPhotoLater } from '../photo';
import { achievements, award, metrics, rules } from '../xp';
import type { Db } from '../db';
import { handOver } from './teams';

/** Pedidos de amizade que uma pessoa pode ter à espera de resposta. */
const FRIEND_REQUESTS = 50;
/** As telas abertas dos dois lados se refazem, mesmo quando não há aviso a mostrar (pedido desfeito, repetido). */
const refreshPair = (c: Ctx, a: string, b: string) =>
  after(c, async () => {
    await Promise.allSettled([a, b].map((id) => push(c, id, { t: 'notify' })));
  });

/** Desfaz a amizade ou o pedido. Quem já foi amigo pode pedir de novo com aviso; cancelar e repetir o pedido, não. */
async function unfriend(c: Ctx, db: Db, a: string, b: string): Promise<void> {
  const gone = await db.one<{ status: string }>(
    'delete from friendships where user_a = least($1::uuid,$2::uuid) and user_b = greatest($1::uuid,$2::uuid) returning status',
    [a, b],
  );
  if (!gone) return;
  if (gone.status === 'accepted')
    await db.q(
      `delete from notifications where category = 'friend' and ((user_id = $1 and actor_id = $2) or (user_id = $2 and actor_id = $1))`,
      [a, b],
    );
  refreshPair(c, a, b);
}

const RANKING_PAGE = 50;
/** Colunas de cada ordem, da mais importante para o desempate. Nível sai do XP, então a ordem é a mesma. */
const RANKINGS = {
  xp: ['xp', 'achievements'],
  achievements: ['achievements', 'xp'],
  medals: ['medal', 'achievements', 'xp'],
} as const;

export function peopleRoutes(app: Hono<App>) {
  app.get('/api/me', async (c) => {
    const user = c.get('user');
    if (!user) return c.json({ user: null });
    const db = c.get('db');
    const row = await db.one<{
      id: string;
      gamepro_id: string | null;
      xp: number;
      level: number;
      stale: boolean;
      away: boolean;
    }>(
      `select u.last_seen_at < now() - interval '1 hour' as stale, u.last_seen_at < now() - interval '12 hours' as away, u.id, u.handle, u.display_name as name, u.avatar_url as avatar, u.bio, u.links, u.locale, u.presence, u.gamepro_id,
              u.is_private, u.dm_policy, u.ai_enabled, u.ai_enabled and (select ai_enabled from platform) as ai, u.staff_role, u.suspended_until,
              coalesce(p.xp, 0) as xp, coalesce(p.level, 1) as level, coalesce(p.medal, 0) as medal,
              (select count(*) from notifications n where n.user_id = u.id and n.read_at is null) as unread,
              (select count(*) from conversation_members cm join conversations v on v.id = cm.conversation_id and v.kind in ('dm','group') and v.deleted_at is null
                 left join read_states rs on rs.conversation_id = v.id and rs.user_id = u.id
                where cm.user_id = u.id and exists (select 1 from messages x where x.conversation_id = v.id and x.id > coalesce(rs.last_read_id, 0)
                  and x.author_id <> u.id and x.deleted_at is null)) as chats,
              (select coalesce(json_agg(json_build_object('gameId', g.game_id, 'rank', g.rank, 'role', g.role)), '[]')
                 from user_games g where g.user_id = u.id) as games
         from users u left join user_progress p on p.user_id = u.id where u.id = $1`,
      [user.id],
    );
    if (!row) throw notFound();
    const { stale, away, ...data } = row;
    if (away) syncPhotoLater(c, row);
    // Chave de uso no navegador, como o KLIPY exige; só chega a quem entrou.
    const gifs = (c.env.GIFS === 'all' || user.staff_role) && c.env.KLIPY_KEY ? c.env.KLIPY_KEY : null;
    // A sessão dura dias: sem isto, "último acesso" seria só o último login.
    if (stale) await db.q('update users set last_seen_at = now() where id = $1', [user.id]);
    return c.json({
      user: {
        ...data,
        gifs,
        identity: c.env.OIDC_ISSUER,
        photoUpload: c.env.PHOTO_UPLOAD === 'on',
        gifsSoon: !gifs && Boolean(c.env.KLIPY_KEY),
        xpFloor: xpForLevel(row.level),
        xpNext: xpForLevel(row.level + 1),
      },
    });
  });

  // A foto foi trocada ou removida no GamePro ID: busca a versão nova agora.
  app.post('/api/me/photo', async (c) => {
    const user = await writer(c);
    const db = c.get('db');
    const row = await db.one<{ gamepro_id: string | null }>('select gamepro_id from users where id = $1', [
      user.id,
    ]);
    const avatar = await syncPhoto(c.env, db, { id: user.id, gamepro_id: row?.gamepro_id ?? null });
    if (avatar === undefined) throw new ApiError(502, 'identity_unavailable');
    return c.json({ avatar });
  });
  app.patch('/api/me', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.profile);
    await c.get('db').tx(async (db) => {
      if (
        p.handle &&
        p.handle !== user.handle &&
        (await db.one('select 1 as ok from users where handle = $1', [p.handle]))
      )
        throw new ApiError(409, 'handle_taken');
      await db.q(
        `update users set display_name = coalesce($2, display_name), handle = coalesce($3, handle), bio = coalesce($4, bio),
           locale = coalesce($5, locale), presence = coalesce($6, presence), is_private = coalesce($7, is_private),
           dm_policy = coalesce($8, dm_policy), ai_enabled = coalesce($9, ai_enabled), links = coalesce($10, links) where id = $1`,
        [
          user.id,
          p.displayName,
          p.handle,
          p.bio,
          p.locale,
          p.presence,
          p.isPrivate,
          p.dmPolicy,
          p.aiEnabled,
          p.links ? JSON.stringify(p.links) : null,
        ],
      );
      if (p.games) {
        await db.q('delete from user_games where user_id = $1', [user.id]);
        for (const g of p.games)
          // rank/função só entram se existirem no cadastro daquele jogo.
          await db.q(
            `insert into user_games (user_id, game_id, rank, role)
             select $1, id, case when $3 = any(ranks) then $3 end, case when $4 = any(roles) then $4 end
               from games where id = $2 and active on conflict do nothing`,
            [user.id, g.gameId, g.rank ?? null, g.role ?? null],
          );
      }
      const done = await db.one(
        `select 1 as ok from users u where id = $1 and length(bio) >= 20 and exists (select 1 from user_games where user_id = u.id)`,
        [user.id],
      );
      if (done) await award(db, c.env, user.id, 'profile_completed', 'profile');
    });
    celebrateSoon(c, user.id);
    return c.json({ ok: true });
  });

  // Exclusão LGPD: apaga a pessoa e anonimiza o conteúdo público que outras pessoas responderam.
  app.delete('/api/me', async (c) => {
    const user = await writer(c);
    const { confirm } = await body(c, z.object({ confirm: z.string() }));
    if (confirm !== user.handle) throw new ApiError(422, 'invalid_input');
    await c.get('db').tx(async (db) => {
      if (
        await db.one('select 1 as ok from communities where owner_id = $1 and deleted_at is null', [user.id])
      )
        throw new ApiError(409, 'owns_community');
      // Equipes que comandava passam a outra pessoa; salas que abriu fecham.
      for (const t of await db.q<{ conversation_id: string }>(
        'select conversation_id from teams where owner_id = $1 and closed_at is null',
        [user.id],
      ))
        await handOver(db, t.conversation_id, user.id);
      await db.q(
        `update watch_parties set closed_at = coalesce(closed_at, now()), name = 'Deleted room' where host_id = $1`,
        [user.id],
      );
      const anon = `deleted_${crypto.randomUUID().replaceAll('-', '').slice(0, 14)}`;
      await db.q(
        `update communities c set member_count = member_count - 1 from memberships m
          where m.community_id = c.id and m.user_id = $1 and m.status = 'active'`,
        [user.id],
      );
      for (const t of [
        'sessions',
        'user_games',
        'memberships',
        'conversation_members',
        'favorites',
        'reactions',
        'poll_votes',
        'notifications',
        'notification_prefs',
        'celebrations',
        'achievement_unlocks',
        'xp_transactions',
        'user_progress',
        'read_states',
        'event_participants',
        'lfg_applications',
        'ai_usage',
        'appeals',
        'availability',
        'team_invites',
      ])
        await db.q(`delete from ${t} where user_id = $1`, [user.id]);
      // Todas as imagens saem do ar já e são apagadas na próxima limpeza.
      await db.q(
        `update images set message_id = null, topic_id = null, reply_id = null, community_id = null, event_id = null, created_at = 'epoch' where owner_id = $1`,
        [user.id],
      );
      await db.q(
        'update events set cover = null where cover in (select id from images where owner_id = $1)',
        [user.id],
      );
      await db.q('delete from friendships where $1 in (user_a, user_b)', [user.id]);
      await db.q('delete from blocks where $1 in (blocker_id, blocked_id)', [user.id]);
      await db.q(
        `update messages set body = '[deleted]', gif = null, deleted_at = now() where author_id = $1
           and conversation_id in (select id from conversations where kind <> 'channel')`,
        [user.id],
      );
      // Convites que ela mandou e avisos que ainda apontam para o perfil dela.
      await db.q('delete from team_invites where invited_by = $1', [user.id]);
      await db.q('update invites set revoked_at = coalesce(revoked_at, now()) where created_by = $1', [
        user.id,
      ]);
      await db.q('delete from notifications where actor_id = $1 and link = $2', [
        user.id,
        `/u/${user.handle}`,
      ]);
      // Versões antigas do que a pessoa editou, inclusive em conversa privada.
      await db.q(
        `delete from edit_history h where (h.target_type = 'message' and exists (select 1 from messages where id = h.target_id and author_id = $1))
            or (h.target_type = 'topic' and exists (select 1 from topics where id = h.target_id and author_id = $1))
            or (h.target_type = 'reply' and exists (select 1 from replies where id = h.target_id and author_id = $1))`,
        [user.id],
      );
      // Ninguém mais responde por uma busca de jogadores ou por um evento avulso: saem do ar.
      await db.q(
        `update lfg_sessions set status = 'closed' where host_id = $1 and status in ('open','full')`,
        [user.id],
      );
      await db.q(
        `update events set canceled_at = now() where host_id = $1 and community_id is null and canceled_at is null and ends_at > now()`,
        [user.id],
      );
      await db.q(
        `update users set iss = 'deleted', sub = $2, handle = $2, display_name = 'Deleted player', avatar_url = null, bio = '', links = '{}',
           gamepro_id = null, country = null, is_private = true, dm_policy = 'nobody', staff_role = null where id = $1`,
        [user.id, anon],
      );
    });
    disconnect(c, user.id);
    return c.json({ ok: true });
  });

  app.get('/api/me/export', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const list = (sql: string) => db.q(sql, [user.id]);
    return c.json({
      profile: await list(
        'select handle, display_name, bio, links, country, locale, gamepro_id, created_at from users where id = $1',
      ),
      games: await list('select game_id, rank, role from user_games where user_id = $1'),
      availability: await list(
        `select style, party, languages, mic, note, visibility, starts_at, until,
                (select json_agg(json_build_object('game', game_id, 'mode', mode, 'region', region)) from availability_games g where g.user_id = a.user_id) as games
           from availability a where user_id = $1`,
      ),
      teams: await list(
        `select v.name, t.game_id, t.owner_id = $1 as owner, m.joined_at from teams t join conversations v on v.id = t.conversation_id
           join conversation_members m on m.conversation_id = v.id where m.user_id = $1`,
      ),
      watch_rooms: await list(
        'select name, visibility, created_at, closed_at from watch_parties where host_id = $1',
      ),
      topics: await list('select id, title, body, created_at from topics where author_id = $1'),
      replies: await list('select id, topic_id, body, created_at from replies where author_id = $1'),
      messages: await list(
        `select id, conversation_id, body, gif->>'url' as gif, created_at from messages where author_id = $1 and deleted_at is null`,
      ),
      images: await list('select id, width, height, bytes, created_at from images where owner_id = $1'),
      push_devices: await list(
        `select split_part(endpoint, '/', 3) as service, created_at from push_devices where user_id = $1`,
      ),
      appeals: await list('select body, status, answer, created_at from appeals where user_id = $1'),
      ai_usage: await list('select day, requests from ai_usage where user_id = $1'),
      xp: await list('select action, amount, created_at from xp_transactions where user_id = $1'),
    });
  });

  app.get('/api/games', async (c) =>
    c.json({
      games: await c.get('db').q(
        // Uma leitura por tabela, qualquer que seja o número de jogos.
        `select g.id, g.name, g.accent, g.genre, g.aliases, g.modes, g.ranks, g.roles, g.regions, g.max_party, i.id as cover,
           coalesce(c.n, 0) as communities, coalesce(u.n, 0) as players, coalesce(l.n, 0) as lfg
         from games g
         left join images i on i.game_id = g.id
         left join (select game_id, count(*) as n from communities where deleted_at is null and visibility = 'public' group by 1) c on c.game_id = g.id
         left join (select game_id, count(*) as n from user_games group by 1) u on u.game_id = g.id
         left join (select game_id, count(*) as n from lfg_sessions where status = 'open' and starts_at > now() - interval '1 hour' group by 1) l on l.game_id = g.id
         where g.active order by g.sort_order, g.name`,
      ),
    }),
  );

  app.get('/api/users', async (c) => {
    const user = me(c);
    const q = (c.req.query('q') ?? '').trim().slice(0, 40);
    const game = c.req.query('game') ?? null;
    return c.json({
      users: await c.get('db').q(
        `select ${USER_CARD('u')} as card, u.bio,
                (select array_agg(game_id) from user_games g where g.user_id = u.id) as games
           from users u left join user_progress p on p.user_id = u.id
          where u.id <> $1 and not u.is_private and u.iss <> 'deleted'
            and ($2 = '' or fold(u.handle || ' ' || u.display_name) like '%' || fold($2) || '%')
            and ($3::text is null or exists (select 1 from user_games g where g.user_id = u.id and g.game_id = $3))
            and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_id = $1) or (b.blocker_id = $1 and b.blocked_id = u.id))
          order by coalesce(p.xp, 0) desc limit 30`,
        [user.id, q.replace(/[\\%_]/g, '\\$&'), game],
      ),
    });
  });

  // Quem joga o mesmo que você, primeiro no seu idioma. Só quem apareceu no último mês e aceita mensagens.
  app.get('/api/players', async (c) => {
    const user = me(c);
    return c.json({
      players: await c.get('db').q(
        `select ${USER_CARD('u')} as card, array_agg(g.game_id order by g.game_id) as games
           from user_games mine join user_games g on g.game_id = mine.game_id and g.user_id <> $1 join users u on u.id = g.user_id
          where mine.user_id = $1 and not u.is_private and u.iss <> 'deleted' and u.dm_policy = 'everyone'
            and u.last_seen_at > now() - interval '30 days' and (u.suspended_until is null or u.suspended_until < now())
            and not exists (select 1 from friendships f where f.user_a = least(u.id, $1::uuid) and f.user_b = greatest(u.id, $1::uuid))
            and not exists (select 1 from blocks b where (b.blocker_id = u.id and b.blocked_id = $1) or (b.blocker_id = $1 and b.blocked_id = u.id))
          group by u.id order by (u.locale = $2) desc, count(*) desc, u.last_seen_at desc limit 6`,
        [user.id, user.locale],
      ),
    });
  });

  app.get('/api/users/:handle', async (c) => {
    const db = c.get('db');
    const viewer = c.get('user');
    const u = await db.one<{ id: string; is_private: boolean; presence: string; xp: number; level: number }>(
      `select u.id, u.handle, u.display_name as name, u.avatar_url as avatar, u.bio, u.links, u.country, u.locale, u.gamepro_id, u.is_private,
              u.presence, u.created_at, coalesce(p.xp,0) as xp, coalesce(p.level,1) as level, coalesce(p.medal,0) as medal
         from users u left join user_progress p on p.user_id = u.id where u.handle = $1 and u.iss <> 'deleted'`,
      [c.req.param('handle')],
    );
    if (!u) throw notFound();
    const self = viewer?.id === u.id;
    if (viewer && !self && (await blockedBetween(db, viewer.id, u.id))) {
      const mine = await db.one('select 1 as ok from blocks where blocker_id = $1 and blocked_id = $2', [
        viewer.id,
        u.id,
      ]);
      if (!mine) throw notFound();
      return c.json({ user: { id: u.id, handle: c.req.param('handle'), blocked: true } });
    }
    const friendship = viewer
      ? await db.one<{ status: string; requested_by: string }>(
          `select status, requested_by from friendships where user_a = least($1::uuid,$2::uuid) and user_b = greatest($1::uuid,$2::uuid)`,
          [viewer.id, u.id],
        )
      : undefined;
    const relation = self
      ? 'self'
      : friendship?.status === 'accepted'
        ? 'friend'
        : friendship
          ? friendship.requested_by === viewer?.id
            ? 'sent'
            : 'received'
          : 'none';
    const { presence, ...pub } = u;
    if (u.is_private && relation !== 'self' && relation !== 'friend')
      return c.json({
        user: {
          ...pub,
          bio: '',
          links: {},
          country: null,
          locale: null,
          gamepro_id: null,
          xp: null,
          relation,
          limited: true,
        },
      });
    const online =
      presence !== 'invisible' && (self || relation === 'friend')
        ? ((await c.env.HUBS?.getByName(u.id).online()) ?? false)
        : false;
    return c.json({
      user: {
        ...pub,
        relation,
        status: online ? presence : 'offline',
        xpFloor: xpForLevel(u.level),
        xpNext: xpForLevel(u.level + 1),
        games: await db.q('select game_id as "gameId", rank, role from user_games where user_id = $1', [
          u.id,
        ]),
        achievements: await db.q(
          'select achievement_id as id, unlocked_at from achievement_unlocks where user_id = $1 order by unlocked_at desc',
          [u.id],
        ),
        communities: await db.q(
          `select c.slug, c.name from memberships m join communities c on c.id = m.community_id
            where m.user_id = $1 and m.status = 'active' and c.visibility = 'public' and c.deleted_at is null limit 20`,
          [u.id],
        ),
        // Só o que qualquer pessoa já pode ver: comunidade pública ou evento aberto.
        activity: await db.q(
          `select * from (
             (select 'topic' as kind, t.id::text as ref, t.title, t.created_at as at from topics t join communities c on c.id = t.community_id
               where t.author_id = $1 and t.deleted_at is null and c.visibility = 'public' and c.deleted_at is null
               order by t.id desc limit 12)
             union all
             (select 'reply', t.id::text, t.title, r.created_at from replies r join topics t on t.id = r.topic_id
               join communities c on c.id = t.community_id
               where r.author_id = $1 and r.deleted_at is null and t.deleted_at is null and c.visibility = 'public' and c.deleted_at is null
               order by r.id desc limit 12)
             union all
             (select 'event', e.id::text, e.title, e.created_at from events e left join communities c on c.id = e.community_id
               where e.host_id = $1 and e.canceled_at is null and (c.id is null or (c.visibility = 'public' and c.deleted_at is null))
               order by e.created_at desc limit 12)
           ) a order by at desc limit 12`,
          [u.id],
        ),
      },
    });
  });

  // ───────────── Amigos e bloqueios
  app.get('/api/friends', async (c) => {
    const user = me(c);
    const rows = await c
      .get('db')
      .q<{ card: { id: string }; presence: string; status: string; incoming: boolean }>(
        `select ${USER_CARD('u')} as card, u.presence, f.status, f.requested_by <> $1 as incoming
         from friendships f join users u on u.id = case when f.user_a = $1 then f.user_b else f.user_a end
        where $1 in (f.user_a, f.user_b) order by u.display_name limit 200`,
        [user.id],
      );
    const list = await Promise.all(
      rows.map(async ({ presence, ...f }, i) => {
        // Presença só entre amigos aceitos; limite evita leque grande de chamadas.
        const visible = f.status === 'accepted' && presence !== 'invisible' && i < 40;
        const online = visible && ((await c.env.HUBS?.getByName(f.card.id).online()) ?? false);
        return { ...f, presence: online ? presence : 'offline' };
      }),
    );
    const blocked = await c
      .get('db')
      .q(
        `select ${USER_CARD('u')} as card from blocks b join users u on u.id = b.blocked_id where b.blocker_id = $1`,
        [user.id],
      );
    return c.json({ friends: list, blocked });
  });

  app.post('/api/friends/:id', async (c) => {
    const user = await publisher(c);
    const other = uuid(c.req.param('id'));
    if (other === user.id) throw new ApiError(422, 'invalid_input');
    const status = await c.get('db').tx(async (db) => {
      if (!(await db.one(`select 1 as ok from users where id = $1 and iss <> 'deleted'`, [other])))
        throw notFound();
      if (await blockedBetween(db, user.id, other)) throw forbidden('blocked');
      // Teto de pedidos sem resposta: ninguém dispara convites para o Lobby inteiro. Aceitar não conta.
      const open = await db.one<{ n: number; known: boolean }>(
        `select count(*) filter (where status = 'pending' and requested_by = $1)::int as n,
                coalesce(bool_or($2 in (user_a, user_b)), false) as known
           from friendships where $1 in (user_a, user_b)`,
        [user.id, other],
      );
      if (!open?.known && (open?.n ?? 0) >= FRIEND_REQUESTS) throw new ApiError(429, 'limit_reached');
      // Pedir a quem já me pediu = aceitar.
      const row = await db.one<{ status: string; requested_by: string }>(
        `insert into friendships (user_a, user_b, requested_by) values (least($1::uuid,$2::uuid), greatest($1::uuid,$2::uuid), $1)
         on conflict (user_a, user_b) do update set status = case when friendships.requested_by <> $1 then 'accepted' else friendships.status end
         returning status, requested_by`,
        [user.id, other],
      );
      const accepted = row?.status === 'accepted';
      await notify(
        c,
        db,
        other,
        'friend',
        user.id,
        accepted ? `/u/${user.handle}` : '/friends',
        { accepted },
        `friend:${user.id}:${accepted ? 'accepted' : 'request'}`,
      );
      return row?.status;
    });
    refreshPair(c, user.id, other);
    return c.json({ status });
  });
  app.delete('/api/friends/:id', async (c) => {
    const user = await writer(c);
    const other = uuid(c.req.param('id'));
    await c.get('db').tx((db) => unfriend(c, db, user.id, other));
    return c.json({ ok: true });
  });
  app.put('/api/blocks/:id', async (c) => {
    const user = await writer(c);
    const other = uuid(c.req.param('id'));
    if (other === user.id) throw new ApiError(422, 'invalid_input');
    await c.get('db').tx(async (db) => {
      await db.q('insert into blocks (blocker_id, blocked_id) values ($1,$2) on conflict do nothing', [
        user.id,
        other,
      ]);
      await unfriend(c, db, user.id, other);
    });
    return c.json({ ok: true });
  });
  app.delete('/api/blocks/:id', async (c) => {
    const user = await writer(c);
    await c
      .get('db')
      .q('delete from blocks where blocker_id = $1 and blocked_id = $2', [user.id, uuid(c.req.param('id'))]);
    return c.json({ ok: true });
  });

  // ───────────── Notificações
  app.get('/api/notifications', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const prefs = await db.q<{ category: string; enabled: boolean }>(
      'select category, enabled from notification_prefs where user_id = $1',
      [user.id],
    );
    return c.json({
      items: await db.q(
        `select n.id, n.category, n.link, n.data, n.read_at, n.created_at, case when u.id is null then null else ${USER_CARD('u')} end as actor
           from notifications n left join users u on u.id = n.actor_id where n.user_id = $1 order by n.id desc limit 50`,
        [user.id],
      ),
      prefs: Object.fromEntries(
        NOTIFICATION_CATEGORIES.map((k) => [k, prefs.find((p) => p.category === k)?.enabled ?? true]),
      ),
    });
  });
  app.post('/api/notifications/read', async (c) => {
    const user = me(c);
    // Sem `ids`, todas.
    const { ids } = await body(
      c,
      z.object({ ids: z.array(z.number().int().positive()).max(100).optional() }),
    );
    await c
      .get('db')
      .q(
        'update notifications set read_at = now() where user_id = $1 and read_at is null and ($2::bigint[] is null or id = any($2))',
        [user.id, ids ?? null],
      );
    return c.json({ ok: true });
  });
  // Avisos no aparelho: ligados um a um, com a permissão do próprio navegador.
  app.get('/api/push', (c) => {
    me(c);
    return c.json({ key: publicKey(c.env) });
  });
  app.post('/api/push', async (c) => {
    const user = await writer(c);
    const p = await body(c, input.pushDevice);
    if (!publicKey(c.env) || !pushService(p.endpoint)) throw new ApiError(422, 'invalid_input');
    const session = await sessionHash(c);
    await c.get('db').tx(async (db) => {
      // O endereço é do navegador: se outra conta entrou nele, os avisos passam a ser dela.
      await db.q(
        `insert into push_devices (endpoint, user_id, session, p256dh, auth) values ($1,$2,$3,$4,$5)
         on conflict (endpoint) do update set user_id = $2, session = $3, p256dh = $4, auth = $5, created_at = now()`,
        [p.endpoint, user.id, session, p.keys.p256dh, p.keys.auth],
      );
      await db.q(
        `delete from push_devices where user_id = $1 and endpoint not in
           (select endpoint from push_devices where user_id = $1 order by created_at desc limit 5)`,
        [user.id],
      );
    });
    return c.json({ ok: true });
  });
  // Aviso de teste para este aparelho, com tempo de fechar o Lobby (aberto na tela, ele não toca de propósito).
  app.post('/api/push/test', async (c) => {
    const user = await writer(c);
    const { endpoint } = await body(c, input.pushDevice.pick({ endpoint: true }));
    const device = await c
      .get('db')
      .one<{ endpoint: string; p256dh: string; auth: string }>(
        'select endpoint, p256dh, auth from push_devices where endpoint = $1 and user_id = $2',
        [endpoint, user.id],
      );
    if (!device) throw notFound();
    const payload = {
      title: 'GamePro Lobby',
      body:
        NOTICES.n_push_test[LOCALES.indexOf(user.locale as (typeof LOCALES)[number])] ??
        NOTICES.n_push_test[2],
      link: '/notifications',
      tag: 'test',
    };
    after(c, async () => {
      await new Promise((ok) => setTimeout(ok, c.env.VERSION ? 10_000 : 0));
      await deliver(c.env, [{ device, payload, ttl: 600 }]);
    });
    return c.json({ ok: true });
  });
  app.delete('/api/push', async (c) => {
    const user = me(c);
    const { endpoint } = await body(c, input.pushDevice.pick({ endpoint: true }));
    await c.get('db').q('delete from push_devices where endpoint = $1 and user_id = $2', [endpoint, user.id]);
    return c.json({ ok: true });
  });

  app.put('/api/notifications/prefs', async (c) => {
    const user = await writer(c);
    const p = await body(c, z.object({ category: z.enum(NOTIFICATION_CATEGORIES), enabled: z.boolean() }));
    await c
      .get('db')
      .q(
        'insert into notification_prefs values ($1,$2,$3) on conflict (user_id, category) do update set enabled = excluded.enabled',
        [user.id, p.category, p.enabled],
      );
    return c.json({ ok: true });
  });

  // ───────────── Gamificação
  app.get('/api/progress', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const m = await metrics(db, c.env, user.id);
    const unlocks = await db.q<{ id: string; unlocked_at: Date }>(
      'select achievement_id as id, unlocked_at from achievement_unlocks where user_id = $1',
      [user.id],
    );
    const place = await db.one<{ rank: number; people: number }>(
      `select (select count(*) + 1 from user_progress o join users x on x.id = o.user_id and x.iss <> 'deleted' where o.xp > coalesce(p.xp, 0)) as rank,
              (select count(*) from user_progress o join users x on x.id = o.user_id and x.iss <> 'deleted' where o.xp > 0) as people
         from users u left join user_progress p on p.user_id = u.id where u.id = $1`,
      [user.id],
    );
    return c.json({
      stats: {
        ...place,
        communities: m.communities,
        topics: m.topics,
        replies: m.replies,
        solutions: m.solutions,
        matches: m.lfg_completed,
        events: m.events,
      },
      rules: Object.fromEntries(Object.entries(await rules(db)).filter(([, r]) => r.xp && r.daily)),
      achievements: (await achievements(db))
        .map(({ active, ...a }) => ({
          ...a,
          active,
          progress: Math.min(m[a.metric] ?? 0, a.goal),
          unlockedAt: unlocks.find((u) => u.id === a.id)?.unlocked_at ?? null,
        }))
        .filter((a) => a.active || a.unlockedAt),
      history: await db.q(
        'select id, action, amount, created_at from xp_transactions where user_id = $1 order by id desc limit 50',
        [user.id],
      ),
    });
  });
  app.get('/api/celebrations', async (c) => {
    const user = me(c);
    return c.json({
      items: await c
        .get('db')
        .q(
          'select id, kind, payload from celebrations where user_id = $1 and seen_at is null order by id limit 20',
          [user.id],
        ),
    });
  });
  app.post('/api/celebrations/:id/seen', async (c) => {
    const user = me(c);
    await c
      .get('db')
      .q('update celebrations set seen_at = now() where id = $1 and user_id = $2 and seen_at is null', [
        int(c.req.param('id')),
        user.id,
      ]);
    return c.json({ ok: true });
  });

  // Ranking geral, de sempre. Perfil privado não aparece para os outros, mas a própria pessoa vê o seu lugar.
  app.get('/api/ranking', async (c) => {
    const user = me(c);
    const db = c.get('db');
    const by = RANKINGS[(c.req.query('by') ?? 'xp') as keyof typeof RANKINGS] ?? RANKINGS.xp;
    const page = Math.min(int(c.req.query('page') ?? '1'), 100);
    const people = `user_progress p join users u on u.id = p.user_id
        where p.xp > 0 and u.iss <> 'deleted' and (u.suspended_until is null or u.suspended_until < now()) and not u.is_private`;
    const rows = await db.q(
      `select ${USER_CARD('u')} as card, p.xp, p.achievements from ${people}
        order by ${by.map((k) => `p.${k} desc`).join(', ')}, u.handle limit $1 offset $2`,
      [RANKING_PAGE + 1, (page - 1) * RANKING_PAGE],
    );
    const mine = `(${by.map((k) => `m.${k}`).join(', ')})`;
    const own = await db.one(
      `select ${USER_CARD('x')} as card, m.xp, m.achievements,
              (select count(*) + 1 from ${people} and u.id <> x.id and (${by.map((k) => `p.${k}`).join(', ')}) > ${mine}) as place
         from users x join user_progress m on m.user_id = x.id where x.id = $1 and m.xp > 0`,
      [user.id],
    );
    return c.json({ rows: rows.slice(0, RANKING_PAGE), more: rows.length > RANKING_PAGE, me: own ?? null });
  });

  // Comunidades públicas pelo XP que seus membros ganharam nelas, com os mesmos limites e estornos do extrato.
  app.get('/api/leaderboard/communities', async (c) => {
    me(c);
    const period = { week: 7, month: 30 }[c.req.query('period') ?? ''] ?? null;
    return c.json({
      rows: await c.get('db').q(
        `select c.slug, c.name, c.game_id, c.member_count, sum(x.amount) as xp from xp_transactions x join communities c on c.id = x.community_id
          where c.deleted_at is null and c.visibility = 'public' and ($1::int is null or x.created_at > now() - $1 * interval '1 day')
            and ($2::text is null or c.game_id = $2)
          group by c.id having sum(x.amount) > 0 order by 5 desc, c.member_count desc, c.slug limit 50`,
        [period, c.req.query('game') || null],
      ),
    });
  });
  app.get('/api/leaderboard', async (c) => {
    const user = me(c);
    const period = { week: 7, month: 30 }[c.req.query('period') ?? ''] ?? null;
    const game = c.req.query('game') || null;
    const community = c.req.query('community') ? uuid(c.req.query('community')) : null;
    // Ranking de comunidade segue a visibilidade dela, e só conta quem é membro.
    if (community) mustRead(await communityAccess(c.get('db'), { id: community }, user), user);
    // Ranking usa o ledger (com limites diários e reversões), nunca contagem bruta de mensagens.
    const rows = await c.get('db').q(
      `select ${USER_CARD('u')} as card, s.xp from (
         select user_id, sum(amount) as xp from xp_transactions
          where ($1::int is null or created_at > now() - $1 * interval '1 day')
            and ($2::text is null or game_id = $2) and ($3::uuid is null or community_id = $3)
          group by user_id having sum(amount) > 0 order by 2 desc limit 100) s
         join users u on u.id = s.user_id where not u.is_private
           and ($3::uuid is null or exists (select 1 from memberships m where m.community_id = $3 and m.user_id = u.id and m.status = 'active'))
         order by s.xp desc, u.handle limit 50`,
      [period, game, community],
    );
    return c.json({ rows });
  });
}
