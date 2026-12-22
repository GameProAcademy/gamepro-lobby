import { connect } from './db';
import type { Env } from './env';
import { deliver, letters } from './push';

export const REMIND_BEFORE = 15 * 60_000;
/** Marca o alarme do evento. Um alarme por evento não custa nada parado e deixa o banco dormir. */
export async function scheduleReminder(env: Env, eventId: string, startsAt: string | Date) {
  const start = new Date(startsAt).getTime();
  const at = start - REMIND_BEFORE > Date.now() ? start - REMIND_BEFORE : start;
  if (at > Date.now()) await env.CLOCKS?.getByName(eventId).wake(eventId, at);
}

/** Avisa quem confirmou presença. Repetir não duplica: a chave do aviso é o próprio evento. */
export async function remind(env: Env, eventId: string) {
  const { db, close } = await connect(env.DATABASE_URL);
  try {
    const told = await db.q<{ user_id: string; link: string; data: Record<string, unknown> }>(
      `insert into notifications (user_id, category, actor_id, link, data, dedupe_key)
       select p.user_id, 'event', null, case when w.event_id is null then '/events/' else '/watch/' end || e.id,
              json_build_object('title', e.title, 'soon', true), 'remind:' || e.id
         from events e join event_participants p on p.event_id = e.id left join watch_parties w on w.event_id = e.id
         left join communities c on c.id = e.community_id
        where e.id = $1 and e.canceled_at is null and e.ends_at > now() and c.deleted_at is null
          and not exists (select 1 from notification_prefs f where f.user_id = p.user_id and f.category = 'event' and not f.enabled)
          and not exists (select 1 from memberships m where m.community_id = e.community_id and m.user_id = p.user_id and m.status = 'banned')
       on conflict (user_id, dedupe_key) do nothing returning user_id, link, data`,
      [eventId],
    );
    await Promise.allSettled(told.map(async (t) => env.HUBS?.getByName(t.user_id).send({ t: 'notify' })));
    const [one] = told;
    if (one)
      await deliver(
        env,
        await letters(
          env,
          db,
          told.map((t) => t.user_id),
          { category: 'event', actorId: null, link: one.link, data: one.data },
        ),
      );
    return told.length;
  } finally {
    await close();
  }
}
