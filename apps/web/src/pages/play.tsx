import { EVENT_KINDS, LOCALES } from '@lobby/shared';
import { CalendarPlus, Link2, Mic, MonitorPlay, Pencil, Plus, UserPlus, Users } from 'lucide-react';
import { use, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { DraftHelp, fill } from '../ai';
import {
  api,
  useApi,
  useFriends,
  useGames,
  useMe,
  useSend,
  type Card,
  type CommunityCard,
  type EventCard,
  type Lfg,
} from '../api';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import { CoverPick, mediaUrl, Picked, PickButton, useImages } from '../images';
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
  ToastContext,
  useAct,
  useGame,
} from '../ui';
import type { EventPage } from './watch';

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
            <DraftHelp
              kind="lfg"
              onUse={(d, form) => {
                fill(form, 'title', d.title);
                fill(form, 'description', d.text);
              }}
            />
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
        {e.cover && (
          <img
            src={mediaUrl(e.cover)}
            alt=""
            loading="lazy"
            className="h-14 w-24 shrink-0 rounded-lg object-cover max-sm:h-12 max-sm:w-16"
          />
        )}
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
function NewEvent({ now, onClose }: { now: boolean; onClose: () => void }) {
  const t = useT();
  const act = useAct();
  const go = useNavigate();
  const mine = useApi<{ communities: CommunityCard[] }>('/api/communities?mine=1');
  const [kind, setKind] = useState<string>(now ? 'watch_party' : 'community');
  const watch = kind === 'watch_party';
  const cover = useImages(1, 1600);
  const title = t(now ? 'watchNow' : 'newEvent');
  return (
    <Modal title={title} onClose={onClose}>
      <Form
        action={title}
        onSubmit={async (f) => {
          const first = now
            ? [new Date(), new Date(Date.now() + 6 * 3_600_000)]
            : [new Date(str(f, 'starts')), new Date(str(f, 'ends'))];
          // Soma semanas no calendário da pessoa: o horário local se mantém mesmo com horário de verão.
          const dates = Array.from({ length: Number(str(f, 'repeat')) || 1 }, (_, w) => {
            const [startsAt, endsAt] = first.map((d) => {
              const x = new Date(d);
              x.setDate(x.getDate() + w * 7);
              return Number.isNaN(x.getTime()) ? '' : x.toISOString();
            });
            return { startsAt, endsAt };
          });
          let id = '';
          if (
            await act(async () => {
              id = (
                await api<{ id: string }>('/api/events', 'POST', {
                  title: str(f, 'title'),
                  description: str(f, 'description'),
                  kind,
                  gameId: orNull(f, 'game'),
                  communityId: orNull(f, 'community'),
                  dates,
                  media: watch ? str(f, 'media') : null,
                  capacity: Number(str(f, 'capacity')) || null,
                  cover: cover.ids[0] ?? null,
                })
              ).id;
            })
          )
            void go(`/${now ? 'watch' : 'events'}/${id}`);
        }}
      >
        {!now && (
          <DraftHelp
            kind="event"
            onUse={(d, form) => {
              fill(form, 'title', d.title);
              fill(form, 'description', d.text);
            }}
          />
        )}
        <Field label={t('title')}>
          <input name="title" className="field" required minLength={3} maxLength={100} />
        </Field>
        <div className={`grid gap-4 ${now ? 'sm:grid-cols-2' : 'sm:grid-cols-3'}`}>
          {!now && (
            <Field label={t('kind')}>
              <select className="field" value={kind} onChange={(e) => setKind(e.target.value)}>
                {EVENT_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {t(`e_${k}`)}
                  </option>
                ))}
              </select>
            </Field>
          )}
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
        {watch && (
          <>
            <Field label={t('mediaUrl')}>
              <input name="media" className="field" required maxLength={300} inputMode="url" />
            </Field>
            <p className="-mt-2 text-sm text-dim">{t('mediaHelp')}</p>
          </>
        )}
        {!now && (
          <>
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
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t('repeat')}>
                <select name="repeat" className="field">
                  <option value="1">{t('repeatNever')}</option>
                  {[2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <option key={n} value={n}>
                      {t('repeatWeekly')} {n} {t('repeatTimes')}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('capacity')}>
                <input name="capacity" type="number" min={2} max={10000} className="field" />
              </Field>
            </div>
            <Field label={t('description')}>
              <textarea name="description" rows={3} maxLength={4000} className="field" />
            </Field>
            <PickButton images={cover}>{t('addCover')}</PickButton>
            <Picked images={cover} />
          </>
        )}
      </Form>
    </Modal>
  );
}

