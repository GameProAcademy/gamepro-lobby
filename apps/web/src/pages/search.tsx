import { plainEmotes, SEARCH, SEARCH_TYPES, type SearchType } from '@lobby/shared';
import { CircleCheck, Search as SearchIcon } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router';
import {
  useApi,
  useMe,
  type Card,
  type CommunityCard,
  type EventCard,
  type Game,
  type Lfg,
  type TopicCard,
} from '../api';
import { useDates, useT } from '../i18n';
import { useGenre } from '../game-picker';
import { Avatar, Empty, Load, useGame, PageHead, Person, spine, Tabs } from '../ui';
import { CommunityTile } from './community';
import { TopicRow } from './forum';
import { EventRow, LfgRow } from './play';

const Genre = ({ name }: { name: string }) => <span className="text-sm text-dim">{useGenre()(name)}</span>;

interface ReplyHit {
  id: number;
  topic_id: number;
  title: string;
  game_id: string | null;
  excerpt: string;
  created_at: string;
  solution: boolean;
  community: string;
  author: Card;
}
interface Found {
  communities: CommunityCard;
  topics: TopicCard;
  replies: ReplyHit;
  players: { card: Card; bio: string };
  lfg: Lfg;
  events: EventCard;
  games: Pick<Game, 'id' | 'name' | 'accent' | 'genre'>;
}
type Results = { [K in SearchType]: { items: Found[K][]; more: boolean } };
const TABS = ['sr_all', ...SEARCH_TYPES.map((k) => `sr_${k}` as const)] as const;

