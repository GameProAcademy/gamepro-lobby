import { connect, type Db } from './db';
import type { Env } from './env';
import { after, type Ctx } from './http';

/**
 * A foto é uma só no ecossistema e mora no GamePro ID, em /avatars/<GamePro ID>.webp. O Lobby guarda só o endereço com a
 * versão. Ele se atualiza no login, quando a pessoa troca a foto, quando o GamePro ID avisa e na volta de uma ausência.
 */
export async function syncPhoto(
  env: Env,
  db: Db,
  user: { id: string; gamepro_id: string | null },
): Promise<string | null | undefined> {
  if (!user.gamepro_id || !/^[A-Za-z0-9]{6}$/.test(user.gamepro_id)) return undefined;
  const base = `${env.OIDC_ISSUER}/avatars/${user.gamepro_id}.webp`;
  // Endereço único a cada consulta: nenhum cache no caminho devolve a foto antiga.
  const res = await fetch(`${base}?v=now-${Date.now()}`, { signal: AbortSignal.timeout(8000) }).catch(
    () => null,
  );
  await res?.body?.cancel();
  // Fora do ar não é "sem foto": fica como está.
  if (!res || (!res.ok && res.status !== 404)) return undefined;
  const version = /[0-9a-f]{16}/.exec(res.headers.get('etag') ?? '')?.[0] ?? Date.now().toString(36);
  const url = res.ok ? `${base}?v=${version}` : null;
  await db.q('update users set avatar_url = $2 where id = $1 and avatar_url is distinct from $2', [
    user.id,
    url,
  ]);
  return url;
}
/** Depois da resposta, com conexão própria: a do pedido já fechou. */
export const syncPhotoLater = (c: Ctx, user: { id: string; gamepro_id: string | null }) =>
  after(c, async () => {
    const { db, close } = await connect(c.env.DATABASE_URL);
    try {
      await syncPhoto(c.env, db, user);
    } finally {
      await close();
    }
  });