const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
/** Mês em grade; escolher um dia mostra os eventos dele embaixo, com espaço de sobra no celular. */
function MonthView({ events }: { events: EventCard[] }) {
  const t = useT();
  const { locale } = use(LocaleContext);
  const today = new Date();
  const [month, setMonth] = useState(new Date(today.getFullYear(), today.getMonth(), 1));
  const [day, setDay] = useState(dayKey(today));
  const byDay = new Map<string, EventCard[]>();
  for (const e of events) {
    const k = dayKey(new Date(e.starts_at));
    byDay.set(k, [...(byDay.get(k) ?? []), e]);
  }
  // Brasil e países de língua inglesa costumam começar no domingo; os demais, na segunda.
  const start = locale === 'pt-BR' || locale === 'en' ? 0 : 1;
  const lead = (month.getDay() - start + 7) % 7;
  const total = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = Array.from({ length: Math.ceil((lead + total) / 7) * 7 }, (_, i) => i - lead + 1);
  const fmt = (o: Intl.DateTimeFormatOptions, d: Date) => new Intl.DateTimeFormat(locale, o).format(d);
  const move = (n: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + n, 1));
  const chosen = byDay.get(day) ?? [];
  const isNow = month.getFullYear() === today.getFullYear() && month.getMonth() === today.getMonth();
  return (
    <>
      <div className="mb-4 flex items-center justify-between gap-3">
        <button className="btn-soft" disabled={isNow} onClick={() => move(-1)}>
          {t('prevPage')}
        </button>
        <h2 className="text-xl first-letter:uppercase" aria-live="polite">
          {fmt({ month: 'long', year: 'numeric' }, month)}
        </h2>
        <button className="btn-soft" onClick={() => move(1)}>
          {t('nextPage')}
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
        {Array.from({ length: 7 }, (_, i) => (
          <span key={i} className="pb-1 text-center text-sm text-dim">
            {fmt({ weekday: 'short' }, new Date(2026, 1, 1 + start + i))}
          </span>
        ))}
        {cells.map((n) => {
          if (n < 1 || n > total) return <span key={n} />;
          const date = new Date(month.getFullYear(), month.getMonth(), n);
          const k = dayKey(date);
          const list = byDay.get(k) ?? [];
          return (
            <button
              key={n}
              aria-pressed={k === day}
              aria-label={`${fmt({ day: 'numeric', month: 'long' }, date)}, ${list.length} ${t('events').toLowerCase()}`}
              onClick={() => setDay(k)}
              className={`flex min-h-14 min-w-0 flex-col items-start rounded-lg border p-1.5 text-left transition-colors duration-300 sm:min-h-24 sm:p-2 ${k === day ? 'border-lime/70 bg-lime/10' : 'border-line/70 hover:border-dim/60'}`}
            >
              <span className={`text-sm tabular-nums ${k === dayKey(today) ? 'font-bold text-lime' : ''}`}>
                {n}
              </span>
              {list.length > 0 && <span className="mt-1 size-2 rounded-full bg-lime sm:hidden" />}
              {list.slice(0, 2).map((e) => (
                <span key={e.id} className="mt-1 w-full truncate text-xs text-dim max-sm:hidden">
                  {e.title}
                </span>
              ))}
              {list.length > 2 && <span className="text-xs text-dim max-sm:hidden">+{list.length - 2}</span>}
            </button>
          );
        })}
      </div>
      <div className="mt-5">
        {chosen.length ? (
          <ul className="panel divide-y divide-line/70 overflow-hidden">
            {chosen.map((e) => (
              <EventRow key={e.id} e={e} />
            ))}
          </ul>
        ) : (
          <Empty text={t('noEventsDay')} />
        )}
      </div>
    </>
  );
}

