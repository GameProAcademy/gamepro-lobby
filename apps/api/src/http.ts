import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { z } from 'zod';
import type { Db } from './db';
import type { Env } from './env';

export interface User {
  id: string;
  sub: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  locale: string;
  staff_role: 'moderator' | 'admin' | 'super_admin' | null;
  suspended_until: Date | null;
  ai_enabled: boolean;
  human_until: Date | null;
  presence: string;
  is_private: boolean;
}
export type App = {
  Bindings: Env;
  Variables: { db: Db; user: User | null; after: (() => Promise<unknown>)[] };
};
export type Ctx = Context<App>;

/** Erro com código estável; a interface traduz o código. */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
  ) {
    super(code);
  }
}
export const notFound = () => new ApiError(404, 'not_found');
export const forbidden = (code = 'forbidden') => new ApiError(403, code);

export function me(c: Ctx): User {
  const user = c.get('user');
  if (!user) throw new ApiError(401, 'login_required');
  return user;
}

/** Quem publica, reage ou responde está online, mesmo com a conexão ao vivo caída. No máximo um sinal a cada dois minutos. */
const told = new Map<string, number>();
export function seen(c: Ctx, user: User, now = false): void {
  const last = told.get(user.id) ?? 0;
  if (!c.env.BOARD || (!now && Date.now() - last < 120_000)) return;
  if (told.size > 5000) told.clear();
  told.set(user.id, Date.now());
  // Lido só na hora de enviar: se este mesmo pedido mudou o status, vale o novo.
  after(c, async () => c.env.BOARD?.getByName('all').beat(user.id, user.presence, user.is_private));
}

/** Usuário apto a escrever: autenticado, não suspenso e dentro do limite de escrita. */
export async function writer(c: Ctx): Promise<User> {
  const user = me(c);
  if (user.suspended_until && user.suspended_until > new Date()) throw forbidden('suspended');
  if (c.env.RL_WRITE && !(await c.env.RL_WRITE.limit({ key: user.id })).success)
    throw new ApiError(429, 'rate_limited');
  seen(c, user);
  return user;
}

export async function body<S extends z.ZodType>(c: Ctx, schema: S): Promise<z.output<S>> {
  const raw: unknown = await c.req.json().catch(() => {
    throw new ApiError(400, 'invalid_json');
  });
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new ApiError(422, 'invalid_input');
  return parsed.data;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function uuid(value: string | undefined): string {
  if (!value || !UUID.test(value)) throw notFound();
  return value;
}
export function int(value: string | undefined): number {
  const n = Number(value);
  if (!Number.isSafeInteger(n) || n < 1) throw notFound();
  return n;
}
/** Efeitos em tempo real só depois do commit e sem atrasar a resposta. */
export const after = (c: Ctx, fn: () => Promise<unknown>) => void c.get('after').push(fn);

/**
 * "Ver só no meu idioma": nulo para quem não ligou (ou é visitante), e aí nada é filtrado.
 * Subconsulta sem relação com a linha: o banco a resolve uma vez por consulta.
 */
export const OWN_LANGUAGE = (viewer = '$1') =>
  `(select locale from users where id = ${viewer} and own_language)`;
/** O que a pessoa publicou sempre aparece para ela, em qualquer idioma. */
export const IN_MY_LANGUAGE = (lang: string, author: string, viewer = '$1') =>
  `(${author} = ${viewer} or coalesce(${lang} = ${OWN_LANGUAGE(viewer)}, true))`;
/** Quem foi chamado pelo nome precisa ler, mesmo noutro idioma: o aviso leva até ali. */
export const NAMES_ME = (body: string, viewer = '$1') =>
  `coalesce(strpos(lower(${body}), '@' || (select handle from users where id = ${viewer})) > 0, false)`;

export const USER_CARD = (u: string) =>
  `json_build_object('id', ${u}.id, 'handle', ${u}.handle, 'name', ${u}.display_name, 'avatar', ${u}.avatar_url,
    'level', coalesce((select level from user_progress up where up.user_id = ${u}.id), 1),
    'medal', coalesce((select medal from user_progress up where up.user_id = ${u}.id), 0),
    'pass', ${u}.pass is not distinct from 'subscriber')`;
