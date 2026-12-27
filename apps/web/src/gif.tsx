import type { Gif, Locale } from '@lobby/shared';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Pause, Play } from 'lucide-react';
import { use, useEffect, useState, useSyncExternalStore } from 'react';
import { useMe } from './api';
import { LocaleContext, useT } from './i18n';
import { Empty, Loading, Modal, Toggle } from './ui';

// O KLIPY exige que cada navegador fale direto com ele, então ele vê o endereço IP. Nada carrega antes de a pessoa
// concordar, uma vez por aparelho.
const KEY = 'lobby.gifs';
const listeners = new Set<() => void>();
let allowed = false;
/** O provedor recusou a chave: a busca fica indisponível até recarregar, sem atrapalhar o chat. */
let refused = false;
try {
  allowed = localStorage.getItem(KEY) === 'on';
} catch {
  /* armazenamento bloqueado */
}
const change = () => listeners.forEach((f) => f());
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => void listeners.delete(f);
};
function allow(on: boolean) {
  allowed = on;
  try {
    if (on) localStorage.setItem(KEY, 'on');
    else localStorage.removeItem(KEY);
  } catch {
    /* vale só nesta visita */
  }
  change();
}
const useAllowed = () => useSyncExternalStore(subscribe, () => allowed);
export function useGifKey(): string | null {
  const off = useSyncExternalStore(subscribe, () => refused);
  const key = useMe()?.gifs ?? null;
  return off ? null : key;
}

type File = { url: string; width: number; height: number; size: number };
interface Item {
  slug: string;
  title?: string;
  type?: string;
  file?: Partial<Record<'hd' | 'md' | 'sm' | 'xs', { webp?: File; jpg?: File }>>;
}
interface Page {
  data: { data: Item[]; current_page: number; has_next: boolean };
}
const COUNTRY: Record<Locale, string> = { 'pt-BR': 'br', 'pt-PT': 'pt', en: 'us', es: 'es', fr: 'fr' };
const API = 'https://api.klipy.com/api/v1';
const PER_PAGE = 24;

class Refused extends Error {}
async function load(key: string, q: string, page: number, locale: Locale): Promise<Page> {
  const params = new URLSearchParams({
    page: String(page),
    per_page: String(PER_PAGE),
    locale: COUNTRY[locale],
    content_filter: 'high',
    format_filter: 'webp,jpg',
    ...(q ? { q } : {}),
  });
  const res = await fetch(`${API}/${encodeURIComponent(key)}/gifs/${q ? 'search' : 'trending'}?${params}`, {
    signal: AbortSignal.timeout(10_000),
  });
  if ([401, 403, 404].includes(res.status)) {
    refused = true;
    throw new Refused();
  }
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()) as Page;
}
/** A maior versão que ainda abre rápido no celular. */
function pick(i: Item): Gif | null {
  const sizes = [i.file?.hd, i.file?.md, i.file?.sm];
  const best = sizes.find((s) => s?.webp && s.jpg && s.webp.size <= 1_000_000) ?? i.file?.sm;
  if (!best?.webp || !best.jpg) return null;
  return {
    slug: i.slug,
    title: (i.title ?? '').trim().slice(0, 200),
    url: best.webp.url,
    still: best.jpg.url,
    width: best.webp.width,
    height: best.webp.height,
  };
}

function Consent() {
  const t = useT();
  return (
    <div className="grid justify-items-start gap-4">
      <p className="text-dim">{t('gifConsent')}</p>
      <button type="button" className="btn-main" onClick={() => allow(true)}>
        {t('gifAllow')}
      </button>
    </div>
  );
}
export function GifToggle() {
  const t = useT();
  const on = useAllowed();
  return <Toggle label={t('gifToggle')} on={on} set={allow} />;
}

