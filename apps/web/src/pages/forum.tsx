import { REACTIONS, TOPIC_CATEGORIES } from '@lobby/shared';
import {
  Bookmark,
  CircleCheck,
  Heart,
  Link2,
  Lock,
  MessageSquare,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Reply as ReplyIcon,
  SmilePlus,
  Trash2,
  Unlock,
} from 'lucide-react';
import { use, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router';
import { DraftHelp, fill, TopicSummary } from '../ai';
import {
  api,
  signIn,
  useApi,
  useGames,
  useMe,
  useSend,
  type Card,
  type CommunityCard,
  type EventCard,
  type Lfg,
  type TopicCard,
  type TopicPage,
} from '../api';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import { Gallery, mediaUrl, Picked, PickButton, useImages } from '../images';
import {
  Avatar,
  Confirm,
  Empty,
  Field,
  Form,
  GameSelect,
  GameTag,
  Load,
  Modal,
  orNull,
  PageHead,
  Person,
  Prose,
  Report,
  spine,
  str,
  ToastContext,
  useAct,
  useGame,
} from '../ui';
import { CommunityTile } from './community';
import { EventRow, LfgRow } from './play';

export function TopicRow({ t: x }: { t: TopicCard }) {
  const t = useT();
  const { ago } = useDates();
  const g = useGame(x.game_id);
  return (
    <li>
      <Link to={`/t/${x.id}`} style={spine(g?.accent)} className="spine row-link flex gap-4 py-4 pr-4 pl-4">
        <span className="max-sm:hidden">
          <Avatar user={x.author} size={42} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-start gap-2">
            {x.pinned && <Pin size={16} className="mt-1 shrink-0 text-lime" aria-label={t('pin')} />}
            {x.locked && <Lock size={16} className="mt-1 shrink-0 text-dim" aria-label={t('locked')} />}
            <span className="font-display text-lg leading-snug font-medium">{x.title}</span>
          </span>
          <span className="mt-1 line-clamp-2 block text-dim">{x.excerpt}</span>
          <span className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-dim">
            <GameTag id={x.game_id} />
            <span>{x.community}</span>
            <span>{x.author.name}</span>
            <span>{ago(x.last_activity_at)}</span>
            {x.solved && (
              <span className="flex items-center gap-1 text-lime">
                <CircleCheck size={15} />
                {t('solution')}
              </span>
            )}
          </span>
        </span>
        {x.image && (
          <img
            src={mediaUrl(x.image)}
            alt=""
            loading="lazy"
            className="h-20 w-28 shrink-0 self-center rounded-lg border border-line object-cover max-sm:size-16"
          />
        )}
        <span className="grid shrink-0 content-center gap-1.5 text-sm text-dim tabular-nums">
          <span className="flex items-center gap-1.5">
            <MessageSquare size={16} aria-label={t('replies')} />
            {x.reply_count}
          </span>
          <span className="flex items-center gap-1.5">
            <Heart size={16} aria-hidden />
            {x.reaction_count}
          </span>
        </span>
      </Link>
    </li>
  );
}
export function TopicList({ query, page = 1 }: { query: string; page?: number }) {
  const t = useT();
  const [n, setN] = useState(page);
  useEffect(() => setN(1), [query]);
  const q = useApi<{ topics: TopicCard[]; more: boolean }>(`/api/topics?${query}&page=${n}`);
  return (
    <Load q={q}>
      {(d) =>
        d.topics.length || n > 1 ? (
          <>
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {d.topics.map((x) => (
                <TopicRow key={x.id} t={x} />
              ))}
            </ul>
            {(d.more || n > 1) && (
              <nav className="mt-4 flex justify-center gap-2">
                <button className="btn-soft" disabled={n === 1} onClick={() => setN(n - 1)}>
                  {n - 1 || '–'}
                </button>
                <span className="btn text-lime" aria-current="page">
                  {n}
                </span>
                <button className="btn-soft" disabled={!d.more} onClick={() => setN(n + 1)}>
                  {n + 1}
                </button>
              </nav>
            )}
          </>
        ) : (
          <Empty text={t('noTopics')} />
        )
      }
    </Load>
  );
}

export function Home() {
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const [params] = useSearchParams();
  const err = params.get('auth_error');
  const topics = useApi<{ topics: TopicCard[] }>('/api/topics?sort=active&page=1');
  const lfg = useApi<{ sessions: Lfg[] }>('/api/lfg');
  const events = useApi<{ events: EventCard[] }>('/api/events');
  const com = useApi<{ communities: CommunityCard[] }>('/api/communities');
  const people = useApi<{ players: { card: Card; games: string[] }[] }>(me ? '/api/players' : null);
  const games = useGames();
  useEffect(() => {
    document.title = 'GamePro Lobby';
  }, []);
  const Head = ({ k, to }: { k: Key; to: string }) => (
    <h2 className="mb-3 text-xl">
      <Link to={to} className="hover:text-lime">
        {t(k)}
      </Link>
    </h2>
  );
  return (
    <>
      {err && (
        <p role="alert" className="panel mb-6 border-danger/50 px-4 py-3 text-danger">
          {t(
            err === 'expired'
              ? 'auth_expired'
              : err === 'access_denied'
                ? 'auth_access_denied'
                : 'auth_failed',
          )}
        </p>
      )}
      {!me && (
        <section className="rise mb-10 max-w-4xl py-6 lg:py-12">
          <h1 className="text-4xl leading-[1.08] font-bold sm:text-6xl xl:text-7xl">{t('tagline')}</h1>
          <p className="mt-5 max-w-[56ch] text-lg text-dim">{t('pitch')}</p>
          <div className="mt-7 flex flex-wrap gap-3">
            <button className="btn-main px-6 text-lg" onClick={() => signIn(locale)}>
              {t('signIn')}
            </button>
            <Link to="/communities" className="btn-soft px-6 text-lg">
              {t('communities')}
            </Link>
          </div>
        </section>
      )}
      {me && <h1 className="sr-only">{t('home')}</h1>}
      <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem] 2xl:grid-cols-[minmax(0,1fr)_30rem]">
        <section className="min-w-0">
          <Head k="hot" to="/forum" />
          <Load q={topics}>
            {(d) =>
              d.topics.length ? (
                <ul className="panel divide-y divide-line/70 overflow-hidden">
                  {d.topics.slice(0, 8).map((x) => (
                    <TopicRow key={x.id} t={x} />
                  ))}
                </ul>
              ) : (
                <Empty text={t('noTopics')} />
              )
            }
          </Load>
        </section>
        <div className="grid content-start gap-8 md:grid-cols-2 xl:grid-cols-1">
          <section className="min-w-0">
            <Head k="openTeams" to="/lfg" />
            <Load q={lfg} rows={2}>
              {(d) =>
                d.sessions.length ? (
                  <ul className="panel divide-y divide-line/70 overflow-hidden">
                    {d.sessions.slice(0, 4).map((s) => (
                      <LfgRow key={s.id} s={s} />
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('noLfg')} />
                )
              }
            </Load>
          </section>
          <section className="min-w-0">
            <Head k="upcoming" to="/events" />
            <Load q={events} rows={2}>
              {(d) =>
                d.events.length ? (
                  <ul className="panel divide-y divide-line/70 overflow-hidden">
                    {d.events.slice(0, 4).map((e) => (
                      <EventRow key={e.id} e={e} />
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('noEvents')} />
                )
              }
            </Load>
          </section>
        </div>
      </div>
      {!!people.data?.players.length && (
        <section className="mt-10">
          <Head k="playersForYou" to="/friends" />
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {people.data.players.map((p) => (
              <li key={p.card.id} className="panel p-4">
                <Person
                  user={p.card}
                  size={44}
                  sub={p.games.map((g) => games.find((x) => x.id === g)?.name ?? g).join(', ')}
                />
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-10">
        <Head k="forYou" to="/communities" />
        <Load q={com} rows={2}>
          {(d) =>
            d.communities.length ? (
              <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {/* Recomendar é mostrar o que falta conhecer: as em que já participa vão para o fim. */}
                {d.communities
                  .toSorted((a, b) => Number(a.status === 'active') - Number(b.status === 'active'))
                  .slice(0, 8)
                  .map((c) => (
                    <CommunityTile key={c.id} c={c} />
                  ))}
              </div>
            ) : (
              <Empty text={t('noCommunities')} />
            )
          }
        </Load>
      </section>
    </>
  );
}

export function Forum() {
  const t = useT();
  const me = useMe();
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(false);
  const get = (k: string) => params.get(k) ?? '';
  const set = (k: string, v: string) =>
    setParams(
      (p) => {
        if (v) p.set(k, v);
        else p.delete(k);
        return p;
      },
      { replace: true },
    );
  const [q, setQ] = useState(get('q'));
  useEffect(() => {
    const id = setTimeout(() => q !== get('q') && set('q', q), 400);
    return () => clearTimeout(id);
  });
  return (
    <>
      <PageHead title={t('forum')}>
        {me && (
          <button className="btn-main" onClick={() => setOpen(true)}>
            <Plus size={18} />
            {t('newTopic')}
          </button>
        )}
      </PageHead>
      <div className="mb-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-[2fr_1fr_1fr_1fr_auto]">
        <input
          type="search"
          className="field"
          placeholder={t('search')}
          aria-label={t('search')}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <GameSelect value={get('game')} onChange={(v) => set('game', v)} />
        <select
          className="field"
          aria-label={t('category')}
          value={get('category')}
          onChange={(e) => set('category', e.target.value)}
        >
          <option value="">{t('category')}</option>
          {TOPIC_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {t(`c_${c}`)}
            </option>
          ))}
        </select>
        <select
          className="field"
          aria-label={t('s_active')}
          value={get('sort') || 'active'}
          onChange={(e) => set('sort', e.target.value)}
        >
          {(['active', 'new', 'top'] as const).map((s) => (
            <option key={s} value={s}>
              {t(`s_${s}`)}
            </option>
          ))}
        </select>
        {me && (
          <button
            className={get('favorites') ? 'btn-soft border-lime/60 text-lime' : 'btn-soft'}
            aria-pressed={Boolean(get('favorites'))}
            onClick={() => set('favorites', get('favorites') ? '' : '1')}
          >
            <Bookmark size={18} />
            {t('favorites')}
          </button>
        )}
      </div>
      <TopicList query={params.toString()} />
      {open && <NewTopic onClose={() => setOpen(false)} />}
    </>
  );
}

const draftKey = 'lobby.draft.topic';
const readDraft = (): { title?: string; body?: string } => {
  try {
    return JSON.parse(localStorage.getItem(draftKey) ?? '{}') as object;
  } catch {
    return {};
  }
};
export function NewTopic({ onClose, communityId }: { onClose: () => void; communityId?: string }) {
  const t = useT();
  const go = useNavigate();
  const act = useAct();
  const { data } = useApi<{ communities: CommunityCard[] }>('/api/communities?mine=1');
  const [draft, setDraft] = useState(readDraft);
  const images = useImages();
  const keep = (d: { title?: string; body?: string }) => {
    setDraft(d);
    try {
      localStorage.setItem(draftKey, JSON.stringify(d));
    } catch {
      /* sem armazenamento, sem rascunho */
    }
  };
  if (data && !data.communities.length)
    return (
      <Modal title={t('newTopic')} onClose={onClose}>
        <Empty text={t('joinToPost')}>
          <Link to="/communities" className="btn-main">
            {t('communities')}
          </Link>
        </Empty>
      </Modal>
    );
  return (
    <Modal title={t('newTopic')} onClose={onClose}>
      <Form
        action={t('publish')}
        onSubmit={async (f) => {
          const poll = str(f, 'poll')
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);
          let id = 0;
          if (
            await act(async () => {
              id = (
                await api<{ id: number }>('/api/topics', 'POST', {
                  communityId: str(f, 'community'),
                  title: str(f, 'title'),
                  body: str(f, 'body'),
                  category: str(f, 'category'),
                  tags: str(f, 'tags')
                    .split(',')
                    .map((s) => s.trim().toLowerCase().replace(/\s+/g, '-'))
                    .filter(Boolean),
                  images: images.ids,
                  ...(poll.length ? { poll } : {}),
                })
              ).id;
            })
          ) {
            keep({});
            void go(`/t/${id}`);
          }
        }}
      >
        <Field label={t('community')}>
          <select name="community" className="field" key={data ? 1 : 0} defaultValue={communityId}>
            {data?.communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </Field>
        <DraftHelp
          kind="topic"
          onUse={(d, form) => {
            keep({ title: d.title, body: d.text });
            fill(form, 'tags', d.tags.join(', '));
          }}
        />
        <Field label={t('title')}>
          <input
            name="title"
            className="field"
            required
            minLength={5}
            maxLength={140}
            value={draft.title ?? ''}
            onChange={(e) => keep({ ...draft, title: e.target.value })}
          />
        </Field>
        <Field label={t('text')}>
          <textarea
            name="body"
            className="field"
            rows={7}
            required
            maxLength={20000}
            value={draft.body ?? ''}
            onChange={(e) => keep({ ...draft, body: e.target.value })}
          />
        </Field>
        <PickButton images={images}>{t('addImage')}</PickButton>
        <Picked images={images} />
        {draft.body && <p className="-mt-2 text-sm text-dim">{t('draftKept')}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('category')}>
            <select name="category" className="field">
              {TOPIC_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`c_${c}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('tags')}>
            <input name="tags" className="field" />
          </Field>
        </div>
        <Field label={t('poll')}>
          <textarea name="poll" className="field" rows={2} />
        </Field>
      </Form>
    </Modal>
  );
}

function Reactions({
  list,
  onPick,
  disabled,
}: {
  list: { emoji: string; n: number; mine: boolean }[];
  onPick: (e: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {list.map((r) => (
        <button
          key={r.emoji}
          disabled={disabled}
          aria-pressed={r.mine}
          onClick={() => onPick(r.emoji)}
          className={`flex min-h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm transition-colors duration-300 ${r.mine ? 'border-lime/60 bg-lime/10' : 'border-line hover:border-dim/60'}`}
        >
          {r.emoji}
          <span className="tabular-nums">{r.n}</span>
        </button>
      ))}
      {!disabled && (
        <button
          className="icon-btn size-9"
          aria-label="Emoji"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <SmilePlus size={18} />
        </button>
      )}
      {open && (
        <span className="panel rise flex p-1">
          {REACTIONS.map((e) => (
            <button
              key={e}
              className="size-10 rounded-md text-lg hover:bg-raise"
              onClick={() => {
                setOpen(false);
                onPick(e);
              }}
            >
              {e}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}

export function Topic() {
  const { id = '' } = useParams();
  const t = useT();
  const { ago, num } = useDates();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const act = useAct();
  const toast = use(ToastContext);
  const go = useNavigate();
  const [after, setAfter] = useState<number[]>([]);
  const cursor = after.at(-1) ?? 0;
  const q = useApi<TopicPage>(`/api/topics/${id}?after=${cursor}`);
  // Link para uma resposta (aviso, busca): rola até ela ou, se estiver em outra página, abre a página que começa nela.
  const { hash } = useLocation();
  const sought = useRef('');
  const loaded = q.data !== undefined;
  useEffect(() => {
    const target = Number(/^#r(\d+)$/.exec(hash)?.[1] ?? 0);
    if (!target || !loaded) return;
    const el = document.getElementById(`r${target}`);
    if (el) el.scrollIntoView();
    else if (sought.current !== hash) setAfter([target - 1]);
    sought.current = hash;
  }, [hash, loaded, cursor]);
  const [parent, setParent] = useState<{ id: number; name: string } | null>(null);
  const [editing, setEditing] = useState<{
    type: 'topics' | 'replies';
    id: number;
    title?: string;
    body: string;
  } | null>(null);
  const [removing, setRemoving] = useState<{ type: 'topics' | 'replies'; id: number } | null>(null);
  const [text, setText] = useState('');
  const images = useImages();
  const send = useSend((v: [string, string, unknown?]) => api(v[0], v[1], v[2]), ['/api/topics']);
  const run = (path: string, method: string, data?: unknown, done?: Key) =>
    act(() => send.mutateAsync([path, method, data]), done);
  const title = q.data?.topic.title;
  useEffect(() => {
    if (title) document.title = `${title} · GamePro Lobby`;
  }, [title]);
  return (
    <Load q={q}>
      {(d) => {
        const x = d.topic;
        const rx = (type: string, target: number) =>
          d.reactions.filter((r) => r.target_type === type && r.target_id === target);
        const votes = Object.values(d.poll?.votes ?? {}).reduce((a, b) => a + b, 0);
        const answer = d.replies.find((r) => r.id === x.solution_id);
        return (
          <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <article className="min-w-0">
              <p className="mb-3 flex flex-wrap gap-x-4 text-dim">
                <Link to={`/c/${d.community.slug}`} className="font-medium hover:text-lime">
                  {d.community.name}
                </Link>
                <GameTag id={x.game_id} />
                <span>{t(`c_${x.category}` as Key)}</span>
              </p>
              <h1 className="mb-5 text-3xl break-words sm:text-4xl">{x.title}</h1>
              <div className="mb-5">
                <Person
                  user={x.author}
                  size={44}
                  sub={
                    <>
                      {ago(x.created_at)}
                      {x.edited_at && `, ${t('edited')}`}
                    </>
                  }
                />
              </div>
              <Prose text={x.body} />
              <Gallery images={x.images} by={x.author.name} />
              {x.tags.length > 0 && (
                <p className="mt-4 flex flex-wrap gap-2">
                  {x.tags.map((g) => (
                    <Link key={g} to={`/forum?tag=${encodeURIComponent(g)}`} className="chip hover:text-lime">
                      #{g}
                    </Link>
                  ))}
                </p>
              )}
              {d.poll && (
                <div className="panel mt-6 grid max-w-xl gap-2 p-4">
                  {d.poll.options.map((o, i) => {
                    const n = d.poll?.votes[i] ?? 0;
                    const mine = d.poll?.mine === i;
                    return (
                      <button
                        key={i}
                        disabled={!d.can.reply}
                        aria-pressed={mine}
                        onClick={() => void run(`/api/topics/${id}/vote`, 'PUT', { option: i })}
                        className={`relative flex min-h-11 items-center justify-between overflow-hidden rounded-lg border px-3 text-left ${mine ? 'border-lime/70' : 'border-line'}`}
                      >
                        <span
                          className="absolute inset-y-0 left-0 bg-lime/15 transition-[width] duration-1000 ease-glide"
                          style={{ width: `${votes ? (n / votes) * 100 : 0}%` }}
                        />
                        <span className="relative">{o}</span>
                        <span className="relative text-dim tabular-nums">{num(n)}</span>
                      </button>
                    );
                  })}
                </div>
              )}
              <div className="mt-6 flex flex-wrap items-center gap-1 border-y border-line/70 py-2">
                <Reactions
                  list={rx('topic', x.id)}
                  disabled={!d.can.reply}
                  onPick={(emoji) => void run(`/api/reactions/topic/${x.id}`, 'PUT', { emoji })}
                />
                <span className="ml-auto flex flex-wrap">
                  {me && (
                    <button
                      className={`icon-btn ${x.favorite ? 'text-lime' : ''}`}
                      aria-pressed={x.favorite}
                      aria-label={t('favorite')}
                      title={t('favorite')}
                      onClick={() => void run(`/api/topics/${id}/favorite`, 'PUT')}
                    >
                      <Bookmark size={18} fill={x.favorite ? 'currentColor' : 'none'} />
                    </button>
                  )}
                  <button
                    className="icon-btn"
                    aria-label={t('share')}
                    title={t('share')}
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(`${location.origin}/t/${id}`)
                        .then(() => toast(t('linkCopied')))
                    }
                  >
                    <Link2 size={18} />
                  </button>
                  {d.can.own && (
                    <button
                      className="icon-btn"
                      aria-label={t('edit')}
                      title={t('edit')}
                      onClick={() => setEditing({ type: 'topics', id: x.id, title: x.title, body: x.body })}
                    >
                      <Pencil size={18} />
                    </button>
                  )}
                  {d.can.moderate && (
                    <>
                      <button
                        className="icon-btn"
                        aria-label={t(x.pinned ? 'unpin' : 'pin')}
                        title={t(x.pinned ? 'unpin' : 'pin')}
                        onClick={() => void run(`/api/topics/${id}`, 'PATCH', { pinned: !x.pinned })}
                      >
                        {x.pinned ? <PinOff size={18} /> : <Pin size={18} />}
                      </button>
                      <button
                        className="icon-btn"
                        aria-label={t(x.locked ? 'unlock' : 'lock')}
                        title={t(x.locked ? 'unlock' : 'lock')}
                        onClick={() => void run(`/api/topics/${id}`, 'PATCH', { locked: !x.locked })}
                      >
                        {x.locked ? <Unlock size={18} /> : <Lock size={18} />}
                      </button>
                    </>
                  )}
                  {(d.can.own || d.can.moderate) && (
                    <button
                      className="icon-btn hover:text-danger"
                      aria-label={t('remove')}
                      title={t('remove')}
                      onClick={() => setRemoving({ type: 'topics', id: x.id })}
                    >
                      <Trash2 size={18} />
                    </button>
                  )}
                  {me && !d.can.own && <Report type="topic" id={x.id} />}
                </span>
              </div>
              {me?.ai && (x.reply_count >= 3 || x.body.length > 1500) && (
                <div className="mt-6">
                  <TopicSummary key={id} id={x.id} />
                </div>
              )}
              <h2 className="mt-8 mb-4 text-xl">
                {t('k_reply')} <span className="text-dim tabular-nums">{num(x.reply_count)}</span>
              </h2>
              <ol className="grid gap-4">
                {d.replies.map((r) => {
                  const to = d.replies.find((p) => p.id === r.parent_id);
                  const solved = r.id === x.solution_id;
                  return (
                    <li
                      key={r.id}
                      id={`r${r.id}`}
                      className={`panel scroll-mt-24 p-4 ${solved ? 'border-lime/60' : ''} ${to ? 'sm:ml-10' : ''}`}
                    >
                      {r.deleted ? (
                        <p className="text-dim italic">{t('removed')}</p>
                      ) : (
                        <>
                          <div className="mb-3 flex items-center justify-between gap-3">
                            <Person
                              user={r.author}
                              size={34}
                              sub={
                                <>
                                  {ago(r.created_at)}
                                  {r.edited_at && `, ${t('edited')}`}
                                </>
                              }
                            />
                            {solved && (
                              <span className="flex items-center gap-1.5 font-medium text-lime">
                                <CircleCheck size={18} />
                                {t('solution')}
                              </span>
                            )}
                          </div>
                          {to && !to.deleted && (
                            <p className="mb-2 truncate text-sm text-dim">
                              {t('replyTo')}{' '}
                              <a href={`#r${to.id}`} className="text-text hover:text-lime">
                                {to.author.name}
                              </a>
                            </p>
                          )}
                          <Prose text={r.body} />
                          <Gallery images={r.images} by={r.author.name} />
                          <div className="mt-3 flex flex-wrap items-center gap-1">
                            <Reactions
                              list={rx('reply', r.id)}
                              disabled={!d.can.reply}
                              onPick={(emoji) => void run(`/api/reactions/reply/${r.id}`, 'PUT', { emoji })}
                            />
                            <span className="ml-auto flex">
                              {d.can.own && !solved && (
                                <button
                                  className="icon-btn hover:text-lime"
                                  aria-label={t('markSolution')}
                                  title={t('markSolution')}
                                  onClick={() => void run(`/api/topics/${id}/solution/${r.id}`, 'PUT')}
                                >
                                  <CircleCheck size={18} />
                                </button>
                              )}
                              {d.can.reply && (
                                <button
                                  className="icon-btn"
                                  aria-label={t('reply')}
                                  title={t('reply')}
                                  onClick={() => {
                                    setParent({ id: r.id, name: r.author.name });
                                    document.getElementById('reply')?.focus();
                                  }}
                                >
                                  <ReplyIcon size={18} />
                                </button>
                              )}
                              {r.author.id === me?.id && (
                                <button
                                  className="icon-btn"
                                  aria-label={t('edit')}
                                  title={t('edit')}
                                  onClick={() => setEditing({ type: 'replies', id: r.id, body: r.body })}
                                >
                                  <Pencil size={17} />
                                </button>
                              )}
                              {(r.author.id === me?.id || d.can.moderate) && (
                                <button
                                  className="icon-btn hover:text-danger"
                                  aria-label={t('remove')}
                                  title={t('remove')}
                                  onClick={() => setRemoving({ type: 'replies', id: r.id })}
                                >
                                  <Trash2 size={17} />
                                </button>
                              )}
                              {me && r.author.id !== me.id && <Report type="reply" id={r.id} />}
                            </span>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ol>
              <div className="mt-4 flex justify-center gap-2">
                {after.length > 0 && (
                  <button className="btn-soft" onClick={() => setAfter(after.slice(0, -1))}>
                    {after.length}
                  </button>
                )}
                {d.more && (
                  <button
                    className="btn-soft"
                    onClick={() => setAfter([...after, d.replies.at(-1)?.id ?? 0])}
                  >
                    {t('loadMore')}
                  </button>
                )}
              </div>
              <div className="mt-6">
                {d.can.reply ? (
                  <form
                    className="panel grid gap-3 p-4"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void run(`/api/topics/${id}/replies`, 'POST', {
                        body: text,
                        parentId: parent?.id ?? null,
                        images: images.ids,
                      }).then((ok) => {
                        if (ok) {
                          setText('');
                          images.setList([]);
                          setParent(null);
                        }
                      });
                    }}
                  >
                    {parent && (
                      <p className="flex items-center justify-between text-sm text-dim">
                        <span>
                          {t('replyTo')} <strong className="text-text">{parent.name}</strong>
                        </span>
                        <button type="button" className="hover:text-text" onClick={() => setParent(null)}>
                          {t('cancel')}
                        </button>
                      </p>
                    )}
                    <textarea
                      id="reply"
                      className="field"
                      rows={4}
                      required
                      maxLength={10000}
                      aria-label={t('writeReply')}
                      placeholder={t('writeReply')}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                    <Picked images={images} />
                    <div className="flex items-center justify-between gap-3">
                      <PickButton images={images} className="icon-btn" />
                      <button
                        className="btn-main"
                        disabled={send.isPending || images.busy > 0 || !text.trim()}
                      >
                        {t('reply')}
                      </button>
                    </div>
                  </form>
                ) : x.locked ? (
                  <p className="text-dim">{t('locked')}</p>
                ) : me ? (
                  <Link className="btn-main" to={`/c/${d.community.slug}`}>
                    {t('join')}: {d.community.name}
                  </Link>
                ) : (
                  <button className="btn-main" onClick={() => signIn(locale)}>
                    {t('signIn')}
                  </button>
                )}
              </div>
            </article>
            <aside className="max-xl:hidden">
              {answer && !answer.deleted && (
                <a href={`#r${answer.id}`} className="panel block border-lime/50 p-4">
                  <span className="mb-2 flex items-center gap-2 font-medium text-lime">
                    <CircleCheck size={18} />
                    {t('solution')}
                  </span>
                  <span className="line-clamp-6 text-dim">{answer.body}</span>
                </a>
              )}
            </aside>
            {editing && (
              <Modal title={t('edit')} onClose={() => setEditing(null)}>
                <Form
                  action={t('save')}
                  onSubmit={async (f) => {
                    if (
                      await run(
                        `/api/${editing.type}/${editing.id}`,
                        'PATCH',
                        { body: str(f, 'body'), ...(editing.title ? { title: orNull(f, 'title') } : {}) },
                        'saved',
                      )
                    )
                      setEditing(null);
                  }}
                >
                  {editing.title && (
                    <Field label={t('title')}>
                      <input
                        name="title"
                        className="field"
                        defaultValue={editing.title}
                        required
                        minLength={5}
                        maxLength={140}
                      />
                    </Field>
                  )}
                  <Field label={t('text')}>
                    <textarea name="body" className="field" rows={8} defaultValue={editing.body} required />
                  </Field>
                </Form>
              </Modal>
            )}
            {removing && (
              <Confirm
                title={t('remove')}
                text={t('confirmRemove')}
                action={t('remove')}
                onClose={() => setRemoving(null)}
                onOk={async () => {
                  if (
                    (await run(`/api/${removing.type}/${removing.id}`, 'DELETE')) &&
                    removing.type === 'topics'
                  )
                    void go(`/c/${d.community.slug}`);
                }}
              />
            )}
          </div>
        );
      }}
    </Load>
  );
}
