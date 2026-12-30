import { PERMISSIONS, ROOM, type NotificationCategory, type Permission } from '@lobby/shared';
import type { Db } from './db';
import { deliver, letters } from './push';
import { after, ApiError, forbidden, notFound, SHOWN, type Ctx, type User } from './http';

export interface Community {
  id: string;
  slug: string;
  name: string;
  game_id: string | null;
  visibility: 'public' | 'private' | 'invite';
  owner_id: string;
}
export interface Access {
  community: Community;
  status: 'active' | 'pending' | 'banned' | null;
  can: (p: Permission) => boolean;
  muted: boolean;
  position: number;
}

/** Única porta de autorização das comunidades. Privada + não membro = 404 (não revela que existe). */
export async function communityAccess(
  db: Db,
  ref: { id: string } | { slug: string },
  user: User | null,
): Promise<Access> {
  const community = await db.one<Community>(
    `select id, slug, name, game_id, visibility, owner_id from communities
      where ${'id' in ref ? 'id' : 'slug'} = $2 and deleted_at is null and ${SHOWN('owner_id')}`,
    [user?.id ?? null, 'id' in ref ? ref.id : ref.slug],
  );
  if (!community) throw notFound();
  const m = user
    ? await db.one<{
        status: 'active' | 'pending' | 'banned';
        permissions: string[];
        position: number;
        muted: boolean;
      }>(
        `select m.status, r.permissions, r.position, coalesce(m.timeout_until > now(), false) as muted
           from memberships m join community_roles r on r.id = m.role_id where m.community_id = $1 and m.user_id = $2`,
        [community.id, user.id],
      )
    : undefined;
  const owner = user?.id === community.owner_id;
  const staff = Boolean(user?.staff_role);
  const active = m?.status === 'active';
  return {
    community,
    status: m?.status ?? null,
    muted: Boolean(m?.muted) && !owner,
    position: owner || staff ? Number.MAX_SAFE_INTEGER : active ? (m?.position ?? 0) : -1,
    can: (p) =>
      owner ||
      // Equipe da plataforma modera qualquer comunidade, mas não publica nem administra em nome dela.
      (staff && p === 'moderate') ||
      (active && ((m?.permissions.includes(p) ?? false) || (m?.permissions.includes('administer') ?? false))),
  };
}
export function mustRead(a: Access, user: User | null): void {
  if (a.status === 'banned') throw forbidden('banned');
  if (a.community.visibility !== 'public' && a.status !== 'active' && !user?.staff_role) throw notFound();
}
export function mustCan(a: Access, p: Permission): void {
  if (a.status === 'banned') throw forbidden('banned');
  if (!a.can(p)) throw a.status === 'active' ? forbidden() : forbidden('join_first');
  if (a.muted) throw forbidden('timeout');
}
/** Sala sem evento que já acabou: fechada pelo anfitrião ou esquecida aberta. */
export const ROOM_OVER = (w: string) =>
  `(${w}.closed_at is not null or ${w}.active_at < now() - interval '${ROOM.idleHours} hours')`;
export const ALL_PERMISSIONS: readonly string[] = PERMISSIONS;

export async function conversationAccess(db: Db, id: string, user: User) {
  const conv = await db.one<{
    id: string;
    kind: 'channel' | 'dm' | 'group' | 'event' | 'room';
    community_id: string | null;
    event_id: string | null;
    room_id: string | null;
    name: string | null;
    slow_mode_seconds: number;
  }>(
    `select id, kind, community_id, event_id, room_id, name, slow_mode_seconds from conversations where id = $1 and deleted_at is null`,
    [id],
  );
  if (!conv) throw notFound();
  if (conv.community_id) {
    const access = await communityAccess(db, { id: conv.community_id }, user);
    if (access.status === 'banned') throw forbidden('banned');
    if (access.status !== 'active' && !user.staff_role)
      throw access.community.visibility === 'public' ? forbidden('join_first') : notFound();
    return { conv, access, moderator: access.can('moderate'), closed: false };
  }
  if (conv.event_id) {
    // Sala de evento: quem confirmou presença, enquanto puder ver o evento. O anfitrião modera.
    const e = await db.one<{
      host_id: string;
      community_id: string | null;
      joined: boolean;
      closed: boolean;
    }>(
      `select host_id, community_id, (canceled_at is not null or ends_at < now()) as closed,
              exists (select 1 from event_participants p where p.event_id = events.id and p.user_id = $2) as joined
         from events where id = $1`,
      [conv.event_id, user.id],
    );
    if (!e) throw notFound();
    const a = e.community_id ? await communityAccess(db, { id: e.community_id }, user) : null;
    if (a) mustRead(a, user);
    const host = e.host_id === user.id;
    if (!e.joined && !host) throw forbidden('join_event');
    return { conv, access: null, moderator: host || (a?.can('moderate') ?? false), closed: e.closed };
  }
  if (conv.room_id) {
    // Sala independente: quem entrou nela. Fechada ou parada há horas, fica só para leitura.
    const r = await db.one<{ host_id: string; visibility: string; joined: boolean; closed: boolean }>(
      `select w.host_id, w.visibility, ${ROOM_OVER('w')} as closed,
              exists (select 1 from conversation_members m where m.conversation_id = $2 and m.user_id = $3) as joined
         from watch_parties w where w.id = $1`,
      [conv.room_id, conv.id, user.id],
    );
    if (!r) throw notFound();
    if (!r.joined) throw r.visibility === 'public' ? forbidden('join_event') : notFound();
    return { conv, access: null, moderator: r.host_id === user.id, closed: r.closed };
  }
  // DMs e grupos: só participantes. Nem a equipe lê.
  if (
    !(await db.one('select 1 as ok from conversation_members where conversation_id = $1 and user_id = $2', [
      id,
      user.id,
    ]))
  )
    throw notFound();
  return { conv, access: null, moderator: false, closed: false };
}

