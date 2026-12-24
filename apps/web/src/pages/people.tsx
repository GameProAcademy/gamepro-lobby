import {
  ACHIEVEMENTS,
  LINK_KINDS,
  linkUrl,
  noticeKey,
  type LinkKind,
  NOTIFICATION_CATEGORIES,
} from '@lobby/shared';
import { Ban, Download, Mail, UserMinus, UserPlus } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  api,
  queryClient,
  useApi,
  useGames,
  useMe,
  useSend,
  type AchievementRow,
  type Card,
  type Me,
  type Notice,
} from '../api';
import { Badge, RARITY, useAchievementText } from '../celebrate';
import { GifToggle } from '../gif';
import { useDates, useT, type Key } from '../i18n';
import {
  Avatar,
  Confirm,
  Empty,
  Field,
  Form,
  GameSelect,
  Load,
  PageHead,
  Person,
  Prose,
  Toggle,
  Report,
  str,
  useAct,
  XpBar,
} from '../ui';
import { DevicePush } from '../push';
import { RankList } from '../rank';

const LINK_NAMES: Record<LinkKind, string> = {
  discord: 'Discord',
  steam: 'Steam',
  faceit: 'FACEIT',
  twitch: 'Twitch',
  youtube: 'YouTube',
  kick: 'Kick',
  x: 'X',
  instagram: 'Instagram',
};
interface ProfileData extends Card {
  bio: string;
  country: string | null;
  gamepro_id: string | null;
  xp: number | null;
  relation: 'self' | 'friend' | 'sent' | 'received' | 'none';
  limited?: boolean;
  blocked?: boolean;
  status: string;
  games: { gameId: string; rank: string | null; role: string | null }[];
  achievements: { id: string; unlocked_at: string }[];
  communities: { slug: string; name: string }[];
  links: Partial<Record<LinkKind, string>>;
  activity: { kind: 'topic' | 'reply' | 'event'; ref: string; title: string; at: string }[];
}

