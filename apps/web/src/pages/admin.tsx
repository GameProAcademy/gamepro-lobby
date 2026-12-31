import { Plus } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { AgentsAdmin } from './agents-admin';
import { AiAdmin } from '../ai';
import { api, useApi, useSend, type Card, type AchievementRow, type Me } from '../api';
import { Badge, useAchievementText } from '../celebrate';
import { Art } from '../art';
import { CoverPick, useImages } from '../images';
import { hasKey, useDates, useT, type Key } from '../i18n';
import {
  AuditList,
  Confirm,
  Empty,
  Field,
  Form,
  Load,
  Loading,
  Modal,
  PageHead,
  Person,
  spine,
  str,
  Tabs,
  useAct,
  type AuditRow,
} from '../ui';
import { Moderation } from './community';

const RANK = { moderator: 1, admin: 2, super_admin: 3 };
type Staff = keyof typeof RANK;
interface UserRow {
  card: Card;
  gamepro_id: string | null;
  staff_role: Staff | null;
  created_at: string;
  last_seen_at: string;
  suspended_until: string | null;
  reports: number;
}
interface GameRow {
  id: string;
  name: string;
  genre: string;
  accent: string;
  aliases: string;
  cover: string | null;
  modes: string[];
  ranks: string[];
  roles: string[];
  regions: string[];
  max_party: number;
  active: boolean;
}

export function Admin() {
  const t = useT();
  const { data, isLoading } = useApi<{ user: Me | null }>('/api/me');
  const role = data?.user?.staff_role;
  const full = role === 'admin' || role === 'super_admin';
  const [tab, setTab] = useState<
    | 'overview'
    | 'users'
    | 'communities'
    | 'reports'
    | 'games'
    | 'progression'
    | 'assistant'
    | 'agents'
    | 'health'
    | 'auditLog'
  >();
  const q = useApi<{ metrics: Record<string, number>; audit: AuditRow[] }>(
    full ? '/api/admin/overview' : null,
  );
  if (isLoading) return <Loading />;
  if (!role) return <Empty text={t('notFound')} />;
  const at = tab ?? (full ? 'overview' : 'reports');
  return (
    <>
      <PageHead title={t('admin')} />
      <Tabs
        list={
          full
            ? ([
                'overview',
                'users',
                'communities',
                'reports',
                'games',
                'progression',
                'assistant',
                'agents',
                'health',
                'auditLog',
              ] as const)
            : (['reports', 'users', 'communities'] as const)
        }
        value={at}
        onChange={setTab}
      />
      {at === 'overview' && <Load q={q}>{(d) => <Metrics data={d.metrics} />}</Load>}
      {at === 'users' && <Users role={role} selfId={data?.user?.id} />}
      {at === 'communities' && <CommunitiesAdmin full={full} />}
      {at === 'reports' && <Moderation />}
      {at === 'games' && <GamesAdmin />}
      {at === 'progression' && <Progression />}
      {at === 'assistant' && <AiAdmin />}
      {at === 'agents' && <AgentsAdmin />}
      {at === 'health' && <Health />}
      {at === 'auditLog' && <Load q={q}>{(d) => <AuditList events={d.audit} />}</Load>}
    </>
  );
}

