import { useSyncExternalStore } from 'react';

/** O mesmo aviso do gamepro.gg: a medição fica desligada até a pessoa permitir, em qualquer país. */
export type Choice = 'granted' | 'denied';
const KEY = 'gp_hub_consent';

/**
 * Vale a resposta guardada neste aparelho. O cookie `gp_consent` é da manhã de 02/01/2027, quando a medição começava
 * ligada em alguns países: dele só se aproveita a recusa.
 */
export const readChoice = (kept: string | null, cookie: string): Choice | null => {
  if (kept === 'granted' || kept === 'denied') return kept;
  return /(?:^|; )gp_consent=denied/.test(cookie) ? 'denied' : null;
};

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

const saved = () => {
  try {
    return readChoice(localStorage.getItem(KEY), document.cookie);
  } catch {
    return null;
  }
};
let choice: Choice | null = saved();
const heard = new Set<() => void>();
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};
export const useChoice = () => useSyncExternalStore(listen, () => choice);
export function choose(next: Choice) {
  choice = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    // Sem armazenamento, a resposta vale até fechar a página.
  }
  heard.forEach((f) => f());
}