export function Profile() {
  const { handle = '' } = useParams();
  const t = useT();
  const me = useMe();
  const go = useNavigate();
  const act = useAct();
  const { ago } = useDates();
  const words = useAchievementText();
  const games = useGames();
  const q = useApi<{ user: ProfileData }>(`/api/users/${handle}`);
  const send = useSend((v: [string, string]) => api(v[0], v[1]), ['/api/users', '/api/friends']);
  const run = (path: string, method: string) => void act(() => send.mutateAsync([path, method]));
  useEffect(() => {
    document.title = `@${handle} · GamePro Lobby`;
  }, [handle]);
  return (
    <Load q={q}>
      {({ user: u }) =>
        u.blocked ? (
          <Empty text={`@${handle}`}>
            <button className="btn-soft" onClick={() => run(`/api/blocks/${u.id}`, 'DELETE')}>
              {t('unblock')}
            </button>
          </Empty>
        ) : (
          <div className="grid gap-6 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <section className="panel min-w-0 p-5 sm:p-8 xl:col-span-2">
              <div className="flex flex-wrap items-center gap-5">
                <Avatar user={u} size={112} />
                <div className="min-w-36 flex-1">
                  <h1 className="text-3xl break-words sm:text-4xl">{u.name}</h1>
                  <p className="mt-1 text-dim">
                    @{u.handle}
                    {u.gamepro_id && (
                      <span className="ml-3 whitespace-nowrap max-sm:ml-0 max-sm:block">
                        GamePro ID {u.gamepro_id}
                      </span>
                    )}
                  </p>
                  {!u.limited && u.relation !== 'none' && (
                    <p className="mt-1 text-sm text-dim">{t(`p_${u.status}` as Key)}</p>
                  )}
                </div>
                {me && u.relation !== 'self' && (
                  <div className="flex flex-wrap gap-2">
                    <button
                      className="btn-main"
                      onClick={() =>
                        void act(async () => {
                          const r = await api<{ id: string }>('/api/conversations', 'POST', {
                            userIds: [u.id],
                          });
                          void go(`/messages/${r.id}`);
                        })
                      }
                    >
                      <Mail size={18} />
                      {t('message')}
                    </button>
                    {u.relation === 'none' && (
                      <button className="btn-soft" onClick={() => run(`/api/friends/${u.id}`, 'POST')}>
                        <UserPlus size={18} />
                        {t('addFriend')}
                      </button>
                    )}
                    {u.relation === 'received' && (
                      <button className="btn-soft" onClick={() => run(`/api/friends/${u.id}`, 'POST')}>
                        {t('accept')}
                      </button>
                    )}
                    {u.relation === 'sent' && (
                      <button className="btn-soft" onClick={() => run(`/api/friends/${u.id}`, 'DELETE')}>
                        {t('pending')}
                      </button>
                    )}
                    {u.relation === 'friend' && (
                      <button
                        className="icon-btn"
                        aria-label={t('unfriend')}
                        title={t('unfriend')}
                        onClick={() => run(`/api/friends/${u.id}`, 'DELETE')}
                      >
                        <UserMinus size={18} />
                      </button>
                    )}
                    <button
                      className="icon-btn hover:text-danger"
                      aria-label={t('block')}
                      title={t('block')}
                      onClick={() => run(`/api/blocks/${u.id}`, 'PUT')}
                    >
                      <Ban size={18} />
                    </button>
                    <Report type="user" id={u.id} />
                  </div>
                )}
                {u.relation === 'self' && (
                  <Link to="/settings" className="btn-soft">
                    {t('settings')}
                  </Link>
                )}
              </div>
              {u.xp !== null && (
                <div className="mt-6 max-w-2xl">
                  <XpBar xp={u.xp} />
                </div>
              )}
              <div className="mt-5">
                {u.limited ? (
                  <p className="text-dim">{t('privateProfile')}</p>
                ) : (
                  <>
                    {u.bio && <Prose text={u.bio} />}
                    <ul className="mt-4 flex flex-wrap gap-2 empty:hidden">
                      {LINK_KINDS.map((k) => {
                        const name = u.links[k];
                        const url = name && linkUrl(k, name);
                        const label = (
                          <>
                            <span className="text-dim">{LINK_NAMES[k]}</span> {name}
                          </>
                        );
                        return (
                          name && (
                            <li key={k}>
                              {url ? (
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer nofollow ugc"
                                  className="chip min-h-9 gap-1.5 hover:text-lime"
                                >
                                  {label}
                                </a>
                              ) : (
                                <span className="chip min-h-9 gap-1.5">{label}</span>
                              )}
                            </li>
                          )
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            </section>
            {!u.limited && (
              <>
                <section className="min-w-0">
                  <h2 className="mb-3 text-xl">{t('achievements')}</h2>
                  {u.achievements.length ? (
                    <ul className="flex flex-wrap gap-4">
                      {u.achievements.map((a) => {
                        const def = ACHIEVEMENTS.find((x) => x.id === a.id);
                        return (
                          def && (
                            <li key={a.id} className="panel flex items-center gap-3 p-3 pr-5">
                              <Badge id={a.id} rarity={def.rarity} size={48} />
                              <span>
                                <span className="block font-medium">{words(a.id)[0]}</span>
                                <span className="text-sm" style={{ color: RARITY[def.rarity] }}>
                                  {t(def.rarity)}
                                </span>
                              </span>
                            </li>
                          )
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-dim">–</p>
                  )}
                  <h2 className="mt-8 mb-3 text-xl">{t('activity')}</h2>
                  {u.activity.length ? (
                    <ul className="panel divide-y divide-line/70">
                      {u.activity.map((x) => (
                        <li key={`${x.kind}${x.at}`}>
                          <Link
                            to={x.kind === 'event' ? `/events/${x.ref}` : `/t/${x.ref}`}
                            className="row-link flex justify-between gap-4 px-4 py-3"
                          >
                            <span className="min-w-0">
                              <span className="block text-sm text-dim">{t(`did_${x.kind}`)}</span>
                              <span className="block truncate">{x.title}</span>
                            </span>
                            <span className="shrink-0 text-sm text-dim">{ago(x.at)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-dim">–</p>
                  )}
                </section>
                <aside className="min-w-0">
                  <h2 className="mb-3 text-xl">{t('games')}</h2>
                  {u.games.length ? (
                    <ul className="grid gap-2">
                      {u.games.map((x) => {
                        const g = games.find((y) => y.id === x.gameId);
                        return (
                          <li
                            key={x.gameId}
                            className="panel spine px-4 py-3"
                            style={{ '--game': g?.accent } as React.CSSProperties}
                          >
                            <span className="font-medium">{g?.name}</span>
                            <span className="block text-sm text-dim">
                              {[x.rank, x.role].filter(Boolean).join(', ')}
                            </span>
                          </li>
                        );
                      })}
                    </ul>
                  ) : (
                    <p className="text-dim">–</p>
                  )}
                  <h2 className="mt-8 mb-3 text-xl">{t('communities')}</h2>
                  <ul className="flex flex-wrap gap-2">
                    {u.communities.map((c) => (
                      <li key={c.slug}>
                        <Link className="chip min-h-9 hover:text-lime" to={`/c/${c.slug}`}>
                          {c.name}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </aside>
              </>
            )}
          </div>
        )
      }
    </Load>
  );
}

export function Friends() {
  const t = useT();
  const act = useAct();
  const [text, setText] = useState('');
  const [game, setGame] = useState('');
  const q = useApi<{
    friends: { card: Card; status: string; incoming: boolean; presence: string }[];
    blocked: { card: Card }[];
  }>('/api/friends');
  const found = useApi<{ users: { card: Card; bio: string }[] }>(
    text.length > 1 || game ? `/api/users?q=${encodeURIComponent(text)}${game ? `&game=${game}` : ''}` : null,
  );
  const send = useSend((v: [string, string]) => api(v[0], v[1]), ['/api/friends']);
  const run = (id: string, method: string, kind = 'friends') =>
    void act(() => send.mutateAsync([`/api/${kind}/${id}`, method]));
  return (
    <>
      <PageHead title={t('friends')} />
      <div className="grid gap-8 *:min-w-0 xl:grid-cols-2">
        <section>
          <Load q={q}>
            {(d) => {
              const asks = d.friends.filter((f) => f.status === 'pending' && f.incoming);
              const mine = d.friends.filter((f) => f.status === 'accepted');
              return (
                <>
                  {asks.length > 0 && (
                    <>
                      <h2 className="mb-3 text-xl">{t('requests')}</h2>
                      <ul className="panel mb-8 divide-y divide-line/70">
                        {asks.map((f) => (
                          <li key={f.card.id} className="flex flex-wrap items-center gap-3 p-3">
                            <div className="min-w-0 flex-1">
                              <Person user={f.card} size={40} sub={`@${f.card.handle}`} />
                            </div>
                            <button className="btn-main" onClick={() => run(f.card.id, 'POST')}>
                              {t('accept')}
                            </button>
                            <button className="btn-ghost" onClick={() => run(f.card.id, 'DELETE')}>
                              {t('decline')}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                  {mine.length ? (
                    <ul className="panel divide-y divide-line/70">
                      {mine.map((f) => (
                        <li key={f.card.id} className="flex items-center gap-3 p-3">
                          <div className="min-w-0 flex-1">
                            <Person
                              user={f.card}
                              size={40}
                              sub={
                                <span className="flex items-center gap-1.5">
                                  <span
                                    className={`size-2 rounded-full ${f.presence === 'online' ? 'bg-lime' : f.presence === 'offline' ? 'bg-line' : 'bg-gold'}`}
                                  />
                                  {t(`p_${f.presence}` as Key)}
                                </span>
                              }
                            />
                          </div>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <Empty text={t('noFriends')} />
                  )}
                  {d.blocked.length > 0 && (
                    <>
                      <h2 className="mt-8 mb-3 text-xl">{t('blocked')}</h2>
                      <ul className="panel divide-y divide-line/70">
                        {d.blocked.map((b) => (
                          <li key={b.card.id} className="flex items-center justify-between p-3">
                            <span>{b.card.name}</span>
                            <button className="btn-ghost" onClick={() => run(b.card.id, 'DELETE', 'blocks')}>
                              {t('unblock')}
                            </button>
                          </li>
                        ))}
                      </ul>
                    </>
                  )}
                </>
              );
            }}
          </Load>
        </section>
        <section>
          <h2 className="mb-3 text-xl">{t('findPlayers')}</h2>
          <div className="mb-4 grid gap-3 sm:grid-cols-[2fr_1fr]">
            <input
              type="search"
              className="field"
              aria-label={t('findPlayers')}
              placeholder={t('search')}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
            <GameSelect value={game} onChange={setGame} />
          </div>
          {found.data && (
            <ul className="panel divide-y divide-line/70">
              {found.data.users.map((u) => (
                <li key={u.card.id} className="p-3">
                  <Person user={u.card} size={40} sub={u.bio || `@${u.card.handle}`} />
                </li>
              ))}
              {!found.data.users.length && <li className="p-6 text-center text-dim">–</li>}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}

export function Achievements() {
  const t = useT();
  const me = useMe();
  const words = useAchievementText();
  const { num, ago } = useDates();
  const q = useApi<{
    rules: Record<string, { xp: number; daily: number }>;
    achievements: AchievementRow[];
    history: { id: number; action: string; amount: number; created_at: string }[];
  }>('/api/progress');
  return (
    <>
      <PageHead title={t('achievements')} />
      {me && (
        <section className="panel mb-8 flex items-center gap-5 p-5 sm:p-7">
          <Avatar user={me} size={84} />
          <div className="min-w-0 flex-1">
            <XpBar xp={me.xp} />
            <p className="mt-2 text-dim">
              {num(me.xpNext - me.xp)} {t('xpToNext')}
            </p>
          </div>
        </section>
      )}
      <Load q={q}>
        {(d) => (
          <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
            <ul className="grid content-start gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {d.achievements.map((a) => {
                const [name, about] = words(a.id, a.goal);
                return (
                  <li
                    key={a.id}
                    className="panel flex gap-4 p-4"
                    style={a.unlockedAt ? { borderColor: `${RARITY[a.rarity]}66` } : {}}
                  >
                    <Badge id={a.id} rarity={a.rarity} size={60} locked={!a.unlockedAt} />
                    <div className="min-w-0 flex-1">
                      <p className="font-display font-medium">{name}</p>
                      <p className="text-dim">{about}</p>
                      <p className="mt-1.5 flex flex-wrap gap-x-3 text-sm">
                        <span style={{ color: RARITY[a.rarity] }}>{t(a.rarity)}</span>
                        <span className="text-lime">+{a.xp} XP</span>
                        <span className="text-dim">
                          {a.unlockedAt ? ago(a.unlockedAt) : `${a.progress} / ${a.goal}`}
                        </span>
                      </p>
                      {!a.unlockedAt && (
                        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink">
                          <div
                            className="h-full bg-dim"
                            style={{ width: `${(a.progress / a.goal) * 100}%` }}
                          />
                        </div>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <aside>
              <h2 className="mb-3 text-xl">{t('howXp')}</h2>
              <ul className="panel mb-8 divide-y divide-line/70">
                {Object.entries(d.rules).map(([k, r]) => (
                  <li key={k} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span>
                      {t(`x_${k}` as Key)}
                      <span className="block text-sm text-dim">
                        {r.daily} {t('perDay')}
                      </span>
                    </span>
                    <span className="font-medium text-lime">+{r.xp}</span>
                  </li>
                ))}
              </ul>
              <h2 className="mb-3 text-xl">{t('history')}</h2>
              <ul className="panel divide-y divide-line/70">
                {d.history.map((h) => (
                  <li key={h.id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span>
                      {t(`x_${h.action}` as Key)}
                      <span className="block text-sm text-dim">{ago(h.created_at)}</span>
                    </span>
                    <span className={h.amount > 0 ? 'text-lime' : 'text-danger'}>
                      {h.amount > 0 && '+'}
                      {h.amount}
                    </span>
                  </li>
                ))}
              </ul>
            </aside>
          </div>
        )}
      </Load>
    </>
  );
}

export function Ranking() {
  const t = useT();
  return (
    <div className="max-w-5xl">
      <PageHead title={t('ranking')} />
      <RankList />
    </div>
  );
}

export function Notifications() {
  const t = useT();
  const act = useAct();
  const { ago } = useDates();
  const q = useApi<{ items: Notice[]; prefs: Record<string, boolean> }>('/api/notifications');
  const loaded = Boolean(q.data);
  useEffect(() => {
    if (loaded)
      void api('/api/notifications/read', 'POST')
        .then(() => queryClient.invalidateQueries({ queryKey: ['/api/me'] }))
        .catch(() => {});
  }, [loaded]);
  const pref = useSend(
    (v: { category: string; enabled: boolean }) => api('/api/notifications/prefs', 'PUT', v),
    ['/api/notifications'],
  );
  return (
    <>
      <PageHead title={t('notifications')} />
      <Load q={q}>
        {(d) => (
          <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_20rem]">
            <section>
              {d.items.length ? (
                <ul className="panel divide-y divide-line/70 overflow-hidden">
                  {d.items.map((n) => (
                    <li key={n.id}>
                      <Link
                        to={n.link}
                        className={`row-link flex items-center gap-3 p-4 ${n.read_at ? '' : 'bg-lime/5'}`}
                      >
                        {n.actor && <Avatar user={n.actor} size={38} />}
                        <span className="min-w-0 flex-1">
                          <span>
                            {n.actor && <strong className="font-medium">{n.actor.name} </strong>}
                            {t(noticeKey(n))}
                          </span>
                          <span className="block truncate text-dim">
                            {[n.data.title, n.data.reason, n.data.community].find(
                              (x) => typeof x === 'string',
                            ) ?? ''}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm text-dim">{ago(n.created_at)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty text={t('noNotifications')} />
              )}
            </section>
            <div>
              <DevicePush />
              <fieldset>
                <legend className="mb-3 font-display text-xl font-semibold">{t('notifyMe')}</legend>
                <div className="panel divide-y divide-line/70">
                  {NOTIFICATION_CATEGORIES.map((k) => (
                    <Toggle
                      key={k}
                      label={t(`k_${k}`)}
                      on={d.prefs[k] ?? true}
                      set={(enabled) => void act(() => pref.mutateAsync({ category: k, enabled }))}
                    />
                  ))}
                </div>
              </fieldset>
            </div>
          </div>
        )}
      </Load>
    </>
  );
}
export function SettingsPage() {
  const me = useMe();
  return me ? <SettingsForm me={me} /> : null;
}
function SettingsForm({ me }: { me: Me }) {
  const t = useT();
  const act = useAct();
  const games = useGames();
  const [mine, setMine] = useState(me.games);
  const [del, setDel] = useState(false);
  const save = useSend(
    (v: object) => api('/api/me', 'PATCH', v),
    ['/api/me', '/api/users', '/api/celebrations', '/api/ai'],
  );
  const patch = (id: string, v: object) =>
    setMine((l) => l.map((g) => (g.gameId === id ? { ...g, ...v } : g)));
  return (
    <div className="max-w-3xl">
      <PageHead title={t('settings')} />
      <Form
        action={t('save')}
        onSubmit={(f) =>
          act(
            () =>
              save.mutateAsync({
                displayName: str(f, 'name'),
                handle: str(f, 'handle'),
                bio: str(f, 'bio'),
                presence: str(f, 'presence'),
                dmPolicy: str(f, 'dm'),
                isPrivate: f.get('private') === 'on',
                aiEnabled: f.get('ai') === 'on',
                games: mine,
                links: Object.fromEntries(
                  LINK_KINDS.map((k) => [k, str(f, `link_${k}`).trim().replace(/^@/, '')] as const).filter(
                    ([, v]) => v !== '',
                  ),
                ) as Me['links'],
              }),
            'saved',
          )
        }
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('name')}>
            <input name="name" className="field" defaultValue={me.name} required maxLength={60} />
          </Field>
          <Field label={t('handle')}>
            <input
              name="handle"
              className="field"
              defaultValue={me.handle}
              required
              pattern="[a-z0-9_]{3,24}"
            />
          </Field>
        </div>
        <Field label={t('bio')}>
          <textarea name="bio" className="field" rows={4} maxLength={500} defaultValue={me.bio} />
        </Field>
        <fieldset>
          <legend className="label">{t('links')}</legend>
          <p className="mb-3 text-sm text-dim">{t('linksHelp')}</p>
          <div className="grid gap-3 sm:grid-cols-2">
            {LINK_KINDS.map((k) => (
              <Field key={k} label={LINK_NAMES[k]}>
                <input
                  name={`link_${k}`}
                  className="field"
                  defaultValue={me.links[k] ?? ''}
                  maxLength={40}
                  pattern="@?[\w.#\-]{2,40}"
                  autoCapitalize="none"
                  spellCheck={false}
                />
              </Field>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="label">{t('myGames')}</legend>
          <div className="grid gap-2">
            {games.map((g) => {
              const on = mine.find((x) => x.gameId === g.id);
              return (
                <div
                  key={g.id}
                  className="panel spine flex flex-wrap items-center gap-3 px-4 py-2"
                  style={{ '--game': g.accent } as React.CSSProperties}
                >
                  <label className="flex min-h-11 flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      className="size-5 accent-lime"
                      checked={Boolean(on)}
                      onChange={(e) =>
                        setMine((l) =>
                          e.target.checked
                            ? [...l, { gameId: g.id, rank: null, role: null }]
                            : l.filter((x) => x.gameId !== g.id),
                        )
                      }
                    />
                    {g.name}
                  </label>
                  {on && (
                    <>
                      <select
                        className="field w-auto"
                        aria-label="Rank"
                        value={on.rank ?? ''}
                        onChange={(e) => patch(g.id, { rank: e.target.value || null })}
                      >
                        <option value="">Rank</option>
                        {g.ranks.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                      <select
                        className="field w-auto"
                        aria-label={t('role')}
                        value={on.role ?? ''}
                        onChange={(e) => patch(g.id, { role: e.target.value || null })}
                      >
                        <option value="">{t('role')}</option>
                        {g.roles.map((r) => (
                          <option key={r}>{r}</option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('status')}>
            <select name="presence" className="field" defaultValue={me.presence}>
              {(['online', 'away', 'busy', 'invisible'] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`p_${p}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('dmPolicy')}>
            <select name="dm" className="field" defaultValue={me.dm_policy}>
              {(['everyone', 'friends', 'nobody'] as const).map((p) => (
                <option key={p} value={p}>
                  {t(`d_${p}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <div className="panel divide-y divide-line/70">
          <Toggle name="private" label={t('makePrivate')} on={me.is_private} />
          <Toggle name="ai" label={t('aiToggle')} on={me.ai_enabled} />
        </div>
      </Form>
      <section className="mt-12 border-t border-line pt-6">
        <h2 className="mb-4 text-xl">{t('privacy')}</h2>
        {(me.gifs ?? me.gifsSoon) && (
          <div className="panel mb-4">
            <GifToggle />
          </div>
        )}
        <div className="flex flex-wrap gap-3">
          <a className="btn-soft" href="/api/me/export" download="gamepro-lobby.json">
            <Download size={18} />
            {t('exportData')}
          </a>
          <button className="btn-bad" onClick={() => setDel(true)}>
            {t('deleteAccount')}
          </button>
        </div>
      </section>
      {del && (
        <Confirm
          title={t('deleteAccount')}
          text={t('deleteHint')}
          action={t('deleteAccount')}
          reason
          onClose={() => setDel(false)}
          onOk={async (confirm) => {
            if (await act(() => api('/api/me', 'DELETE', { confirm }))) location.href = '/';
          }}
        />
      )}
    </div>
  );
}
