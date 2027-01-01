import { emotesIn } from '@lobby/shared';
import type { Db } from './db';
import { ApiError } from './http';

export const levelOf = async (db: Db, userId: string) =>
  (await db.one<{ level: number }>('select level from user_progress where user_id = $1', [userId]))?.level ??
  1;

/** Só quem chegou ao nível usa o pacote. Numa edição, o que já estava no texto continua valendo. */
export async function mustOwnEmotes(db: Db, userId: string, text: string, before = ''): Promise<void> {
  const had = new Set(emotesIn(before).map((e) => e.id));
  const need = Math.max(
    0,
    ...emotesIn(text)
      .filter((e) => !had.has(e.id))
      .map((e) => e.level),
  );
  if (need && (await levelOf(db, userId)) < need) throw new ApiError(403, 'emote_locked');
}