function Metrics({ data }: { data: Record<string, number> }) {
  const t = useT();
  const { num } = useDates();
  return (
    <dl className="panel grid grid-cols-2 gap-x-6 gap-y-5 p-6 sm:grid-cols-3 xl:grid-cols-5">
      {Object.entries(data).map(([k, v]) => {
        const key = `m_${k}`;
        return (
          <div key={k} className="flex flex-col justify-between gap-1">
            <dt className="text-sm text-dim">{hasKey(key) ? t(key) : k}</dt>
            <dd className="font-display text-2xl font-semibold tabular-nums">
              {k.endsWith('_bytes') ? `${num(Math.round(v / 1_048_576))} MB` : num(v)}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Users({ role, selfId }: { role: Staff; selfId: string | undefined }) {
  const t = useT();
  const act = useAct();
  const { ago, when, num } = useDates();
  const [find, setFind] = useState('');
  const [only, setOnly] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<{ user: UserRow; action: 'suspend' | 'restore' | 'role' | 'xp' } | null>(
    null,
  );
  const q = useApi<{ users: UserRow[]; more: boolean }>(
    `/api/admin/users?${new URLSearchParams({ q: find, only, page: String(page) }).toString()}`,
  );
  const send = useSend(
    (v: { id: string; data: object }) => api(`/api/admin/users/${v.id}`, 'POST', v.data),
    ['/api/admin'],
  );
  const run = async (data: object) => {
    if (open && (await act(() => send.mutateAsync({ id: open.user.card.id, data }), 'saved'))) setOpen(null);
  };
  return (
    <>
      <div className="mb-4 grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem]">
        <input
          type="search"
          className="field"
          placeholder={t('findUser')}
          aria-label={t('findUser')}
          value={find}
          maxLength={40}
          onChange={(e) => {
            setFind(e.target.value);
            setPage(1);
          }}
        />
        <select
          className="field"
          aria-label={t('users')}
          value={only}
          onChange={(e) => {
            setOnly(e.target.value);
            setPage(1);
          }}
        >
          <option value="">{t('everyone')}</option>
          <option value="suspended">{t('onlySuspended')}</option>
          <option value="staff">{t('onlyStaff')}</option>
        </select>
      </div>
      <Load q={q}>
        {(d) =>
          d.users.length ? (
            <ul className="panel divide-y divide-line/70">
              {d.users.map((u) => {
                const can = u.card.id !== selfId && (!u.staff_role || RANK[u.staff_role] < RANK[role]);
                return (
                  <li key={u.card.id} className="flex flex-wrap items-center gap-x-5 gap-y-2 p-4">
                    <div className="min-w-0 flex-1 basis-60">
                      <Person
                        user={u.card}
                        size={40}
                        sub={[`@${u.card.handle}`, u.gamepro_id].filter(Boolean).join(', ')}
                      />
                    </div>
                    <p className="text-sm text-dim">
                      {u.staff_role && (
                        <span className="mr-3 font-medium text-lime">{t(`s_${u.staff_role}`)}</span>
                      )}
                      {u.suspended_until && (
                        <span className="mr-3 text-danger">
                          {t('suspendedUntil')} {when(u.suspended_until)}
                        </span>
                      )}
                      {u.reports > 0 && (
                        <span className="mr-3 text-gold">
                          {t('m_open_reports')}: {num(u.reports)}
                        </span>
                      )}
                      {/* 1970: conta aberta pelo GamePro ID, a pessoa ainda não entrou. */}
                      {t('lastSeen')}: {Date.parse(u.last_seen_at) > 0 ? ago(u.last_seen_at) : '—'}
                    </p>
                    {can && (
                      <div className="flex flex-wrap gap-2">
                        {role === 'super_admin' && (
                          <button className="btn-ghost" onClick={() => setOpen({ user: u, action: 'role' })}>
                            {t('staffRole')}
                          </button>
                        )}
                        {role !== 'moderator' && (
                          <button className="btn-ghost" onClick={() => setOpen({ user: u, action: 'xp' })}>
                            {t('adjustXp')}
                          </button>
                        )}
                        <button
                          className="btn-soft"
                          onClick={() =>
                            setOpen({ user: u, action: u.suspended_until ? 'restore' : 'suspend' })
                          }
                        >
                          {t(u.suspended_until ? 'restoreUser' : 'suspendUser')}
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Empty text={t('noUsers')} />
          )
        }
      </Load>
      {(page > 1 || q.data?.more) && (
        <div className="mt-4 flex justify-between">
          <button className="btn-soft" disabled={page === 1} onClick={() => setPage(page - 1)}>
            {t('prevPage')}
          </button>
          <button className="btn-soft" disabled={!q.data?.more} onClick={() => setPage(page + 1)}>
            {t('nextPage')}
          </button>
        </div>
      )}
      {open?.action === 'restore' && (
        <Confirm
          title={`${t('restoreUser')}: ${open.user.card.name}`}
          text={t('reasonSeen')}
          action={t('restoreUser')}
          reason
          onClose={() => setOpen(null)}
          onOk={(reason) => run({ action: 'restore', reason })}
        />
      )}
      {open && open.action !== 'restore' && (
        <Modal
          title={`${t({ suspend: 'suspendUser', role: 'staffRole', xp: 'adjustXp' }[open.action] as 'staffRole')}: ${open.user.card.name}`}
          onClose={() => setOpen(null)}
        >
          <Form
            action={t(open.action === 'suspend' ? 'suspendUser' : 'save')}
            onSubmit={(f) =>
              run(
                open.action === 'suspend'
                  ? { action: 'suspend', days: Number(str(f, 'days')), reason: str(f, 'reason') }
                  : open.action === 'xp'
                    ? { action: 'xp', amount: Number(str(f, 'amount')), reason: str(f, 'reason') }
                    : { action: 'role', role: str(f, 'role') || null, reason: str(f, 'reason') },
              )
            }
          >
            {open.action === 'suspend' ? (
              <Field label={t('suspendDays')}>
                <input
                  name="days"
                  type="number"
                  className="field"
                  required
                  min={1}
                  max={3650}
                  defaultValue={7}
                />
              </Field>
            ) : open.action === 'xp' ? (
              <Field label={t('xpAmount')}>
                <input name="amount" type="number" className="field" required min={-10000} max={10000} />
              </Field>
            ) : (
              <Field label={t('staffRole')}>
                <select name="role" className="field" defaultValue={open.user.staff_role ?? ''}>
                  <option value="">{t('s_none')}</option>
                  <option value="moderator">{t('s_moderator')}</option>
                  <option value="admin">{t('s_admin')}</option>
                </select>
              </Field>
            )}
            <Field label={t('reasonSeen')}>
              <input name="reason" className="field" required minLength={3} maxLength={300} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}

const LISTS = ['modes', 'ranks', 'roles', 'regions'] as const;
function GamesAdmin() {
  const t = useT();
  const act = useAct();
  const q = useApi<{ games: GameRow[] }>('/api/admin/games');
  const [open, setOpen] = useState<GameRow | 'new' | null>(null);
  const send = useSend(
    (v: { id: string; data: object }) => api(`/api/admin/games/${v.id}`, 'PUT', v.data),
    ['/api/admin', '/api/games'],
  );
  const g = open === 'new' ? null : open;
  const cover = useImages(1, 1200);
  const [text, setText] = useState('');
  const edit = (x: GameRow | 'new') => {
    cover.setList([]);
    cover.setDropped(false);
    setOpen(x);
  };
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          className="field flex-1 basis-56"
          aria-label={t('searchGames')}
          placeholder={t('searchGames')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn-main" onClick={() => edit('new')}>
          <Plus size={18} />
          {t('newGame')}
        </button>
      </div>
      <Load q={q}>
        {(d) => (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {d.games
              .filter((x) =>
                `${x.name} ${x.id} ${x.aliases} ${x.genre}`.toLowerCase().includes(text.trim().toLowerCase()),
              )
              .map((x) => (
                <li key={x.id} className="panel spine flex items-center gap-4 p-4" style={spine(x.accent)}>
                  <span className="relative h-16 w-12 shrink-0 overflow-hidden rounded-md border border-line">
                    <Art id={x.id} accent={x.accent} className="absolute inset-0 size-full" tall />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-display text-lg font-semibold">{x.name}</p>
                    <p className="truncate text-sm text-dim">{x.genre}</p>
                  </div>
                  {!x.active && <span className="text-sm text-gold">{t('gameHidden')}</span>}
                  <button className="btn-soft" onClick={() => edit(x)}>
                    {t('edit')}
                  </button>
                </li>
              ))}
          </ul>
        )}
      </Load>
      {open && (
        <Modal title={g?.name ?? t('newGame')} onClose={() => setOpen(null)}>
          <Form
            wait={cover.busy > 0}
            action={t('save')}
            onSubmit={async (f) => {
              const lists = Object.fromEntries(
                LISTS.map((k) => [
                  k,
                  str(f, k)
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean),
                ]),
              );
              const data = {
                ...lists,
                name: str(f, 'name'),
                genre: str(f, 'genre'),
                aliases: str(f, 'aliases'),
                ...cover.change(g?.cover ?? null),
                accent: str(f, 'accent'),
                maxParty: Number(str(f, 'maxParty')),
                active: f.has('active'),
              };
              if (await act(() => send.mutateAsync({ id: g?.id ?? str(f, 'id'), data }), 'saved'))
                setOpen(null);
            }}
          >
            {!g && (
              <Field label={t('gameId')}>
                <input name="id" className="field" required pattern="[a-z0-9\-]{2,40}" maxLength={40} />
              </Field>
            )}
            <Field label={t('name')}>
              <input
                name="name"
                className="field"
                required
                minLength={2}
                maxLength={60}
                defaultValue={g?.name}
              />
            </Field>
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label={t('genre')}>
                <input
                  name="genre"
                  className="field"
                  required
                  minLength={2}
                  maxLength={40}
                  defaultValue={g?.genre}
                />
              </Field>
              <Field label={t('maxParty')}>
                <input
                  name="maxParty"
                  type="number"
                  className="field"
                  required
                  min={2}
                  max={100}
                  defaultValue={g?.max_party ?? 5}
                />
              </Field>
              <Field label={t('accentColor')}>
                <input name="accent" type="color" className="field" defaultValue={g?.accent ?? '#a4ee65'} />
              </Field>
            </div>
            <fieldset>
              <legend className="label">{t('gameCover')}</legend>
              <p className="mb-3 text-sm text-dim">{t('gameCoverHelp')}</p>
              <div className="grid gap-3">
                <CoverPick images={cover} current={g?.cover ?? null} tall />
              </div>
            </fieldset>
            <Field label={t('gameAliases')}>
              <input name="aliases" className="field" maxLength={200} defaultValue={g?.aliases} />
            </Field>
            {LISTS.map((k) => (
              <Field key={k} label={t(`${k}List`)}>
                <input name={k} className="field" defaultValue={g?.[k].join(', ')} />
              </Field>
            ))}
            <label className="flex min-h-11 items-center gap-3">
              <input
                name="active"
                type="checkbox"
                className="size-5 accent-lime"
                defaultChecked={g?.active ?? true}
              />
              {t('gameActive')}
            </label>
          </Form>
        </Modal>
      )}
    </>
  );
}

interface Rule {
  xp: number;
  daily: number;
  cooldown: number;
}
type Prize = AchievementRow & { active: boolean; unlocks: number };
function Progression() {
  const t = useT();
  const act = useAct();
  const words = useAchievementText();
  const { num } = useDates();
  const q = useApi<{ rules: Record<string, Rule>; achievements: Prize[] }>('/api/admin/rules');
  const [open, setOpen] = useState<{ rule: string; now: Rule } | { prize: Prize } | null>(null);
  const send = useSend(
    (v: { path: string; data: object }) => api(`/api/admin/${v.path}`, 'PUT', v.data),
    ['/api/admin', '/api/progress'],
  );
  const save = async (path: string, data: object) => {
    if (await act(() => send.mutateAsync({ path, data }), 'saved')) setOpen(null);
  };
  const number = (name: string, label: Key, value: number, min: number, max: number) => (
    <Field label={t(label)}>
      <input name={name} type="number" className="field" required min={min} max={max} defaultValue={value} />
    </Field>
  );
  return (
    <>
      <p className="mb-6 max-w-[72ch] text-dim">{t('progressionText')}</p>
      <Load q={q}>
        {(d) => (
          <div className="grid gap-8 *:min-w-0 xl:grid-cols-2">
            <section>
              <h2 className="mb-3 text-xl">{t('howXp')}</h2>
              <ul className="panel divide-y divide-line/70">
                {Object.entries(d.rules).map(([k, r]) => (
                  <li key={k} className="flex items-center gap-4 px-4 py-2.5">
                    <span className="min-w-0 flex-1">
                      {t(`x_${k}` as Key)}
                      <span className="block text-sm text-dim">
                        {r.xp && r.daily ? `+${r.xp} XP, ${r.daily} ${t('perDay')}` : t('ruleOff')}
                      </span>
                    </span>
                    <button className="btn-ghost" onClick={() => setOpen({ rule: k, now: r })}>
                      {t('edit')}
                    </button>
                  </li>
                ))}
              </ul>
            </section>
            <section>
              <h2 className="mb-3 text-xl">{t('achievements')}</h2>
              <ul className="panel divide-y divide-line/70">
                {d.achievements.map((a) => {
                  const [name, about] = words(a.id, a.goal);
                  return (
                    <li key={a.id} className="flex items-center gap-4 px-4 py-2.5">
                      <Badge id={a.id} rarity={a.rarity} size={40} locked={!a.active} />
                      <span className="min-w-0 flex-1">
                        {name}
                        <span className="block text-sm text-dim">
                          {about}, +{a.xp} XP. {t('unlockedBy')}: {num(a.unlocks)}
                        </span>
                        {!a.active && <span className="block text-sm text-gold">{t('ruleOff')}</span>}
                      </span>
                      <button className="btn-ghost" onClick={() => setOpen({ prize: a })}>
                        {t('edit')}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          </div>
        )}
      </Load>
      {open && 'rule' in open && (
        <Modal title={t(`x_${open.rule}` as Key)} onClose={() => setOpen(null)}>
          <Form
            action={t('save')}
            onSubmit={(f) =>
              save(`rules/${open.rule}`, {
                xp: Number(str(f, 'xp')),
                daily: Number(str(f, 'daily')),
                cooldown: Number(str(f, 'cooldown')),
              })
            }
          >
            {number('xp', 'xpEach', open.now.xp, 0, 500)}
            {number('daily', 'dailyMax', open.now.daily, 0, 100)}
            {number('cooldown', 'cooldownSeconds', open.now.cooldown, 0, 86400)}
          </Form>
        </Modal>
      )}
      {open && 'prize' in open && (
        <Modal title={words(open.prize.id)[0]} onClose={() => setOpen(null)}>
          <Form
            action={t('save')}
            onSubmit={(f) =>
              save(`achievements/${open.prize.id}`, {
                xp: Number(str(f, 'xp')),
                goal: open.prize.goal === 1 ? 1 : Number(str(f, 'goal')),
                active: f.has('active'),
              })
            }
          >
            {number('xp', 'xpEach', open.prize.xp, 0, 1000)}
            {open.prize.goal > 1 && number('goal', 'goalNumber', open.prize.goal, 2, 100000)}
            <label className="flex min-h-11 items-center gap-3">
              <input
                name="active"
                type="checkbox"
                className="size-5 accent-lime"
                defaultChecked={open.prize.active}
              />
              {t('prizeActive')}
            </label>
            <p className="text-sm text-dim">{t('prizeNote')}</p>
          </Form>
        </Modal>
      )}
    </>
  );
}

interface HealthData {
  version: string;
  dbMs: number;
  limits: Record<'db' | 'images' | 'errors', { used: number; max: number }> & { failed: string | null };
  errors: { route: string; n: number; last_at: string }[];
  jobs: { job: string; ok: boolean; detail: string; ran_at: string }[];
}
function Health() {
  const t = useT();
  const { num, ago } = useDates();
  const q = useApi<HealthData>('/api/admin/health');
  const mb = (n: number) => `${num(Math.round(n / 1_048_576))} MB`;
  return (
    <Load q={q}>
      {(d) => (
        <div className="grid gap-8 *:min-w-0 xl:grid-cols-2">
          <section>
            <h2 className="mb-3 text-xl">{t('limits')}</h2>
            <ul className="panel grid gap-5 p-5">
              {(['db', 'images', 'errors'] as const).map((k) => {
                const { used, max } = d.limits[k];
                const share = Math.min(1, used / max);
                return (
                  <li key={k}>
                    <p className="flex justify-between gap-3">
                      <span>{t(`h_${k}`)}</span>
                      <span className="text-dim tabular-nums">
                        {k === 'errors' ? `${num(used)} / ${num(max)}` : `${mb(used)} / ${mb(max)}`}
                      </span>
                    </p>
                    <div className="mt-2 h-2 overflow-hidden rounded-full bg-ink">
                      <div
                        className={`h-full ${share >= 0.8 ? 'bg-danger' : 'bg-lime'}`}
                        style={{ width: `${share * 100}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-sm text-dim">{t('healthText')}</p>
            <p className="mt-3 text-sm break-all text-dim">
              {t('dbAnswer')}: {num(d.dbMs)} ms. {t('version')}: {d.version.slice(0, 12)}
            </p>
          </section>
          <section>
            <h2 className="mb-3 text-xl">{t('dailyJobs')}</h2>
            {d.jobs.length ? (
              <ul className="panel mb-8 divide-y divide-line/70">
                {d.jobs.map((j) => (
                  <li key={j.job} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span>{hasKey(`j_${j.job}`) ? t(`j_${j.job}` as Key) : j.job}</span>
                    <span className={j.ok ? 'text-lime' : 'text-danger'}>
                      {t(j.ok ? 'jobOk' : 'jobFailed')}
                      <span className="ml-3 text-sm text-dim">{ago(j.ran_at)}</span>
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={t('noJobs')} />
            )}
            <h2 className="mb-3 text-xl">{t('errorsWeek')}</h2>
            {d.errors.length ? (
              <ul className="panel divide-y divide-line/70">
                {d.errors.map((e) => (
                  <li key={e.route} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span className="min-w-0 break-all">{e.route}</span>
                    <span className="shrink-0 text-sm text-dim">
                      {num(e.n)}, {ago(e.last_at)}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <Empty text={t('noErrors')} />
            )}
          </section>
        </div>
      )}
    </Load>
  );
}

interface CommunityRow {
  id: string;
  slug: string;
  name: string;
  visibility: 'public' | 'private' | 'invite';
  member_count: number;
  featured: boolean;
  removed: boolean;
  owner: Card;
  topics: number;
  reports: number;
}
function CommunitiesAdmin({ full }: { full: boolean }) {
  const t = useT();
  const act = useAct();
  const { num } = useDates();
  const [find, setFind] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<CommunityRow | null>(null);
  const q = useApi<{ communities: CommunityRow[]; more: boolean }>(
    `/api/admin/communities?${new URLSearchParams({ q: find, page: String(page) }).toString()}`,
  );
  const send = useSend(
    (v: { id: string; data: object }) => api(`/api/admin/communities/${v.id}`, 'POST', v.data),
    ['/api/admin', '/api/communities'],
  );
  const title = (c: CommunityRow) => t(c.removed ? 'restoreCommunity' : 'removeCommunity');
  return (
    <>
      <input
        type="search"
        className="field mb-4"
        placeholder={t('search')}
        aria-label={t('search')}
        value={find}
        maxLength={40}
        onChange={(e) => {
          setFind(e.target.value);
          setPage(1);
        }}
      />
      <Load q={q}>
        {(d) =>
          d.communities.length ? (
            <ul className="panel divide-y divide-line/70">
              {d.communities.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 p-4">
                  <div className="min-w-56 flex-1">
                    <p className="flex flex-wrap items-baseline gap-x-3">
                      {c.removed ? (
                        <span className="font-medium">{c.name}</span>
                      ) : (
                        <Link to={`/c/${c.slug}`} className="font-medium hover:text-lime">
                          {c.name}
                        </Link>
                      )}
                      {c.removed && <span className="text-sm text-danger">{t('removedByTeam')}</span>}
                      {c.featured && !c.removed && <span className="text-sm text-lime">{t('featured')}</span>}
                    </p>
                    <p className="text-sm text-dim">
                      @{c.owner.handle}, {num(c.member_count)} {t('members')}, {num(c.topics)}{' '}
                      {t('topicsLower')}
                      {c.reports > 0 && (
                        <span className="ml-2 text-gold">
                          {t('openReports')}: {num(c.reports)}
                        </span>
                      )}
                    </p>
                  </div>
                  {full && (
                    <div className="flex flex-wrap gap-2">
                      {!c.removed && (
                        <button
                          className="btn-soft"
                          onClick={() =>
                            void act(
                              () =>
                                send.mutateAsync({ id: c.id, data: { action: 'feature', on: !c.featured } }),
                              'saved',
                            )
                          }
                        >
                          {t(c.featured ? 'unfeature' : 'feature')}
                        </button>
                      )}
                      <button className={c.removed ? 'btn-soft' : 'btn-bad'} onClick={() => setOpen(c)}>
                        {title(c)}
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <Empty text={t('noCommunities')} />
          )
        }
      </Load>
      <div className="mt-4 flex gap-2">
        {page > 1 && (
          <button className="btn-ghost" onClick={() => setPage(page - 1)}>
            {t('prevPage')}
          </button>
        )}
        {q.data?.more && (
          <button className="btn-soft" onClick={() => setPage(page + 1)}>
            {t('loadMore')}
          </button>
        )}
      </div>
      {open && (
        <Modal title={`${title(open)}: ${open.name}`} onClose={() => setOpen(null)}>
          <Form
            action={title(open)}
            onSubmit={async (f) => {
              const data = { action: open.removed ? 'restore' : 'remove', reason: str(f, 'reason') };
              if (await act(() => send.mutateAsync({ id: open.id, data }), 'saved')) setOpen(null);
            }}
          >
            {!open.removed && <p className="text-dim">{t('removeCommunityText')}</p>}
            <Field label={t('reasonSeen')}>
              <input name="reason" className="field" required minLength={3} maxLength={300} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