export function Events() {
  const t = useT();
  const me = useMe();
  const [game, setGame] = useState('');
  const [view, setView] = useState<'list' | 'calendar'>('list');
  const [open, setOpen] = useState<'event' | 'now' | null>(null);
  const q = useApi<{ events: EventCard[] }>(`/api/events?game=${game}`);
  return (
    <>
      <PageHead title={t('events')}>
        {me && (
          <div className="flex flex-wrap gap-2">
            <button className="btn-soft" onClick={() => setOpen('now')}>
              <MonitorPlay size={18} />
              {t('watchNow')}
            </button>
            <button className="btn-main" onClick={() => setOpen('event')}>
              <Plus size={18} />
              {t('newEvent')}
            </button>
          </div>
        )}
      </PageHead>
      <div className="mb-5 flex flex-wrap gap-3">
        <div className="flex rounded-lg border border-line p-1">
          {(['list', 'calendar'] as const).map((v) => (
            <button
              key={v}
              aria-pressed={view === v}
              onClick={() => setView(v)}
              className={`min-h-9 rounded-md px-3 font-medium transition-colors duration-300 ${view === v ? 'bg-raise text-lime' : 'text-dim'}`}
            >
              {t(v)}
            </button>
          ))}
        </div>
        <div className="min-w-48">
          <GameSelect value={game} onChange={setGame} />
        </div>
      </div>
      <Load q={q}>
        {(d) =>
          view === 'calendar' ? (
            <MonthView events={d.events} />
          ) : d.events.length ? (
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
      {open && <NewEvent now={open === 'now'} onClose={() => setOpen(null)} />}
    </>
  );
}

export function ShareLink({ path }: { path: string }) {
  const t = useT();
  const toast = use(ToastContext);
  return (
    <button
      className="icon-btn"
      aria-label={t('share')}
      title={t('share')}
      onClick={() =>
        void navigator.clipboard.writeText(location.origin + path).then(() => toast(t('linkCopied')))
      }
    >
      <Link2 size={18} />
    </button>
  );
}
export function InviteFriends({ id }: { id: string }) {
  const t = useT();
  const act = useAct();
  const friends = useFriends();
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState<string[]>([]);
  return (
    <>
      <button className="btn-soft" onClick={() => setOpen(true)}>
        <UserPlus size={18} />
        {t('inviteFriends')}
      </button>
      {open && (
        <Modal title={t('inviteFriends')} onClose={() => setOpen(false)}>
          {friends.length ? (
            <ul className="grid gap-3">
              {friends.map((f) => (
                <li key={f.card.id} className="flex items-center justify-between gap-3">
                  <Person user={f.card} size={38} />
                  <button
                    className="btn-soft"
                    disabled={sent.includes(f.card.id)}
                    onClick={() =>
                      void act(() =>
                        api(`/api/events/${id}/invite`, 'POST', { userId: f.card.id }).then(() =>
                          setSent((s) => [...s, f.card.id]),
                        ),
                      )
                    }
                  >
                    {t(sent.includes(f.card.id) ? 'invited' : 'inviteOne')}
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <Empty text={t('noFriends')} />
          )}
        </Modal>
      )}
    </>
  );
}

const forInput = (iso: string) => {
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
function EditEvent({ e, onClose }: { e: EventCard; onClose: () => void }) {
  const t = useT();
  const act = useAct();
  const cover = useImages(1, 1600);
  const send = useSend((v: object) => api(`/api/events/${e.id}`, 'PATCH', v), ['/api/events']);
  const [starts, ends] = [forInput(e.starts_at), forInput(e.ends_at)];
  return (
    <Modal title={t('editEvent')} onClose={onClose}>
      <Form
        action={t('save')}
        onSubmit={async (f) => {
          // Só vai o horário que mudou: o campo não tem segundos e "salvar" mexeria no início à toa.
          const time = (k: string, was: string) =>
            str(f, k) === was ? {} : { [`${k}At`]: new Date(str(f, k)).toISOString() };
          const ok = await act(
            () =>
              send.mutateAsync({
                title: str(f, 'title'),
                description: str(f, 'description'),
                ...time('starts', starts),
                ...time('ends', ends),
                capacity: Number(str(f, 'capacity')) || null,
                ...cover.change(e.cover),
              }),
            'saved',
          );
          if (ok) onClose();
        }}
      >
        <Field label={t('title')}>
          <input
            name="title"
            className="field"
            required
            minLength={3}
            maxLength={100}
            defaultValue={e.title}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('startsAt')}>
            <input name="starts" type="datetime-local" className="field" defaultValue={starts} required />
          </Field>
          <Field label={t('endsAt')}>
            <input name="ends" type="datetime-local" className="field" defaultValue={ends} required />
          </Field>
        </div>
        <p className="-mt-2 text-sm text-dim">{t('editEventNote')}</p>
        <Field label={t('capacity')}>
          <input
            name="capacity"
            type="number"
            min={2}
            max={10000}
            className="field"
            defaultValue={e.capacity ?? ''}
          />
        </Field>
        <Field label={t('description')}>
          <textarea
            name="description"
            rows={4}
            maxLength={4000}
            className="field"
            defaultValue={e.description}
          />
        </Field>
        <CoverPick images={cover} current={e.cover} />
      </Form>
    </Modal>
  );
}

export function EventDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { when, num } = useDates();
  const [cancel, setCancel] = useState(false);
  const [edit, setEdit] = useState(false);
  const q = useApi<EventPage>(`/api/events/${id}`);
  const send = useSend((v: [string, string]) => api(`/api/events/${id}${v[0]}`, v[1]), ['/api/events']);
  return (
    <Load q={q}>
      {({ event: e, canManage, participants, watch }) => (
        <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <section>
            {e.cover && (
              <img
                src={mediaUrl(e.cover)}
                alt=""
                className="mb-5 h-40 w-full rounded-xl border border-line object-cover sm:h-64"
              />
            )}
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
                <div className="flex flex-wrap gap-2">
                  {watch && Date.parse(e.ends_at) > Date.now() && (
                    <a className="btn-main" href={`/watch/${id}`}>
                      <MonitorPlay size={18} />
                      {t('enterRoom')}
                    </a>
                  )}
                  <button
                    className={e.joined || watch ? 'btn-soft' : 'btn-main'}
                    onClick={() => void act(() => send.mutateAsync(['/join', 'PUT']))}
                  >
                    {t(e.joined ? 'notGoing' : 'going')}
                  </button>
                  {canManage && Date.parse(e.ends_at) > Date.now() && (
                    <button className="btn-soft" onClick={() => setEdit(true)}>
                      <Pencil size={17} />
                      {t('edit')}
                    </button>
                  )}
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
            {!e.canceled_at && (
              <div className="mb-6 flex flex-wrap items-center gap-2">
                {me && <InviteFriends id={id} />}
                <a className="btn-soft" href={`/api/events/${id}/calendar.ics`} download>
                  <CalendarPlus size={18} />
                  {t('addToCalendar')}
                </a>
                <ShareLink path={`/events/${id}`} />
              </div>
            )}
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
          {edit && <EditEvent e={e} onClose={() => setEdit(false)} />}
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
                {t('lfg')} ({num(g.lfg)})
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
