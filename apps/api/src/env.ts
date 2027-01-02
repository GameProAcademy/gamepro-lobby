import type { Board, Clock, Room, UserHub } from './realtime';

export interface Env {
  DATABASE_URL: string;
  APP_ORIGIN: string;
  OIDC_ISSUER: string;
  OIDC_CLIENT_ID: string;
  /** `sub` do GamePro ID (separados por vírgula) que entram como super_admin do Lobby. */
  SUPER_ADMIN_SUBS: string;
  /** "on": o GamePro ID aceita a foto enviada pelo Lobby. Senão, o botão leva à página da conta. */
  PHOTO_UPLOAD?: string;
  FOUNDER_UNTIL: string;
  INDEXABLE?: string;
  /** Commit publicado; o smoke espera por ele. */
  VERSION?: string;
  ASSETS?: Fetcher;
  ROOMS?: DurableObjectNamespace<Room>;
  CLOCKS?: DurableObjectNamespace<Clock>;
  HUBS?: DurableObjectNamespace<UserHub>;
  BOARD?: DurableObjectNamespace<Board>;
  IMAGES?: R2Bucket;
  /** Workers AI (binding `AI`), só com o que usamos. */
  AI?: { run(model: string, input: object, options?: object): Promise<unknown> };
  /** Par VAPID em JWK (segredo). Sem ela, os avisos no aparelho ficam desligados. */
  VAPID_KEY?: string;
  /** Turnstile: chave pública (vars), segredo do Worker e, só nos testes, outro endereço de conferência. */
  TURNSTILE_SITEKEY?: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_URL?: string;
  /** Chave do KLIPY (GIFs). Sem ela, o botão de GIF não aparece. */
  KLIPY_KEY?: string;
  /** "all" libera a busca de GIFs para todos; qualquer outro valor, só para a equipe (chave de teste: 100 chamadas por hora). */
  GIFS?: string;
  /** Imagens apagadas ficam aqui por 14 dias (regra do bucket), o mesmo prazo das cópias do banco. */
  TRASH?: R2Bucket;
  RL_WRITE?: RateLimit;
  RL_AUTH?: RateLimit;
  RL_SEARCH?: RateLimit;
  RL_VISITOR?: RateLimit;
}
