import { IMAGES } from '@lobby/shared';
import type { Hono } from 'hono';
import { communityAccess, conversationAccess, mustRead } from '../access';
import { connect, type Db } from '../db';
import type { Env } from '../env';
import { publisher } from '../human';
import { ApiError, me, notFound, uuid, type App, type User } from '../http';
import { cleanImage } from '../image';

type Target = 'message' | 'topic' | 'reply' | 'community' | 'event' | 'game';
/** Imagens de um conteúdo, na ordem escolhida. `ref` é uma expressão SQL nossa, nunca texto de usuário. */
export const IMAGES_OF = (target: Target, ref: string) =>
  `(select coalesce(json_agg(json_build_object('id', i.id, 'width', i.width, 'height', i.height) order by i.position), '[]')
      from images i where i.${target}_id = ${ref})`;

/** Vincula imagens já enviadas pela própria pessoa e ainda soltas. Qualquer outra faz a publicação inteira falhar. */
export async function attach(db: Db, user: User, ids: string[], target: Target, id: number | string) {
  if (!ids.length) return;
  const unique = [...new Set(ids)];
  const done = await db.q(
    `update images set ${target}_id = $3, position = array_position($1::uuid[], id)
      where id = any($1::uuid[]) and owner_id = $2
        and num_nonnulls(message_id, topic_id, reply_id, community_id, event_id, game_id) = 0 returning id`,
    [unique, user.id, id],
  );
  if (done.length !== unique.length) throw new ApiError(422, 'image_gone');
}

interface ImageRow {
  id: string;
  owner_id: string;
  mime: string;
  message_id: number | null;
  topic_id: number | null;
  reply_id: number | null;
  community_id: string | null;
  event_id: string | null;
  game_id: string | null;
}
/** Quem pode ver a imagem é quem pode ver o conteúdo onde ela está. */
async function mustSee(db: Db, i: ImageRow, user: User | null) {
  if (i.message_id) {
    const m = await db.one<{ conversation_id: string }>(
      'select conversation_id from messages where id = $1 and deleted_at is null',
      [i.message_id],
    );
    if (!m || !user) throw notFound();
    // Mensagem denunciada: quem denunciou entregou o conteúdo à equipe, inclusive em DM.
    if (
      user.staff_role &&
      (await db.one(
        `select 1 as ok from reports where target_type = 'message' and target_id = $1 and status = 'open'`,
        [String(i.message_id)],
      ))
    )
      return;
    await conversationAccess(db, m.conversation_id, user);
  } else if (i.topic_id || i.reply_id) {
    const t = await db.one<{ community_id: string }>(
      i.topic_id
        ? 'select community_id from topics where id = $1 and deleted_at is null'
        : `select t.community_id from replies r join topics t on t.id = r.topic_id
            where r.id = $1 and r.deleted_at is null and t.deleted_at is null`,
      [i.topic_id ?? i.reply_id],
    );
    if (!t) throw notFound();
    mustRead(await communityAccess(db, { id: t.community_id }, user), user);
  } else if (i.community_id) {
    // A capa faz parte do cartão, que comunidades privadas também mostram na lista.
    const a = await communityAccess(db, { id: i.community_id }, user);
    if (a.community.visibility !== 'private' || a.status === 'banned') mustRead(a, user);
  } else if (i.event_id) {
    const e = await db.one<{ community_id: string | null }>('select community_id from events where id = $1', [
      i.event_id,
    ]);
    if (!e) throw notFound();
    if (e.community_id) mustRead(await communityAccess(db, { id: e.community_id }, user), user);
    // A capa de um jogo é pública, como a página dele.
  } else if (!i.game_id && i.owner_id !== user?.id) throw notFound();
}

