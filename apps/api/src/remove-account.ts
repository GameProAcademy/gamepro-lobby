import type { Db } from './db';
import { ApiError } from './http';
import { handOver } from './routes/teams';

/**
 * Exclusão LGPD: apaga a pessoa e anonimiza o conteúdo público que outras pessoas responderam. Chamar dentro de uma
 * transação. Quem é dono de comunidade precisa passá-la adiante antes.
 */
export async function removeAccount(db: Db, user: { id: string; handle: string }): Promise<void> {
  if (await db.one('select 1 as ok from communities where owner_id = $1 and deleted_at is null', [user.id]))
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
  await db.q('update events set cover = null where cover in (select id from images where owner_id = $1)', [
    user.id,
  ]);
  await db.q('delete from friendships where $1 in (user_a, user_b)', [user.id]);
  await db.q('delete from blocks where $1 in (blocker_id, blocked_id)', [user.id]);
  await db.q(
    `update messages set body = '[deleted]', gif = null, deleted_at = now() where author_id = $1
       and conversation_id in (select id from conversations where kind <> 'channel')`,
    [user.id],
  );
  // Convites que ela mandou e avisos que ainda apontam para o perfil dela.
  await db.q('delete from team_invites where invited_by = $1', [user.id]);
  await db.q('update invites set revoked_at = coalesce(revoked_at, now()) where created_by = $1', [user.id]);
  await db.q('delete from notifications where actor_id = $1 and link = $2', [user.id, `/u/${user.handle}`]);
  // Versões antigas do que a pessoa editou, inclusive em conversa privada.
  await db.q(
    `delete from edit_history h where (h.target_type = 'message' and exists (select 1 from messages where id = h.target_id and author_id = $1))
        or (h.target_type = 'topic' and exists (select 1 from topics where id = h.target_id and author_id = $1))
        or (h.target_type = 'reply' and exists (select 1 from replies where id = h.target_id and author_id = $1))`,
    [user.id],
  );
  // Ninguém mais responde por uma busca de jogadores ou por um evento avulso: saem do ar.
  await db.q(`update lfg_sessions set status = 'closed' where host_id = $1 and status in ('open','full')`, [
    user.id,
  ]);
  await db.q(
    `update events set canceled_at = now() where host_id = $1 and community_id is null and canceled_at is null and ends_at > now()`,
    [user.id],
  );
  await db.q(
    `update users set iss = 'deleted', sub = $2, handle = $2, display_name = 'Deleted player', avatar_url = null, bio = '', links = '{}',
       gamepro_id = null, country = null, is_private = true, dm_policy = 'nobody', staff_role = null where id = $1`,
    [user.id, anon],
  );
}