export function GifPicker({ onPick, onClose }: { onPick: (g: Gif) => void; onClose: () => void }) {
  const t = useT();
  const on = useAllowed();
  const key = useGifKey();
  return (
    <Modal title="GIF" onClose={onClose}>
      {!key ? <Empty text={t('gifSoon')} /> : on ? <Results onPick={onPick} /> : <Consent />}
    </Modal>
  );
}
function Results({ onPick }: { onPick: (g: Gif) => void }) {
  const t = useT();
  const key = useGifKey() ?? '';
  const { locale } = use(LocaleContext);
  const calm = useCalm();
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setQ(text.trim()), 600);
    return () => clearTimeout(id);
  }, [text]);
  const found = useInfiniteQuery({
    queryKey: ['klipy', q, locale],
    queryFn: ({ pageParam }) => load(key, q, pageParam, locale),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.data.has_next ? last.data.current_page + 1 : undefined),
    staleTime: 600_000,
    retry: false,
    enabled: key !== '',
  });
  const gone = found.error instanceof Refused;
  useEffect(() => {
    if (gone) change();
  }, [gone]);
  const items = found.data?.pages.flatMap((p) => p.data.data) ?? [];
  const choose = (item: Item, g: Gif) => {
    onPick(g);
    // Conta o uso para o KLIPY, como ele pede, sem dizer quem foi. Falhar aqui não muda nada para a pessoa.
    void fetch(`${API}/${encodeURIComponent(key)}/gifs/share/${encodeURIComponent(item.slug)}`, {
      method: 'POST',
      keepalive: true,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(q ? { q } : {}),
    }).catch(() => {});
  };
  return (
    <div className="grid gap-4">
      {/* "Search KLIPY" é exigência de marca do provedor, em qualquer idioma. */}
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          setQ(text.trim());
        }}
      >
        <input
          type="search"
          autoFocus
          className="field"
          placeholder="Search KLIPY"
          aria-label={`${t('search')} GIF: Search KLIPY`}
          maxLength={60}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      <div className="h-[min(26rem,55dvh)] overflow-y-auto overscroll-contain" aria-busy={found.isFetching}>
        {found.isPending && <Loading rows={3} />}
        {found.isError && !gone && !items.length && (
          <Empty text={t('gifError')}>
            <button type="button" className="btn-soft" onClick={() => void found.refetch()}>
              {t('retry')}
            </button>
          </Empty>
        )}
        {found.isSuccess && !items.length && <Empty text={t('searchNone')} />}
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {items.map((i, n) => {
            const g = pick(i);
            const small = i.file?.sm ?? i.file?.xs;
            if (!g) return null;
            return (
              <li key={`${i.slug}-${n}`}>
                <button
                  type="button"
                  className="block w-full overflow-hidden rounded-lg border border-line bg-raise hover:border-lime/60"
                  aria-label={g.title || `GIF ${n + 1}`}
                  onClick={() => choose(i, g)}
                >
                  <img
                    src={(calm ? small?.jpg?.url : small?.webp?.url) ?? g.still}
                    alt=""
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                </button>
              </li>
            );
          })}
        </ul>
        {found.hasNextPage && (
          <div className="mt-4 text-center">
            <button
              type="button"
              className="btn-soft"
              disabled={found.isFetchingNextPage}
              onClick={() => void found.fetchNextPage()}
            >
              {t('loadMore')}
            </button>
          </div>
        )}
      </div>
      <p className="text-sm text-dim">Powered by KLIPY</p>
    </div>
  );
}

const calmly = () => window.matchMedia('(prefers-reduced-motion: reduce)');
const useCalm = () =>
  useSyncExternalStore(
    (f) => {
      const m = calmly();
      m.addEventListener('change', f);
      return () => m.removeEventListener('change', f);
    },
    () => calmly().matches,
  );

/** A mensagem é redesenhada quando o servidor confirma o envio; quem já pausou não pode ver o GIF voltar a animar. */
const choices = new Map<string, boolean>();
/** GIF numa mensagem. Tocar pausa ou volta a animar; quem pediu menos movimento no aparelho começa pausado. */
export function GifView({
  gif,
  by,
  of,
}: {
  gif: Gif;
  by: string;
  /** Código da mensagem no aparelho de quem envia. */ of: string;
}) {
  const t = useT();
  const on = useAllowed();
  const calm = useCalm();
  const [choice, setChoice] = useState(choices.get(of));
  const [broken, setBroken] = useState(false);
  const playing = choice ?? !calm;
  const name = `GIF: ${gif.title || by}`;
  if (broken) return <p className="mt-1 text-dim italic">{t('gifGone')}</p>;
  if (!on)
    return (
      <div className="mt-2 max-w-md rounded-lg border border-dashed border-line p-4">
        <p className="mb-2 font-medium break-words">{name}</p>
        <Consent />
      </div>
    );
  // Largura que cabe em 16rem de altura: reserva o espaço certo e o chat não pula quando o arquivo chega.
  const width = Math.min(20, (16 * gif.width) / gif.height);
  return (
    <figure className="mt-2 max-w-full" style={{ width: `${width}rem` }}>
      <button
        type="button"
        className="group/gif relative block w-full overflow-hidden rounded-lg border border-line bg-raise"
        aria-label={`${t(playing ? 'gifPause' : 'gifPlay')}. ${name}`}
        onClick={() => {
          choices.set(of, !playing);
          setChoice(!playing);
        }}
      >
        <img
          src={playing ? gif.url : gif.still}
          alt=""
          width={gif.width}
          height={gif.height}
          loading="lazy"
          className="w-full object-cover"
          style={{ aspectRatio: `${gif.width} / ${gif.height}` }}
          onError={() => setBroken(true)}
        />
        <span
          aria-hidden
          className={`absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-ink/80 ${playing ? 'opacity-0 group-hover/gif:opacity-100 group-focus-visible/gif:opacity-100' : ''}`}
        >
          {playing ? <Pause size={16} /> : <Play size={16} />}
        </span>
      </button>
      <figcaption className="mt-0.5 text-xs text-dim">KLIPY</figcaption>
    </figure>
  );
}
