import type { Clock, Room, UserHub } from './realtime';

export interface Env {
  DATABASE_URL: string;
  APP_ORIGIN: string;
  OIDC_ISSUER: string;
  OIDC_CLIENT_ID: string;
  /** `sub` do GamePro ID (separados por vírgula) que entram como super_admin do Lobby. */
  SUPER_ADMIN_SUBS: string;
  FOUNDER_UNTIL: string;
  INDEXABLE?: string;
  /** Commit publicado; o smoke espera por ele. */
  VERSION?: string;
  ASSETS?: Fetcher;
  ROOMS?: DurableObjectNamespace<Room>;
  CLOCKS?: DurableObjectNamespace<Clock>;
  HUBS?: DurableObjectNamespace<UserHub>;
  IMAGES?: R2Bucket;
  /** Workers AI (binding `AI`), só com o que usamos. */
  AI?: { run(model: string, input: object, options?: object): Promise<unknown> };
  /** Par VAPID em JWK (segredo). Sem ela, os avisos no aparelho ficam desligados. */
  VAPID_KEY?: string;
  RL_WRITE?: RateLimit;
  RL_AUTH?: RateLimit;
}
