import { emotesIn, ownsEmote, type Owner } from '@lobby/shared';
import type { Db } from './db';
import { ApiError } from './http';

export const ownerOf = async (db: Db, userId: string): Promise<Owner> =>
  (await db.one<Owner>(
    `select coalesce(p.level, 1) as level, u.pass is not distinct from 'subscriber' as pass
       from users u left join user_progress p on p.user_id = u.id where u.id = $1`,
    [userId],
  )) ?? { level: 1, pass: false };

/** Só quem tem o pacote o usa. Numa edição, o que já estava no texto continua valendo. */
export async function mustOwnEmotes(db: Db, userId: string, text: string, before = ''): Promise<void> {
  const had = new Set(emotesIn(before).map((e) => e.id));
  const fresh = emotesIn(text).filter((e) => !had.has(e.id));
  if (!fresh.length) return;
  const who = await ownerOf(db, userId);
  if (!fresh.every((e) => ownsEmote(e, who))) throw new ApiError(403, 'emote_locked');
}
