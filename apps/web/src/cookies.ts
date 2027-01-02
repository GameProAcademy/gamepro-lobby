import { useSyncExternalStore } from 'react';

/**
 * Escolha de cookies, a mesma do gamepro.gg (cookie `gp_consent` em .gamepro.gg, 6 meses).
 * Onde a lei pede permissão antes (UE, EEE, Reino Unido, Suíça), a medição só liga com o aceite. Nos demais países
 * começa ligada e pode ser desligada. País desconhecido pergunta antes.
 */
const ASK = new Set(
  (
    'AT BE BG HR CY CZ DK EE FI FR DE GR HU IE IT LV LT LU MT NL PL PT RO SK SI ES SE IS LI NO GB CH ' +
    'GP MQ GF RE YT MF AX GI GG JE IM'
  ).split(' '),
);
export type Choice = 'granted' | 'denied';
export type Region = 'ask' | 'open';
export interface Cookies {
  choice: Choice | null;
  region: Region | null;
}
export const regionOf = (trace: string): Region => {
  const country = /^loc=([A-Z]{2})$/m.exec(trace)?.[1];
  return country && country !== 'XX' && !ASK.has(country) ? 'open' : 'ask';
};
export const readChoice = (cookie: string): Choice | null =>
  (/(?:^|; )gp_consent=(granted|denied)/.exec(cookie)?.[1] as Choice | undefined) ?? null;
export const measures = ({ choice, region }: Cookies) => (choice ? choice === 'granted' : region === 'open');

/** Nome genérico da tela. Ids, perfis, convites, buscas e conversas nunca saem do Lobby. */
const KNOWN = new Set(
  (
    'discussions communities friends progress ranking assistant settings notifications play events watch games ' +
    'appeals search rules admin chat invite c t u lfg messages'
  ).split(' '),
);
const AREAS: Record<string, string[]> = { play: ['matches', 'teams', 'team'], watch: ['room'] };
export function screenOf(path: string): string {
  const [first = '', second = ''] = path.split('/').filter(Boolean);
  if (!first) return '/';
  if (!KNOWN.has(first)) return '/other';
  if (!second) return `/${first}`;
  return `/${first}/${AREAS[first]?.includes(second) ? second : ':id'}`;
}
/** De campanha só seguem os marcadores de origem; o resto do endereço fica. */
export function campaign(search: string): string {
  const q = new URLSearchParams();
  for (const [k, v] of new URLSearchParams(search))
    if (/^utm_(source|medium|campaign|content|term)$/.test(k)) q.set(k, v);
  return q.size ? `?${q}` : '';
}

let state: Cookies = { choice: null, region: null };
let open = false;
const heard = new Set<() => void>();
const tell = () => heard.forEach((f) => f());
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};
const put = (next: Partial<Cookies>) => {
  state = { ...state, ...next };
  tell();
};
export const useCookies = () => useSyncExternalStore(listen, () => state);
export const useCookieWindow = () => useSyncExternalStore(listen, () => open);
export const cookieWindow = (v: boolean) => {
  open = v;
  tell();
};

const shared = () => (/(^|\.)gamepro\.gg$/.test(location.hostname) ? '; domain=.gamepro.gg' : '');
export function choose(choice: Choice) {
  const secure = location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `gp_consent=${choice}; path=/; max-age=15552000; samesite=lax${shared()}${secure}`;
  if (choice === 'denied')
    for (const c of document.cookie.split('; ')) {
      const name = c.split('=')[0] ?? '';
      if (!name.startsWith('_ga')) continue;
      for (const where of ['', shared(), `; domain=${location.hostname}`])
        document.cookie = `${name}=; path=/; max-age=0${where}`;
    }
  open = false;
  put({ choice });
}
/** O país vem da própria Cloudflare, no mesmo endereço do Lobby. */
export async function startCookies() {
  state = { ...state, choice: readChoice(document.cookie) };
  tell();
  let trace = '';
  try {
    const r = await fetch('/cdn-cgi/trace', { signal: AbortSignal.timeout(4000) });
    if (r.ok) trace = await r.text();
  } catch {
    // Sem resposta, vale a regra mais cuidadosa.
  }
  put({ region: regionOf(trace) });
}
