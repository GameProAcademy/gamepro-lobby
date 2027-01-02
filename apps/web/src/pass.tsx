import { passFor, passUrl, PASS_SUBJECTS, type PassSubject } from '@lobby/shared';
import { useQuery } from '@tanstack/react-query';
import { ArrowUpRight, X } from 'lucide-react';
import { use, useSyncExternalStore } from 'react';
import { useMe } from './api';
import { LocaleContext, useT } from './i18n';
import { ToastContext } from './ui';

const KEY = 'lobby.pass';
const WEEK = 7 * 86_400_000;
/** `all`: a pessoa disse que já tem o Passe. Os lugares guardam até quando ficam escondidos. */
type Hidden = { all?: boolean } & Record<string, number | boolean | undefined>;
const heard = new Set<() => void>();
let raw: string | null = null;
try {
  raw = localStorage.getItem(KEY);
} catch {
  // Sem armazenamento, vale só nesta visita.
}
const read = (): Hidden => {
  try {
    return (JSON.parse(raw ?? '{}') ?? {}) as Hidden;
  } catch {
    return {};
  }
};
function hide(what: Hidden) {
  raw = JSON.stringify({ ...read(), ...what });
  try {
    localStorage.setItem(KEY, raw);
  } catch {
    // Idem.
  }
  heard.forEach((f) => f());
}
const listen = (f: () => void) => {
  heard.add(f);
  return () => void heard.delete(f);
};

/** Dias grátis em vigor, direto do GamePro ID. Desligados lá, somem daqui. */
function useTrial(on: boolean): number {
  const q = useQuery({
    queryKey: ['pass-offer'],
    enabled: on,
    staleTime: Infinity,
    retry: false,
    queryFn: async () => {
      const r = await fetch('https://id.gamepro.gg/offer.json', {
        credentials: 'omit',
        signal: AbortSignal.timeout(5000),
      });
      const v = (await r.json()) as { trial_days?: unknown };
      return typeof v.trial_days === 'number' && v.trial_days > 0 ? v.trial_days : 0;
    },
  });
  return q.data ?? 0;
}

/** Um assunto por dia nas telas sem conversa. */
export const day = () => Math.floor(Date.now() / 86_400_000);

/** Robô próprio, nas cores da GamePro. */
function Bot({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden className="shrink-0">
      <rect width="48" height="48" rx="24" fill="#1c2a14" />
      <path d="M24 7v6" stroke="#a4ee65" strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="24" cy="6.5" r="2.5" fill="#a4ee65" className="motion-safe:animate-pulse" />
      <path d="M7 24v6M41 24v6" stroke="#a4ee65" strokeWidth="3.5" strokeLinecap="round" />
      <rect x="10" y="13" width="28" height="24" rx="8" fill="#a4ee65" />
      <rect x="14" y="18" width="20" height="11" rx="5.5" fill="#0e1410" />
      <circle cx="19.5" cy="23.5" r="2.2" fill="#a4ee65" />
      <circle cx="28.5" cy="23.5" r="2.2" fill="#a4ee65" />
      <path d="M20 32.5q4 2.5 8 0" fill="none" stroke="#0e1410" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Indicação do Passe, na voz do robô e sempre identificada como da GamePro: não é publicação de ninguém,
 * não entra na contagem de respostas nem no banco.
 */
export function PassHint({
  place,
  game,
  text = '',
  seed = 0,
  subject,
  as: Box = 'div',
  compact = false,
}: {
  place: 'topic' | 'chat' | 'community' | 'game' | 'home' | 'team' | 'ai';
  game: string | null;
  text?: string | readonly string[];
  seed?: number;
  subject?: PassSubject;
  as?: 'div' | 'li';
  compact?: boolean;
}) {
  const t = useT();
  const { locale } = use(LocaleContext);
  const toast = use(ToastContext);
  useSyncExternalStore(listen, () => raw);
  const off = read();
  const covered = useMe()?.covered === true;
  const pick = subject ?? passFor(game, text, seed);
  const on = pick !== null && !covered && !off.all && !(Number(off[place]) > Date.now());
  const days = useTrial(on);
  if (!on || !pick) return null;
  const { product } = PASS_SUBJECTS[pick];
  return (
    <Box
      data-pass={pick}
      className={`relative rounded-xl border border-lime/35 bg-lime/[.06] ${compact ? 'my-3 p-3' : 'p-4'}`}
    >
      <div className="flex gap-3">
        <Bot size={compact ? 40 : 44} />
        <div className="min-w-0 flex-1">
          <p className="pr-9 leading-tight">
            <span className="font-medium text-lime">{t('passBot')}</span>
            <span className="block text-sm text-dim">{t('passTag')}</span>
          </p>
          <p className="mt-2 font-display text-lg leading-snug font-medium">{t(`pass_${pick}`)}</p>
          <p className="mt-1 max-w-[62ch]">{t(`passText_${pick}`)}</p>
          <p className="mt-2 max-w-[62ch] text-sm text-dim">
            {days > 0 ? `${days} ${t('passTrial')}` : t('passIncludes')}
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
            <a className="btn-main" href={passUrl(pick, locale, place)} target="_blank" rel="noopener">
              {t(`passGo_${product}`)}
              <ArrowUpRight size={17} aria-hidden />
            </a>
            <button
              type="button"
              className="min-h-11 text-sm text-dim hover:text-text"
              onClick={() => {
                hide({ all: true });
                toast(t('passHidden'));
              }}
            >
              {t('passHave')}
            </button>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="icon-btn absolute top-1 right-1"
        aria-label={t('passHide')}
        title={t('passHide')}
        onClick={() => hide({ [place]: Date.now() + WEEK })}
      >
        <X size={17} />
      </button>
    </Box>
  );
}