const rows = (children: ReactNode) => (
  <ul className="panel divide-y divide-line/70 overflow-hidden">{children}</ul>
);
const SHOW: { [K in SearchType]: (items: Found[K][]) => ReactNode } = {
  communities: (l) => (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
      {l.map((c) => (
        <CommunityTile key={c.id} c={c} />
      ))}
    </div>
  ),
  topics: (l) => rows(l.map((x) => <TopicRow key={x.id} t={x} />)),
  replies: (l) => rows(l.map((r) => <ReplyRow key={r.id} r={r} />)),
  players: (l) =>
    rows(
      l.map((u) => (
        <li key={u.card.id} className="p-3">
          <Person user={u.card} size={40} sub={u.bio || `@${u.card.handle}`} />
        </li>
      )),
    ),
  lfg: (l) => rows(l.map((s) => <LfgRow key={s.id} s={s} />)),
  events: (l) => rows(l.map((e) => <EventRow key={e.id} e={e} />)),
  games: (l) =>
    rows(
      l.map((g) => (
        <li key={g.id}>
          <Link
            to={`/games/${g.id}`}
            style={spine(g.accent)}
            className="spine row-link flex items-baseline gap-3 p-4"
          >
            <span className="font-medium">{g.name}</span>
            <Genre name={g.genre} />
          </Link>
        </li>
      )),
    ),
};
function ReplyRow({ r }: { r: ReplyHit }) {
  const t = useT();
  const { ago } = useDates();
  const g = useGame(r.game_id);
  return (
    <li>
      <Link
        to={`/t/${r.topic_id}#r${r.id}`}
        style={spine(g?.accent)}
        className="spine row-link flex gap-4 p-4"
      >
        <span className="max-sm:hidden">
          <Avatar user={r.author} size={42} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2">{plainEmotes(r.excerpt)}</span>
          <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-dim">
            <span className="font-medium text-text">{r.title}</span>
            <span>{r.author.name}</span>
            <span>{r.community}</span>
            <span>{ago(r.created_at)}</span>
            {r.solution && (
              <span className="flex items-center gap-1 text-lime">
                <CircleCheck size={15} />
                {t('solution')}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}
const show = <K extends SearchType>(k: K, items: Found[K][]) => SHOW[k](items);

export function Search() {
  const t = useT();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const q = (params.get('q') ?? '').trim().slice(0, SEARCH.max);
  const type = SEARCH_TYPES.find((k) => k === params.get('type'));
  const page = Math.max(Math.trunc(Number(params.get('page'))) || 1, 1);
  const [text, setText] = useState(q);
  const typed = useRef(q);
  const set = (next: Record<string, string>, replace = false) =>
    setParams(new URLSearchParams(Object.entries({ q, type: type ?? '', ...next }).filter(([, v]) => v)), {
      replace,
    });
  // O endereço acompanha o que foi digitado: dá para voltar e para mandar o link a alguém.
  useEffect(() => {
    const next = text.trim();
    if (next === q) return;
    const id = setTimeout(() => {
      typed.current = next;
      set({ q: next }, true);
    }, 350);
    return () => clearTimeout(id);
  }, [text]);
  // Voltar e avançar do navegador trazem o texto daquele momento.
  useEffect(() => {
    if (typed.current === q) return;
    typed.current = q;
    setText(q);
  }, [q]);
  const ready = [...q].length >= SEARCH.min;
  const found = useApi<{ results: Results }>(
    ready
      ? `/api/search?${new URLSearchParams({ q, ...(type ? { type, page: String(page) } : {}) }).toString()}`
      : null,
    true,
  );
  return (
    <>
      <PageHead title={t('search')} />
      <form
        role="search"
        className="relative mb-5"
        onSubmit={(e) => {
          e.preventDefault();
          typed.current = text.trim();
          set({ q: typed.current });
        }}
      >
        <SearchIcon
          size={20}
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-4 -translate-y-1/2 text-dim"
        />
        <input
          id="search"
          type="search"
          autoFocus
          enterKeyHint="search"
          autoComplete="off"
          className="field min-h-14 pl-12 text-lg"
          maxLength={SEARCH.max}
          aria-label={t('searchLobby')}
          aria-describedby="search-hint"
          placeholder={t('searchLobby')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </form>
      <p id="search-hint" className={ready ? 'sr-only' : 'mb-5 text-dim'}>
        {t('searchHint')}. {t('searchShort')}
      </p>
      {ready && (
        <>
          <Tabs
            list={TABS}
            value={type ? `sr_${type}` : 'sr_all'}
            onChange={(k) => set({ type: k === 'sr_all' ? '' : k.slice(3) })}
          />
          <Load q={found}>
            {({ results }) => {
              const kinds = SEARCH_TYPES.filter((k) => results[k].items.length);
              return (
                <div className="grid gap-8 *:min-w-0">
                  <p role="status" className="sr-only">
                    {kinds
                      .map((k) => `${t(`sr_${k}`)}: ${results[k].items.length}${results[k].more ? '+' : ''}`)
                      .join(', ') || t('searchNone')}
                  </p>
                  {kinds.map((k) => (
                    <section key={k}>
                      {!type && (
                        <div className="mb-3 flex items-center justify-between gap-4">
                          <h2 className="text-xl">{t(`sr_${k}`)}</h2>
                          {results[k].more && (
                            <button className="btn-ghost" onClick={() => set({ type: k })}>
                              {t('sr_more')}
                              <span className="sr-only">: {t(`sr_${k}`)}</span>
                            </button>
                          )}
                        </div>
                      )}
                      {show(k, results[k].items as Found[typeof k][])}
                    </section>
                  ))}
                  {!kinds.length && <Empty text={t('searchNone')} />}
                  {type && (page > 1 || results[type].more) && (
                    <nav className="flex justify-center gap-2" aria-label={t(`sr_${type}`)}>
                      <button
                        className="btn-soft"
                        disabled={page === 1}
                        onClick={() => set({ page: String(page - 1) })}
                      >
                        {page - 1 || '–'}
                      </button>
                      <span className="btn text-lime" aria-current="page">
                        {page}
                      </span>
                      <button
                        className="btn-soft"
                        disabled={!results[type].more}
                        onClick={() => set({ page: String(page + 1) })}
                      >
                        {page + 1}
                      </button>
                    </nav>
                  )}
                  {!me && <p className="text-center text-dim">{t('searchGuest')}</p>}
                </div>
              );
            }}
          </Load>
        </>
      )}
    </>
  );
}