export const blockedBetween = async (db: Db, a: string, b: string) =>
  Boolean(
    await db.one(
      `select 1 as ok from blocks where (blocker_id = $1 and blocked_id = $2) or (blocker_id = $2 and blocked_id = $1)`,
      [a, b],
    ),
  );
export const areFriends = async (db: Db, a: string, b: string) =>
  Boolean(
    await db.one(
      `select 1 as ok from friendships where user_a = least($1::uuid,$2::uuid) and user_b = greatest($1::uuid,$2::uuid) and status = 'accepted'`,
      [a, b],
    ),
  );

/** Notificação in-app: respeita preferências e bloqueios, não duplica e avisa em tempo real após o commit. */
export async function notify(
  c: Ctx,
  db: Db,
  userId: string,
  category: NotificationCategory,
  actorId: string | null,
  link: string,
  data: Record<string, unknown> = {},
  dedupeKey: string | null = null,
): Promise<void> {
  if (userId === actorId) return;
  const row = await db.one(
    `insert into notifications (user_id, category, actor_id, link, data, dedupe_key)
     select $1,$2,$3,$4,$5,$6
      where not exists (select 1 from notification_prefs where user_id = $1 and category = $2 and not enabled)
        and not exists (select 1 from blocks where blocker_id = $1 and blocked_id = $3)
     on conflict (user_id, dedupe_key) do nothing returning id`,
    [userId, category, actorId, link, JSON.stringify(data), dedupeKey],
  );
  if (!row) return;
  after(c, () => push(c, userId, { t: 'notify' }));
  const mail = await letters(c.env, db, [userId], { category, actorId, link, data });
  if (mail.length) after(c, () => deliver(c.env, mail));
}
/**
 * Chegou algo na fila de moderação: avisa quem pode decidir (até 20 pessoas). Enquanto houver um aviso igual por ler,
 * não manda outro, e nunca diz quem denunciou.
 */
export async function alertModerators(
  c: Ctx,
  db: Db,
  kind: 'report' | 'appeal',
  communityId: string | null,
  exceptId: string,
): Promise<void> {
  const action = `queue_${kind}`;
  const to = await db.q<{ id: string; slug: string | null; name: string | null }>(
    `select u.id, c.slug, c.name from users u left join communities c on c.id = $1
      where u.id <> $2 and case when $1::uuid is null then u.staff_role is not null
        else exists (select 1 from memberships m join community_roles r on r.id = m.role_id where m.community_id = $1
               and m.user_id = u.id and m.status = 'active' and r.permissions && '{moderate,administer}') end
        and not exists (select 1 from notifications n where n.user_id = u.id and n.category = 'moderation' and n.read_at is null
               and n.data->>'action' = $3 and n.data->>'community' is not distinct from c.name)
      order by u.id limit 20`,
    [communityId, exceptId, action],
  );
  for (const t of to)
    await notify(c, db, t.id, 'moderation', null, t.slug ? `/c/${t.slug}` : '/admin', {
      action,
      community: t.name,
    });
}
export async function push(c: Ctx, userId: string, event: object): Promise<void> {
  await c.env.HUBS?.getByName(userId).send(event);
}
export async function broadcast(c: Ctx, conversationId: string, event: object): Promise<void> {
  await c.env.ROOMS?.getByName(conversationId).send(event);
}
export const celebrateSoon = (c: Ctx, userId: string) => after(c, () => push(c, userId, { t: 'celebrate' }));

/** @menções: no máximo 10 por texto, só para quem pode ver o conteúdo. */
export async function mentioned(db: Db, text: string, communityId: string | null): Promise<string[]> {
  const handles = [...new Set([...text.matchAll(/(?:^|\s)@([a-z0-9_]{3,24})\b/g)].map((m) => m[1]))].slice(
    0,
    10,
  );
  if (!handles.length) return [];
  const rows = await db.q<{ id: string }>(
    `select u.id from users u where u.handle = any($1) and ($2::uuid is null or exists
       (select 1 from memberships m where m.community_id = $2 and m.user_id = u.id and m.status = 'active'))`,
    [handles, communityId],
  );
  return rows.map((r) => r.id);
}

export async function audit(
  db: Db,
  actor: User,
  action: string,
  target: string,
  opts: { communityId?: string | null; reason?: string | null; metadata?: object } = {},
): Promise<void> {
  await db.q(
    `insert into audit_events (actor_id, community_id, action, target, reason, metadata) values ($1,$2,$3,$4,$5,$6)`,
    [
      actor.id,
      opts.communityId ?? null,
      action,
      target,
      opts.reason ?? null,
      JSON.stringify(opts.metadata ?? {}),
    ],
  );
}
export function mustStaff(user: User, min: 'moderator' | 'admin' | 'super_admin'): void {
  const rank = { moderator: 1, admin: 2, super_admin: 3 };
  // 404: o painel não se anuncia para quem não é da equipe.
  if (!user.staff_role || rank[user.staff_role] < rank[min]) throw new ApiError(404, 'not_found');
}