export function imageRoutes(app: Hono<App>) {
  app.post('/api/images', async (c) => {
    const user = await publisher(c);
    const bucket = c.env.IMAGES;
    if (!bucket) throw new ApiError(503, 'images_off');
    const img = cleanImage(new Uint8Array(await c.req.arrayBuffer()));
    if (!img) throw new ApiError(422, 'image_invalid');
    if (Math.max(img.width, img.height) > IMAGES.maxSide || img.data.length > IMAGES.maxBytes)
      throw new ApiError(413, 'image_large');
    const db = c.get('db');
    const row = await db.tx(async (db) => {
      // Uma reserva por vez: sem isto, envios simultâneos passariam juntos pelo teto.
      await db.q('select pg_advisory_xact_lock(710002)');
      const use = await db.one<{ total: number; mine: number; today: number }>(
        `select coalesce(sum(bytes), 0)::bigint as total,
                coalesce(sum(bytes) filter (where owner_id = $1), 0)::bigint as mine,
                count(*) filter (where owner_id = $1 and created_at > now() - interval '1 day') as today
           from images`,
        [user.id],
      );
      if (!use || use.total + img.data.length > IMAGES.totalBytes) throw new ApiError(507, 'images_full');
      // A administração cadastra as capas dos jogos em lote; o teto total continua valendo.
      if (
        use.today >= IMAGES.perDay * (user.staff_role && user.staff_role !== 'moderator' ? 5 : 1) ||
        use.mine + img.data.length > IMAGES.perUserBytes
      )
        throw new ApiError(429, 'image_quota');
      return db.one<{ id: string }>(
        'insert into images (owner_id, mime, width, height, bytes) values ($1,$2,$3,$4,$5) returning id',
        [user.id, img.mime, img.width, img.height, img.data.length],
      );
    });
    const id = row?.id ?? '';
    try {
      await bucket.put(id, img.data, { httpMetadata: { contentType: img.mime } });
    } catch (err) {
      await db.q('delete from images where id = $1', [id]);
      throw err;
    }
    return c.json({ image: { id, width: img.width, height: img.height } }, 201);
  });

  app.delete('/api/images/:id', async (c) => {
    // Só descarta a que ainda não foi publicada; a limpeza diária apaga o arquivo.
    const user = me(c);
    await c.get('db').q(
      `update images set created_at = 'epoch' where id = $1 and owner_id = $2
           and num_nonnulls(message_id, topic_id, reply_id, community_id, event_id, game_id) = 0`,
      [uuid(c.req.param('id')), user.id],
    );
    return c.json({ ok: true });
  });

  app.get('/media/:id', async (c) => {
    const db = c.get('db');
    const row = await db.one<ImageRow>(
      'select id, owner_id, mime, message_id, topic_id, reply_id, community_id, event_id, game_id from images where id = $1',
      [uuid(c.req.param('id'))],
    );
    if (!row) throw notFound();
    await mustSee(db, row, c.get('user'));
    // Só no navegador de quem viu, e por pouco tempo: perdeu o acesso, a cópia vence.
    const headers = {
      'cache-control': 'private, max-age=3600',
      etag: `"${row.id}"`,
      'cross-origin-resource-policy': 'same-origin',
    };
    if (c.req.header('if-none-match') === headers.etag) return c.body(null, 304, headers);
    const file = await c.env.IMAGES?.get(row.id);
    if (!file) throw notFound();
    return c.body(file.body, 200, {
      ...headers,
      'content-type': row.mime,
      'content-length': String(file.size),
    });
  });
}

/** Diária: apaga imagens soltas há um dia e as de conteúdo removido há 30 (prazo para análise de denúncias). */
export async function purgeImages(env: Env) {
  if (!env.IMAGES) return 0;
  const { db, close } = await connect(env.DATABASE_URL);
  try {
    const old = await db.q<{ id: string }>(
      `select i.id from images i
         left join messages m on m.id = i.message_id
         left join replies r on r.id = i.reply_id
         left join topics t on t.id = coalesce(i.topic_id, r.topic_id)
         left join conversations v on v.id = m.conversation_id
         left join communities c on c.id = coalesce(i.community_id, t.community_id, v.community_id)
        where (num_nonnulls(i.message_id, i.topic_id, i.reply_id, i.community_id, i.event_id, i.game_id) = 0 and i.created_at < now() - interval '1 day')
           or least(m.deleted_at, r.deleted_at, t.deleted_at, c.deleted_at) < now() - interval '30 days'
           -- Capa: enquanto alguma data da série estiver por vir ou for recente, fica.
           or (i.event_id is not null and not exists (select 1 from events e left join communities ec on ec.id = e.community_id
                 where e.cover = i.id and least(e.canceled_at, e.ends_at, ec.deleted_at) > now() - interval '30 days'))
        limit 300`,
    );
    if (!old.length) return 0;
    const ids = old.map((o) => o.id);
    // Primeiro a cópia de 14 dias, em levas (o plano gratuito limita chamadas por execução). Sem cópia, não apaga.
    if (env.TRASH) {
      const { IMAGES: from, TRASH: to } = env;
      for (let i = 0; i < ids.length; i += 10)
        await Promise.all(
          ids.slice(i, i + 10).map(async (id) => {
            const file = await from.get(id);
            if (file) await to.put(id, file.body, { httpMetadata: file.httpMetadata });
          }),
        );
    }
    // Arquivo antes da linha: se falhar no meio, a linha continua contando no teto e a próxima rodada repete.
    await env.IMAGES.delete(ids);
    await db.q('delete from images where id = any($1::uuid[])', [ids]);
    return ids.length;
  } finally {
    await close();
  }
}
