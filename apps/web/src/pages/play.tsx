import { EVENT_KINDS, LOCALES } from '@lobby/shared';
import { Mic, Plus, Users } from 'lucide-react';
import { use, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import {
  api,
  useApi,
  useGames,
  useMe,
  useSend,
  type Card,
  type CommunityCard,
  type EventCard,
  type Lfg,
} from '../api';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import {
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
  useAct,
  useGame,
} from '../ui';
import { Moderation } from './community';

const soon = (h: number) => {
  const d = new Date(Date.now() + h * 3_600_000);
  d.setMinutes(0, 0, 0);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const iso = (f: FormData, k: string) => {
  const d = new Date(str(f, k));
  return Number.isNaN(d.getTime()) ? '' : d.toISOString();
};

export function LfgRow({ s }: { s: Lfg }) {
  const g = useGame(s.game_id);
  const t = useT();
  const { when } = useDates();
  return (
    <li>
      <Link
        to={`/lfg/${s.id}`}
        style={spine(g?.accent)}
        className="spine row-link flex items-center gap-4 p-4"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{s.title}</span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-dim">
            <GameTag id={s.game_id} />
            {s.mode && <span>{s.mode}</span>}
            {s.rank_min && <span>{s.rank_min}+</span>}
            {s.region && <span>{s.region}</span>}
            <span>{when(s.starts_at)}</span>
            {s.mic_required && <Mic size={15} aria-label={t('mic')} />}
          </span>
        </span>
        <span
          className="flex shrink-0 items-center gap-1"
          aria-label={`${s.filled} / ${s.slots} ${t('slots')}`}
        >
          {Array.from({ length: Math.min(s.slots, 6) }, (_, i) => (
            <span
              key={i}
              className="hex h-4 w-3.5"
              style={{ background: i < s.filled ? 'var(--color-lime)' : 'var(--color-line)' }}
            />
          ))}
          <span className="ml-1 text-sm text-dim tabular-nums">
            {s.filled}/{s.slots}
          </span>
        </span>
      </Link>
    </li>
  );
}
export function LfgPage() {
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const act = useAct();
  const go = useNavigate();
  const games = useGames();
  const [f, setF] = useState({ game: '', region: '', language: '' });
  const [open, setOpen] = useState(false);
  const [pick, setPick] = useState('');
  const g = games.find((x) => x.id === (pick || games[0]?.id));
  const filter = games.find((x) => x.id === f.game);
  const q = useApi<{ sessions: Lfg[] }>(`/api/lfg?${new URLSearchParams(f).toString()}`);
  const Opt = ({ name, label, list }: { name: string; label: Key; list: string[] }) => (
    <Field label={t(label)}>
      <select name={name} className="field">
        <option value="">{t('any')}</option>
        {list.map((x) => (
          <option key={x}>{x}</option>
        ))}
      </select>
    </Field>
  );
  return (
    <>
      <PageHead title={t('lfg')}>
        {me && (
          <button className="btn-main" onClick={() => setOpen(true)}>
            <Plus size={18} />
            {t('newLfg')}
          </button>
        )}
      </PageHead>
      <div className="mb-5 grid gap-3 sm:grid-cols-3">
        <GameSelect value={f.game} onChange={(game) => setF({ ...f, game, region: '' })} />
        <select
          className="field"
          aria-label={t('region')}
          value={f.region}
          disabled={!filter}
          onChange={(e) => setF({ ...f, region: e.target.value })}
        >
          <option value="">{t('region')}</option>
          {filter?.regions.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
        <select
          className="field"
          aria-label={t('language')}
          value={f.language}
          onChange={(e) => setF({ ...f, language: e.target.value })}
        >
          <option value="">{t('language')}</option>
          {LOCALES.map((l) => (
            <option key={l}>{l}</option>
          ))}
        </select>
      </div>
      <Load q={q}>
        {(d) =>
          d.sessions.length ? (
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {d.sessions.map((s) => (
                <LfgRow key={s.id} s={s} />
              ))}
            </ul>
          ) : (
            <Empty text={t('noLfg')} />
          )
        }
      </Load>
      {open && g && (
        <Modal title={t('newLfg')} onClose={() => setOpen(false)}>
          <Form
            key={g.id}
            action={t('newLfg')}
            onSubmit={async (d) => {
              let id = '';
              if (
                await act(async () => {
                  id = (
                    await api<{ id: string }>('/api/lfg', 'POST', {
                      gameId: g.id,
                      title: str(d, 'title'),
                      description: str(d, 'description'),
                      mode: orNull(d, 'mode'),
                      rankMin: orNull(d, 'rank'),
                      region: orNull(d, 'region'),
                      language: str(d, 'language'),
                      roles: d.getAll('roles'),
                      slots: Number(str(d, 'slots')),
                      startsAt: iso(d, 'starts'),
                      micRequired: d.get('mic') === 'on',
                    })
                  ).id;
                })
              )
                void go(`/lfg/${id}`);
            }}
          >
            <Field label={t('game')}>
              <select className="field" value={g.id} onChange={(e) => setPick(e.target.value)}>
                {games.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('title')}>
              <input name="title" className="field" required minLength={3} maxLength={100} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Opt name="mode" label="mode" list={g.modes} />
              <Opt name="rank" label="rankMin" list={g.ranks} />
              <Opt name="region" label="region" list={g.regions} />
            </div>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('slots')}>
                <input
                  name="slots"
                  type="number"
                  className="field"
                  min={1}
                  max={g.max_party - 1}
                  defaultValue={1}
                  required
                />
              </Field>
              <Field label={t('language')}>
                <select name="language" className="field" defaultValue={locale}>
                  {LOCALES.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              </Field>
              <Field label={t('startsAt')}>
                <input
                  name="starts"
                  type="datetime-local"
                  className="field"
                  defaultValue={soon(1)}
                  required
                />
              </Field>
            </div>
            <fieldset>
              <legend className="label">{t('rolesWanted')}</legend>
              <div className="flex flex-wrap gap-2">
                {g.roles.map((r) => (
                  <label
                    key={r}
                    className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 has-checked:border-lime/60 has-checked:text-lime"
                  >
                    <input type="checkbox" name="roles" value={r} className="accent-lime" />
                    {r}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" name="mic" className="size-5 accent-lime" />
              {t('mic')}
            </label>
            <Field label={t('description')}>
              <textarea name="description" className="field" rows={2} maxLength={1000} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
export function LfgDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { when } = useDates();
  const g = useGames();
  const q = useApi<{
    session: Lfg;
    isHost: boolean;
    applications: { card: Card; role: string | null; note: string; status: string }[];
  }>(`/api/lfg/${id}`);
  const send = useSend((v: [string, unknown]) => api(`/api/lfg/${id}${v[0]}`, 'POST', v[1]), ['/api/lfg']);
  const run = (path: string, data: unknown, done?: Key) => act(() => send.mutateAsync([path, data]), done);
  return (
    <Load q={q}>
      {({ session: s, isHost, applications }) => {
        const game = g.find((x) => x.id === s.game_id);
        const team = applications.filter((a) => a.status === 'accepted');
        const mine = applications.find((a) => a.card.id === me?.id);
        const live = s.status === 'open' || s.status === 'full';
        const facts: [Key, string | null][] = [
          ['mode', s.mode],
          ['rankMin', s.rank_min],
          ['region', s.region],
          ['language', s.language],
          ['rolesWanted', s.roles_wanted.join(', ')],
          ['startsAt', when(s.starts_at)],
        ];
        return (
          <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_26rem]">
            <section>
              <p className="mb-2 flex gap-4">
                <GameTag id={s.game_id} />
                <span className={live ? 'text-lime' : 'text-dim'}>{t(`st_${s.status}`)}</span>
              </p>
              <PageHead title={s.title}>{!isHost && <Report type="lfg" id={s.id} />}</PageHead>
              <Person user={s.host} size={44} sub={`${t('level')} ${s.host.level}`} />
              <dl className="panel my-6 grid gap-x-8 gap-y-4 p-5 sm:grid-cols-2">
                {facts
                  .filter(([, v]) => v)
                  .map(([k, v]) => (
                    <div key={k}>
                      <dt className="text-sm text-dim">{t(k)}</dt>
                      <dd className="font-medium">{v}</dd>
                    </div>
                  ))}
                {s.mic_required && (
                  <div className="flex items-center gap-2">
                    <Mic size={17} />
                    {t('mic')}
                  </div>
                )}
              </dl>
              {s.description && <Prose text={s.description} />}
              {!isHost &&
                (mine ? (
                  <p
                    role="status"
                    className={`mt-6 font-medium ${mine.status === 'accepted' ? 'text-lime' : 'text-dim'}`}
                  >
                    {t(mine.status === 'pending' ? 'applied' : (`a_${mine.status}` as Key))}
                  </p>
                ) : (
                  s.status === 'open' && (
                    <div className="panel mt-6 p-5">
                      <Form
                        action={t('apply')}
                        onSubmit={(f) =>
                          run('/apply', { role: orNull(f, 'role'), note: str(f, 'note') }, 'applied')
                        }
                      >
                        <Field label={t('role')}>
                          <select name="role" className="field">
                            <option value="">{t('any')}</option>
                            {game?.roles.map((r) => (
                              <option key={r}>{r}</option>
                            ))}
                          </select>
                        </Field>
                        <Field label={t('message')}>
                          <input name="note" className="field" maxLength={300} />
                        </Field>
                      </Form>
                    </div>
                  )
                ))}
              {isHost && live && (
                <div className="mt-6 flex flex-wrap gap-3">
                  <button className="btn-main" onClick={() => void run('/finish', { completed: true })}>
                    {t('finishLfg')}
                  </button>
                  <button className="btn-ghost" onClick={() => void run('/finish', { completed: false })}>
                    {t('closeLfg')}
                  </button>
                </div>
              )}
            </section>
            <aside>
              <h2 className="mb-3 text-xl">
                {t('team')}{' '}
                <span className="text-dim tabular-nums">
                  {team.length + 1}/{s.slots + 1}
                </span>
              </h2>
              <ul className="panel mb-8 grid gap-3 p-4">
                <li>
                  <Person user={s.host} size={40} />
                </li>
                {team.map((a) => (
                  <li key={a.card.id}>
                    <Person user={a.card} size={40} sub={a.role ?? undefined} />
                  </li>
                ))}
              </ul>
              {isHost && (
                <>
                  <h2 className="mb-3 text-xl">{t('candidates')}</h2>
                  <ul className="panel divide-y divide-line/70">
                    {applications
                      .filter((a) => a.status === 'pending')
                      .map((a) => (
                        <li key={a.card.id} className="grid gap-3 p-4">
                          <Person user={a.card} size={40} sub={[a.role, a.note].filter(Boolean).join(': ')} />
                          {live && (
                            <div className="flex gap-2">
                              <button
                                className="btn-main"
                                disabled={s.status === 'full'}
                                onClick={() => void run(`/applications/${a.card.id}`, { accept: true })}
                              >
                                {t('accept')}
                              </button>
                              <button
                                className="btn-ghost"
                                onClick={() => void run(`/applications/${a.card.id}`, { accept: false })}
                              >
                                {t('decline')}
                              </button>
                            </div>
                          )}
                        </li>
                      ))}
                    {!applications.some((a) => a.status === 'pending') && (
                      <li className="p-5 text-center text-dim">–</li>
                    )}
                  </ul>
                </>
              )}
            </aside>
          </div>
        );
      }}
    </Load>
  );
}

export function EventRow({ e }: { e: EventCard }) {
  const g = useGame(e.game_id);
  const t = useT();
  const { when, num } = useDates();
  return (
    <li>
      <Link
        to={`/events/${e.id}`}
        style={spine(g?.accent)}
        className="spine row-link flex items-center gap-4 p-4"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{e.title}</span>
          <span className="mt-1 flex flex-wrap gap-x-3 text-sm text-dim">
            <span className="text-text">{when(e.starts_at)}</span>
            <span>{t(`e_${e.kind}` as Key)}</span>
            <GameTag id={e.game_id} />
            {e.community && <span>{e.community}</span>}
          </span>
        </span>
        <span className="flex shrink-0 items-center gap-1.5 text-sm text-dim tabular-nums">
          <Users size={16} aria-label={t('participants')} />
          {num(e.participant_count)}
          {e.capacity && `/${num(e.capacity)}`}
        </span>
      </Link>
    </li>
  );
}
export function Events() {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const go = useNavigate();
  const [game, setGame] = useState('');
  const [open, setOpen] = useState(false);
  const q = useApi<{ events: EventCard[] }>(`/api/events?game=${game}`);
  const mine = useApi<{ communities: CommunityCard[] }>(open ? '/api/communities?mine=1' : null);
  return (
    <>
      <PageHead title={t('events')}>
        {me && (
          <button className="btn-main" onClick={() => setOpen(true)}>
            <Plus size={18} />
            {t('newEvent')}
          </button>
        )}
      </PageHead>
      <div className="mb-5 max-w-xs">
        <GameSelect value={game} onChange={setGame} />
      </div>
      <Load q={q}>
        {(d) =>
          d.events.length ? (
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {d.events.map((e) => (
                <EventRow key={e.id} e={e} />
              ))}
            </ul>
          ) : (
            <Empty text={t('noEvents')} />
          )
        }
      </Load>
      {open && (
        <Modal title={t('newEvent')} onClose={() => setOpen(false)}>
          <Form
            action={t('newEvent')}
            onSubmit={async (f) => {
              let id = '';
              if (
                await act(async () => {
                  id = (
                    await api<{ id: string }>('/api/events', 'POST', {
                      title: str(f, 'title'),
                      description: str(f, 'description'),
                      kind: str(f, 'kind'),
                      gameId: orNull(f, 'game'),
                      communityId: orNull(f, 'community'),
                      startsAt: iso(f, 'starts'),
                      endsAt: iso(f, 'ends'),
                      capacity: Number(str(f, 'capacity')) || null,
                    })
                  ).id;
                })
              )
                void go(`/events/${id}`);
            }}
          >
            <Field label={t('title')}>
              <input name="title" className="field" required minLength={3} maxLength={100} autoFocus />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('kind')}>
                <select name="kind" className="field">
                  {EVENT_KINDS.map((k) => (
                    <option key={k} value={k}>
                      {t(`e_${k}`)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('game')}>
                <GameSelect />
              </Field>
              <Field label={t('community')}>
                <select name="community" className="field">
                  <option value="">–</option>
                  {mine.data?.communities.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('startsAt')}>
                <input
                  name="starts"
                  type="datetime-local"
                  className="field"
                  defaultValue={soon(24)}
                  required
                />
              </Field>
              <Field label={t('endsAt')}>
                <input name="ends" type="datetime-local" className="field" defaultValue={soon(26)} required />
              </Field>
            </div>
            <Field label={t('capacity')}>
              <input name="capacity" type="number" min={2} max={10000} className="field" />
            </Field>
            <Field label={t('description')}>
              <textarea name="description" rows={3} maxLength={4000} className="field" />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
export function EventDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { when, num } = useDates();
  const [cancel, setCancel] = useState(false);
  const q = useApi<{ event: EventCard; canManage: boolean; participants: Card[] }>(`/api/events/${id}`);
  const send = useSend((v: [string, string]) => api(`/api/events/${id}${v[0]}`, v[1]), ['/api/events']);
  return (
    <Load q={q}>
      {({ event: e, canManage, participants }) => (
        <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <section>
            <p className="mb-2 flex flex-wrap gap-4 text-dim">
              <span>{t(`e_${e.kind}` as Key)}</span>
              <GameTag id={e.game_id} />
              {e.community_slug && (
                <Link to={`/c/${e.community_slug}`} className="hover:text-lime">
                  {e.community}
                </Link>
              )}
            </p>
            <PageHead title={e.title}>
              {me && !e.canceled_at && (
                <div className="flex gap-2">
                  <button
                    className={e.joined ? 'btn-soft' : 'btn-main'}
                    onClick={() => void act(() => send.mutateAsync(['/join', 'PUT']))}
                  >
                    {t(e.joined ? 'notGoing' : 'going')}
                  </button>
                  {canManage && (
                    <button className="btn-bad" onClick={() => setCancel(true)}>
                      {t('cancelEvent')}
                    </button>
                  )}
                </div>
              )}
            </PageHead>
            {e.canceled_at && (
              <p role="status" className="panel mb-5 border-danger/50 px-4 py-3 text-danger">
                {t('canceled')}
              </p>
            )}
            <dl className="panel mb-6 grid gap-4 p-5 sm:grid-cols-2">
              <div>
                <dt className="text-sm text-dim">{t('startsAt')}</dt>
                <dd className="font-medium">{when(e.starts_at)}</dd>
              </div>
              <div>
                <dt className="text-sm text-dim">{t('endsAt')}</dt>
                <dd className="font-medium">{when(e.ends_at)}</dd>
              </div>
            </dl>
            <Prose text={e.description} />
            <div className="mt-6">
              <Person user={e.host} size={44} sub={`@${e.host.handle}`} />
            </div>
          </section>
          <aside>
            <h2 className="mb-3 text-xl">
              {t('participants')}{' '}
              <span className="text-dim tabular-nums">
                {num(e.participant_count)}
                {e.capacity && `/${num(e.capacity)}`}
              </span>
            </h2>
            <ul className="panel grid gap-3 p-4">
              {participants.map((p) => (
                <li key={p.id}>
                  <Person user={p} size={36} />
                </li>
              ))}
            </ul>
          </aside>
          {cancel && (
            <Confirm
              title={t('cancelEvent')}
              text={t('confirmRemove')}
              action={t('cancelEvent')}
              onClose={() => setCancel(false)}
              onOk={() => act(() => send.mutateAsync(['', 'DELETE']))}
            />
          )}
        </div>
      )}
    </Load>
  );
}

export function Games() {
  const t = useT();
  const { num } = useDates();
  const games = useGames();
  return (
    <>
      <PageHead title={t('games')} />
      <div className="grid gap-5 md:grid-cols-2">
        {games.map((g) => (
          <section
            key={g.id}
            className="panel spine overflow-hidden p-6"
            style={{
              ...spine(g.accent),
              backgroundImage: `linear-gradient(110deg, ${g.accent}26, transparent 60%)`,
            }}
          >
            <h2 className="text-2xl" style={{ color: g.accent }}>
              {g.name}
            </h2>
            <p className="text-dim">{g.genre}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Link className="btn-soft" to={`/forum?game=${g.id}`}>
                {t('forum')}
              </Link>
              <Link className="btn-soft" to="/communities">
                {num(g.communities)} {t('communities').toLowerCase()}
              </Link>
              <Link className="btn-soft" to="/lfg">
                {num(g.lfg)} {t('team').toLowerCase()}
              </Link>
              <Link className="btn-soft" to="/friends">
                {num(g.players)} {t('players')}
              </Link>
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

export function Admin() {
  const t = useT();
  const me = useMe();
  const { num, ago } = useDates();
  const q = useApi<{
    metrics: Record<string, number>;
    audit: { id: number; action: string; actor: string | null; reason: string | null; created_at: string }[];
  }>(me?.staff_role && me.staff_role !== 'moderator' ? '/api/admin/overview' : null);
  if (!me?.staff_role) return <Empty text={t('notFound')} />;
  return (
    <>
      <PageHead title={t('admin')} />
      {q.data && (
        <dl className="panel mb-8 grid grid-cols-2 gap-x-6 gap-y-5 p-6 sm:grid-cols-3 xl:grid-cols-5">
          {Object.entries(q.data.metrics).map(([k, v]) => (
            <div key={k}>
              <dt className="text-sm text-dim">{k}</dt>
              <dd className="font-display text-2xl font-semibold tabular-nums">
                {k === 'db_bytes' ? `${num(Math.round(v / 1_048_576))} MB` : num(v)}
              </dd>
            </div>
          ))}
        </dl>
      )}
      <Moderation />
      {q.data && (
        <>
          <h2 className="mt-8 mb-3 text-lg">{t('auditLog')}</h2>
          <ul className="panel divide-y divide-line/70">
            {q.data.audit.map((e) => (
              <li key={e.id} className="flex flex-wrap gap-x-4 px-4 py-2.5">
                <span className="font-medium">{e.action}</span>
                <span className="text-dim">@{e.actor ?? '–'}</span>
                <span className="text-dim">{e.reason}</span>
                <span className="ml-auto text-sm text-dim">{ago(e.created_at)}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}
