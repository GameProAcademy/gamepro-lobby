import { noticeText, type Locale, type NotificationCategory } from '@lobby/shared';
import { importJWK, SignJWT, type JWK } from 'jose';
import { connect, type Db } from './db';
import type { Env } from './env';

export interface Device {
  endpoint: string;
  p256dh: string;
  auth: string;
}
export interface Letter {
  device: Device;
  payload: { title: string; body: string; link: string; tag: string };
  /** Segundos que o serviço guarda se o aparelho estiver desligado. */
  ttl: number;
}
/** O plano gratuito permite 50 chamadas externas por execução. */
const MAX_LETTERS = 45;

/** Só os serviços oficiais dos navegadores: o endereço vem do cliente e o Worker não pode virar ponte para outro lugar. */
export function pushService(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !url.port &&
    !url.username &&
    /^(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*notify\.windows\.com)$/.test(
      url.hostname,
    )
  );
}

const text = new TextEncoder();
const unb64 = (s: string) =>
  Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));
const b64 = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replaceAll('=', '');
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
};
const EC = { name: 'ECDH', namedCurve: 'P-256' } as const;
async function hkdf(salt: Uint8Array, secret: Uint8Array, info: Uint8Array, bytes: number) {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8),
  );
}

/** Cifra para o aparelho (RFC 8291, aes128gcm): o serviço de entrega não lê o aviso. `fixed` só nos testes. */
export async function seal(
  message: string,
  device: Pick<Device, 'p256dh' | 'auth'>,
  fixed?: { salt: Uint8Array; pair: CryptoKeyPair },
): Promise<Uint8Array> {
  const pair = fixed?.pair ?? ((await crypto.subtle.generateKey(EC, true, ['deriveBits'])) as CryptoKeyPair);
  const salt = fixed?.salt ?? crypto.getRandomValues(new Uint8Array(16));
  const theirs = unb64(device.p256dh);
  const ours = new Uint8Array((await crypto.subtle.exportKey('raw', pair.publicKey)) as ArrayBuffer);
  const publicKey = await crypto.subtle.importKey('raw', theirs, EC, false, []);
  const shared = new Uint8Array(
    // O tipo do Workers chama de `$public` o que o runtime espera como `public`.
    await crypto.subtle.deriveBits(
      { name: 'ECDH', public: publicKey } as unknown as SubtleCryptoDeriveKeyAlgorithm,
      pair.privateKey,
      256,
    ),
  );
  const secret = await hkdf(
    unb64(device.auth),
    shared,
    join(text.encode('WebPush: info\0'), theirs, ours),
    32,
  );
  const key = await crypto.subtle.importKey(
    'raw',
    await hkdf(salt, secret, text.encode('Content-Encoding: aes128gcm\0'), 16),
    'AES-GCM',
    false,
    ['encrypt'],
  );
  const iv = await hkdf(salt, secret, text.encode('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text.encode(message), Uint8Array.of(2))),
  );
  return join(salt, Uint8Array.of(0, 0, 16, 0, ours.length), ours, body);
}

const keyOf = (env: Env) => (env.VAPID_KEY ? (JSON.parse(env.VAPID_KEY) as JWK) : null);
/** Chave pública que o navegador usa para aceitar avisos só do Lobby. */
export function publicKey(env: Env): string | null {
  const k = keyOf(env);
  return k?.x && k.y ? b64(join(Uint8Array.of(4), unb64(k.x), unb64(k.y))) : null;
}

/** Monta os avisos de quem ligou este recurso. O status "Ocupado" segura; reações não valem uma interrupção. */
export async function letters(
  env: Env,
  db: Db,
  users: string[],
  n: {
    category: NotificationCategory;
    actorId: string | null;
    link: string;
    data: Record<string, unknown>;
  },
): Promise<Letter[]> {
  if (!env.VAPID_KEY || n.category === 'reaction' || !users.length) return [];
  const rows = await db.q<Device & { locale: Locale; actor: string | null }>(
    `select d.endpoint, d.p256dh, d.auth, u.locale, (select display_name from users where id = $2) as actor
       from push_devices d join users u on u.id = d.user_id join sessions s on s.token_hash = d.session
      where d.user_id = any($1::uuid[]) and s.expires_at > now() and u.presence <> 'busy'
        and (u.suspended_until is null or u.suspended_until < now()) order by d.created_at desc limit ${MAX_LETTERS}`,
    [users, n.actorId],
  );
  const about = [n.data.title, n.data.reason, n.data.community].find((x) => typeof x === 'string') ?? '';
  return rows.map(({ locale, actor, ...device }) => ({
    device,
    payload: {
      title: [actor, noticeText(locale, n)].filter(Boolean).join(' '),
      body: about.slice(0, 160),
      link: n.link,
      tag: `${n.category}:${n.link}`,
    },
    ttl: n.data.soon ? 900 : 86_400,
  }));
}

export async function deliver(env: Env, list: Letter[]): Promise<void> {
  const jwk = keyOf(env);
  if (!jwk || !list.length) return;
  const key = await importJWK(jwk, 'ES256');
  const mine = publicKey(env) ?? '';
  const gone: string[] = [];
  let failed = 0;
  const answers: number[] = [];
  await Promise.all(
    list.slice(0, MAX_LETTERS).map(async ({ device, payload, ttl }) => {
      try {
        const token = await new SignJWT({ sub: env.APP_ORIGIN })
          .setProtectedHeader({ alg: 'ES256', typ: 'JWT' })
          .setAudience(new URL(device.endpoint).origin)
          .setExpirationTime('12h')
          .sign(key);
        const res = await fetch(device.endpoint, {
          method: 'POST',
          headers: {
            authorization: `vapid t=${token}, k=${mine}`,
            'content-encoding': 'aes128gcm',
            'content-type': 'application/octet-stream',
            ttl: String(ttl),
            // "normal" deixa o Android segurar o aviso até a pessoa mexer no celular. Reação, que poderia esperar, não vem aqui.
            urgency: 'high',
          },
          body: await seal(JSON.stringify(payload), device),
          redirect: 'manual',
        });
        // Desinstalou, bloqueou ou limpou o navegador: o endereço morreu.
        if (res.status === 404 || res.status === 410) gone.push(device.endpoint);
        else if (!res.ok) failed++;
        answers.push(res.status);
      } catch {
        failed++;
      }
    }),
  );
  // Só contagem e código da resposta: nem endereço, nem conteúdo.
  console.log(JSON.stringify({ at: 'push', sent: list.length, failed, gone: gone.length, answers }));
  if (!gone.length) return;
  const { db, close } = await connect(env.DATABASE_URL);
  try {
    await db.q('delete from push_devices where endpoint = any($1)', [gone]);
  } finally {
    await close();
  }
}
