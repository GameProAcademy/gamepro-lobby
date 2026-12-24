import { AVAILABILITY, LOCALES, PLAY_PARTIES, PLAY_STYLES, TEAM } from '@lobby/shared';
import {
  Check,
  Clock,
  Crown,
  Mail,
  Megaphone,
  MessagesSquare,
  Mic,
  Pencil,
  Power,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { use, useState } from 'react';
import { Link, Navigate, useNavigate, useParams, useSearchParams } from 'react-router';
import { PlayerHelp } from '../ai';
import {
  api,
  queryClient,
  signIn,
  useApi,
  useFriends,
  useGames,
  useMe,
  useSend,
  type Card,
  type Game,
  type MyReady,
  type PlayerCard,
  type PlayGame,
} from '../api';
import { Art } from '../art';
import { LocaleContext, useDates, useT, type Key } from '../i18n';
import {
  Areas,
  Avatar,
  Banner,
  Confirm,
  Empty,
  Field,
  Form,
  GameSelect,
  GameTag,
  Head,
  Load,
  Modal,
  Person,
  spine,
  str,
  Toggle,
  useAct,
  useGame,
} from '../ui';
import { Matches, NewLfg } from './play';

interface Players {
  players: PlayerCard[];
  mine: MyReady | null;
}
interface TeamRow {
  id: string;
  room: string;
  name: string;
  game_id: string;
  size: number;
  roles_wanted: string[];
  owner: boolean;
  members: Card[];
}
interface TeamInvite {
  id: string;
  name: string;
  game_id: string;
  size: number;
  from: Card;
}
export interface Teams {
  teams: TeamRow[];
  invites: TeamInvite[];
}
const FRESH = ['/api/play', '/api/home', '/api/me', '/api/games'];

/** Conversa direta: abre a que já existe ou começa uma. */
export function useTalk() {
  const act = useAct();
  const go = useNavigate();
  return (userId: string) =>
    void act(async () => {
      const r = await api<{ id: string }>('/api/conversations', 'POST', { userIds: [userId] });
      void go(`/chat/${r.id}`);
    });
}

const Choice = ({
  label,
  value,
  list,
  onChange,
  names,
}: {
  label: string;
  value: string;
  list: readonly string[];
  onChange: (v: string) => void;
  names?: (v: string) => string;
}) => (
  <select className="field" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
    <option value="">{label}</option>
    {list.map((x) => (
      <option key={x} value={x}>
        {names ? names(x) : x}
      </option>
    ))}
  </select>
);

export function ReadyForm({ mine, onClose }: { mine: MyReady | null; onClose: () => void }) {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { locale } = use(LocaleContext);
  const all = useGames();
  const [games, setGames] = useState<PlayGame[]>(
    () => mine?.games ?? (me?.games ?? []).map((g) => ({ ...g, mode: null, region: null })),
  );
  const [later, setLater] = useState(Boolean(mine && Date.parse(mine.starts_at) > Date.now()));
  const save = useSend((v: object) => api('/api/play/availability', 'PUT', v), FRESH);
  const patch = (id: string, v: Partial<PlayGame>) =>
    setGames((l) => l.map((g) => (g.gameId === id ? { ...g, ...v } : g)));
  const local = (iso: string | number) => {
    const d = new Date(iso);
    return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
  };
  return (
    <Modal title={t('readyTitle')} onClose={onClose}>
      <Form
        action={t('readySave')}
        onSubmit={async (f) => {
          const start = later ? new Date(str(f, 'starts')) : null;
          const ok = await act(
            () =>
              save.mutateAsync({
                games,
                style: str(f, 'style'),
                party: str(f, 'party'),
                languages: f.getAll('languages'),
                mic: f.get('mic') === 'on',
                note: str(f, 'note'),
                visibility: str(f, 'visibility'),
                hours: Number(str(f, 'hours')),
                startsAt: start && !Number.isNaN(start.getTime()) ? start.toISOString() : null,
              }),
            'readyOn',
          );
          if (ok) onClose();
        }}
      >
        <fieldset className="grid gap-2">
          <legend className="label">{t('readyGames')}</legend>
          {all.map((g) => {
            const on = games.find((x) => x.gameId === g.id);
            return (
              <div key={g.id} style={spine(g.accent)} className="spine rounded-lg bg-coal px-3 py-1">
                <label className="flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 accent-lime"
                    checked={Boolean(on)}
                    onChange={(e) =>
                      setGames((l) =>
                        e.target.checked
                          ? [...l, { gameId: g.id, rank: null, role: null, mode: null, region: null }]
                          : l.filter((x) => x.gameId !== g.id),
                      )
                    }
                  />
                  {g.name}
                </label>
                {on && (
                  <div className="grid grid-cols-2 gap-2 pb-2">
                    <Choice
                      label={t('rank')}
                      list={g.ranks}
                      value={on.rank ?? ''}
                      onChange={(v) => patch(g.id, { rank: v || null })}
                    />
                    <Choice
                      label={t('role')}
                      list={g.roles}
                      value={on.role ?? ''}
                      onChange={(v) => patch(g.id, { role: v || null })}
                    />
                    <Choice
                      label={t('mode')}
                      list={g.modes}
                      value={on.mode ?? ''}
                      onChange={(v) => patch(g.id, { mode: v || null })}
                    />
                    <Choice
                      label={t('region')}
                      list={g.regions}
                      value={on.region ?? ''}
                      onChange={(v) => patch(g.id, { region: v || null })}
                    />
                  </div>
                )}
              </div>
            );
          })}
          {!games.length && <p className="text-sm text-dim">{t('readyPickGame')}</p>}
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('readyWhen')}>
            <select
              className="field"
              value={later ? 'later' : 'now'}
              onChange={(e) => setLater(e.target.value === 'later')}
            >
              <option value="now">{t('readyNow')}</option>
              <option value="later">{t('readyLater')}</option>
            </select>
          </Field>
          <Field label={t('readyFor')}>
            <select name="hours" className="field" defaultValue="2">
              {[1, 2, 3, 4, 6, 8, AVAILABILITY.maxHours].map((h) => (
                <option key={h} value={h}>
                  {h} h
                </option>
              ))}
            </select>
          </Field>
        </div>
        {later && (
          <Field label={t('startsAt')}>
            <input
              type="datetime-local"
              name="starts"
              className="field"
              required
              min={local(Date.now())}
              max={local(Date.now() + AVAILABILITY.aheadDays * 864e5)}
              defaultValue={local(
                mine && Date.parse(mine.starts_at) > Date.now() ? mine.starts_at : Date.now() + 3_600_000,
              )}
            />
          </Field>
        )}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('playStyle')}>
            <select name="style" className="field" defaultValue={mine?.style ?? 'any'}>
              {PLAY_STYLES.map((s) => (
                <option key={s} value={s}>
                  {t(`style_${s}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('playParty')}>
            <select name="party" className="field" defaultValue={mine?.party ?? 'any'}>
              {PLAY_PARTIES.map((s) => (
                <option key={s} value={s}>
                  {t(`party_${s}`)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        <fieldset>
          <legend className="label">{t('readyLanguages')}</legend>
          <div className="flex flex-wrap gap-2">
            {LOCALES.map((l) => (
              <label
                key={l}
                className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 has-checked:border-lime/60 has-checked:text-lime"
              >
                <input
                  type="checkbox"
                  name="languages"
                  value={l}
                  className="accent-lime"
                  defaultChecked={mine ? mine.languages.includes(l) : l === locale}
                />
                {l}
              </label>
            ))}
          </div>
        </fieldset>
        <Field label={t('readyNote')}>
          <input name="note" className="field" maxLength={200} defaultValue={mine?.note ?? ''} />
        </Field>
        <Field label={t('readyWho')}>
          <select name="visibility" className="field" defaultValue={mine?.visibility ?? 'everyone'}>
            <option value="everyone">{t('readyEveryone')}</option>
            <option value="friends">{t('readyFriends')}</option>
          </select>
        </Field>
        {me?.is_private && <p className="-mt-2 text-sm text-dim">{t('readyPrivate')}</p>}
        <div className="rounded-lg bg-coal">
          <Toggle name="mic" label={t('readyMic')} on={mine?.mic ?? false} />
        </div>
      </Form>
    </Modal>
  );
}

/** Minha situação: disponível (até quando) ou o convite para ficar. */
export function ReadyState({ mine }: { mine: MyReady | null }) {
  const t = useT();
  const act = useAct();
  const { clock, when } = useDates();
  const [open, setOpen] = useState(false);
  const off = useSend((path: string) => api(path, 'DELETE'), FRESH);
  const now = mine && Date.parse(mine.starts_at) <= Date.now();
  return (
    <>
      {mine ? (
        <>
          <p className="flex min-h-11 items-center gap-2 rounded-lg bg-ink/70 px-4 font-medium" role="status">
            <span className={`size-2.5 rounded-full ${now ? 'bg-lime' : 'bg-gold'}`} />
            {now ? `${t('readyUntil')} ${clock(mine.until)}` : `${t('readyFrom')} ${when(mine.starts_at)}`}
          </p>
          <button className="btn-soft" onClick={() => setOpen(true)}>
            <Pencil size={17} />
            {t('edit')}
          </button>
          <button
            className="btn-soft"
            onClick={() => void act(() => off.mutateAsync('/api/play/availability'), 'readyOffDone')}
          >
            <Power size={17} />
            {t('readyOff')}
          </button>
        </>
      ) : (
        <button className="btn-main px-5" onClick={() => setOpen(true)}>
          <Power size={18} />
          {t('readyGo')}
        </button>
      )}
      {open && <ReadyForm mine={mine} onClose={() => setOpen(false)} />}
    </>
  );
}

export function PlayerTile({ p, picked, onPick }: { p: PlayerCard; picked?: boolean; onPick?: () => void }) {
  const t = useT();
  const { clock, when } = useDates();
  const talk = useTalk();
  const games = useGames();
  const main = games.find((g) => g.id === p.games[0]?.gameId);
  return (
    <li
      style={spine(main?.accent)}
      className={`panel lift relative isolate flex flex-col overflow-hidden p-4 ${picked ? 'border-lime/70' : ''}`}
    >
      {main && (
        <span aria-hidden className="absolute inset-x-0 top-0 -z-10 h-24 overflow-hidden opacity-60">
          <Art id={main.id} accent={main.accent} className="scene" />
          <span className="absolute inset-0 bg-linear-to-t from-[#1c221d] to-[#1c221d99]" />
        </span>
      )}
      <div className="flex items-center gap-3">
        <Link to={`/u/${p.card.handle}`} className="group flex min-w-0 flex-1 items-center gap-3">
          <Avatar user={p.card} size={52} />
          <span className="min-w-0">
            <span className="block truncate font-display text-lg font-medium group-hover:text-lime">
              {p.card.name}
            </span>
            <span className="flex items-center gap-1.5 text-sm">
              <span className={`size-2 rounded-full ${p.now ? 'bg-lime' : 'bg-gold'}`} />
              {p.now ? `${t('untilTime')} ${clock(p.until)}` : when(p.starts_at)}
            </span>
          </span>
        </Link>
        {p.mic && <Mic size={18} className="shrink-0 text-dim" aria-label={t('readyMic')} />}
      </div>
      <ul className="mt-4 grid gap-1.5">
        {p.games.slice(0, 3).map((g) => (
          <li key={g.gameId} className="flex flex-wrap items-baseline gap-x-2 text-sm">
            <GameTag id={g.gameId} />
            <span className="text-text">{[g.rank, g.role].filter(Boolean).join(', ')}</span>
            <span className="text-dim">{[g.mode, g.region].filter(Boolean).join(', ')}</span>
          </li>
        ))}
      </ul>
      {p.note && (
        <p translate="yes" className="mt-3 line-clamp-2 break-words text-text/85">
          {p.note}
        </p>
      )}
      <p className="mt-3 flex flex-wrap gap-1.5 text-sm">
        {p.style !== 'any' && <span className="chip">{t(`style_${p.style}`)}</span>}
        {p.party !== 'any' && <span className="chip">{t(`party_${p.party}`)}</span>}
        {p.languages.slice(0, 3).map((l) => (
          <span key={l} className="chip">
            {l}
          </span>
        ))}
      </p>
      {p.match.length > 0 && (
        <p className="mt-3 text-sm text-lime">
          {t('inCommon')}: {p.match.map((m) => t(`match_${m}`)).join(', ')}
        </p>
      )}
      <div className="mt-auto flex gap-2 pt-4">
        {onPick && (
          <button
            className={`${picked ? 'btn-soft border-lime/60 text-lime' : 'btn-main'} flex-1`}
            aria-pressed={picked}
            onClick={onPick}
          >
            {picked ? <Check size={17} /> : <UserPlus size={17} />}
            {t(picked ? 'picked' : 'inviteOne')}
          </button>
        )}
        {p.can_message && (
          <button className="btn-soft flex-1" onClick={() => talk(p.card.id)}>
            <MessagesSquare size={17} />
            {t('talk')}
          </button>
        )}
      </div>
    </li>
  );
}

const FILTERS = ['game', 'rank', 'role', 'region', 'mode', 'language', 'style', 'now', 'mic'] as const;
function PlayersArea({ pick, setPick }: { pick: Card[]; setPick: (l: Card[]) => void }) {
  const t = useT();
  const me = useMe();
  const games = useGames();
  const [params, setParams] = useSearchParams();
  const get = (k: string) => params.get(k) ?? '';
  const put = (v: Record<string, string>) =>
    setParams(
      (p) => {
        for (const [k, x] of Object.entries(v))
          if (x) p.set(k, x);
          else p.delete(k);
        return p;
      },
      { replace: true },
    );
  const game = games.find((g) => g.id === get('game'));
  const q = useApi<Players>(`/api/play/players?${params.toString()}`, true);
  const known = useApi<{ players: { card: Card; games: string[] }[] }>('/api/players');
  const talk = useTalk();
  const [ready, setReady] = useState(false);
  const active = FILTERS.some((k) => get(k));
  return (
    <>
      {me?.ai && (
        <PlayerHelp
          onFilters={(f) =>
            put({
              game: f.game ?? '',
              rank: f.rank ?? '',
              role: f.role ?? '',
              region: f.region ?? '',
              mode: f.mode ?? '',
              language: f.language ?? '',
              style: f.style ?? '',
              now: f.now ? '1' : '',
              mic: f.mic ? '1' : '',
            })
          }
        />
      )}
      <div
        role="group"
        aria-label={t('filters')}
        className="mb-5 flex flex-wrap gap-2 *:max-sm:basis-[calc(50%-0.25rem)] *:max-sm:grow *:sm:w-44"
      >
        <GameSelect
          value={get('game')}
          onChange={(v) => put({ game: v, rank: '', role: '', region: '', mode: '' })}
        />
        {game && (
          <>
            <Choice
              label={t('rank')}
              list={game.ranks}
              value={get('rank')}
              onChange={(rank) => put({ rank })}
            />
            <Choice
              label={t('role')}
              list={game.roles}
              value={get('role')}
              onChange={(role) => put({ role })}
            />
            <Choice
              label={t('region')}
              list={game.regions}
              value={get('region')}
              onChange={(region) => put({ region })}
            />
            <Choice
              label={t('mode')}
              list={game.modes}
              value={get('mode')}
              onChange={(mode) => put({ mode })}
            />
          </>
        )}
        <Choice
          label={t('language')}
          list={LOCALES}
          value={get('language')}
          onChange={(language) => put({ language })}
        />
        <Choice
          label={t('playStyle')}
          list={['casual', 'competitive']}
          names={(s) => t(`style_${s}` as Key)}
          value={get('style')}
          onChange={(style) => put({ style })}
        />
        {(['now', 'mic'] as const).map((k) => (
          <button
            key={k}
            aria-pressed={Boolean(get(k))}
            className={`btn-soft ${get(k) ? 'border-lime/60 text-lime' : ''}`}
            onClick={() => put({ [k]: get(k) ? '' : '1' })}
          >
            {k === 'now' ? <Clock size={17} /> : <Mic size={17} />}
            {t(k === 'now' ? 'readyNow' : 'withMic')}
          </button>
        ))}
        {active && (
          <button className="btn-ghost" onClick={() => put(Object.fromEntries(FILTERS.map((k) => [k, ''])))}>
            <X size={17} />
            {t('clearFilters')}
          </button>
        )}
      </div>
      <Load q={q}>
        {(d) => (
          <>
            {d.players.length ? (
              <ul className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
                {d.players.map((p) => (
                  <PlayerTile
                    key={p.card.id}
                    p={p}
                    picked={pick.some((x) => x.id === p.card.id)}
                    onPick={() =>
                      setPick(
                        pick.some((x) => x.id === p.card.id)
                          ? pick.filter((x) => x.id !== p.card.id)
                          : [...pick, p.card].slice(-(TEAM.max - 1)),
                      )
                    }
                  />
                ))}
              </ul>
            ) : (
              <Empty text={t(active ? 'noPlayersFilter' : d.mine ? 'noPlayersMine' : 'noPlayers')}>
                {!d.mine && (
                  <button className="btn-main" onClick={() => setReady(true)}>
                    <Power size={18} />
                    {t('readyGo')}
                  </button>
                )}
              </Empty>
            )}
            {ready && <ReadyForm mine={d.mine} onClose={() => setReady(false)} />}
          </>
        )}
      </Load>
      {!active && !!known.data?.players.length && (
        <section className="mt-10">
          <Head title={t('playersForYou')} to="/friends" />
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {known.data.players.map((p) => (
              <li key={p.card.id} className="panel flex items-center gap-2 p-4">
                <div className="min-w-0 flex-1">
                  <Person
                    user={p.card}
                    size={44}
                    sub={p.games.map((g) => games.find((x) => x.id === g)?.name ?? g).join(', ')}
                  />
                </div>
                <button
                  className="icon-btn"
                  aria-label={`${t('talk')}: ${p.card.name}`}
                  onClick={() => talk(p.card.id)}
                >
                  <MessagesSquare size={19} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {pick.length > 0 && (
        <div className="rise sticky bottom-20 z-20 mt-6 flex flex-wrap items-center gap-3 rounded-xl border border-lime/50 bg-coal/95 p-3 shadow-2xl shadow-black backdrop-blur-lg lg:bottom-4">
          <span className="flex -space-x-2">
            {pick.slice(0, 6).map((c) => (
              <Avatar key={c.id} user={c} size={36} />
            ))}
          </span>
          <p className="min-w-0 flex-1" role="status">
            {pick.length} {t('pickedPlayers')}
          </p>
          <button className="btn-ghost" onClick={() => setPick([])}>
            {t('clear')}
          </button>
          <Link to="/play/team" className="btn-main">
            <Users size={18} />
            {t('buildTeam')}
          </Link>
        </div>
      )}
    </>
  );
}

/** Lugares da equipe: quem já está, quem foi chamado e o que falta. */
const Slots = ({ size, people, waiting = 0 }: { size: number; people: Card[]; waiting?: number }) => (
  <span className="flex flex-wrap items-center gap-1.5" aria-hidden>
    {people.map((c) => (
      <Avatar key={c.id} user={c} size={38} />
    ))}
    {Array.from({ length: Math.max(0, size - people.length) }, (_, i) => (
      <span
        key={i}
        className="hex h-[41px] w-[38px]"
        style={{
          background:
            i < waiting
              ? 'color-mix(in srgb, var(--color-lime) 40%, var(--color-line))'
              : 'var(--color-line)',
        }}
      />
    ))}
  </span>
);

function TeamArea({ pick, setPick }: { pick: Card[]; setPick: (l: Card[]) => void }) {
  const t = useT();
  const act = useAct();
  const go = useNavigate();
  const all = useGames();
  const me = useMe();
  const q = useApi<Teams>('/api/teams');
  const [chosen, setChosen] = useState('');
  const g: Game | undefined = all.find((x) => x.id === (chosen || me?.games[0]?.gameId)) ?? all[0];
  const max = Math.min(g?.max_party ?? 5, TEAM.max);
  const send = useSend((v: object) => api<{ id: string }>('/api/teams', 'POST', v), ['/api/teams']);
  const answer = useSend(
    (v: { id: string; accept: boolean }) => api(`/api/teams/${v.id}/answer`, 'POST', { accept: v.accept }),
    ['/api/teams', '/api/conversations', '/api/me'],
  );
  return (
    <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_28rem]">
      <section>
        <Load q={q} rows={2}>
          {(d) => (
            <>
              {d.invites.length > 0 && (
                <div className="mb-8">
                  <Head title={t('teamInvites')} />
                  <ul className="stagger grid gap-3">
                    {d.invites.map((i) => (
                      <li key={i.id} className="panel flex flex-wrap items-center gap-3 border-lime/40 p-4">
                        <Mail size={20} className="text-lime" />
                        <div className="min-w-0 flex-1 basis-48">
                          <Link to={`/play/team/${i.id}`} className="font-medium hover:text-lime">
                            {i.name}
                          </Link>
                          <p className="flex flex-wrap gap-x-3 text-sm text-dim">
                            <GameTag id={i.game_id} />
                            <span>{i.from.name}</span>
                          </p>
                        </div>
                        <button
                          className="btn-main"
                          onClick={() =>
                            void act(() => answer.mutateAsync({ id: i.id, accept: true })).then(
                              (ok) => ok && void go(`/play/team/${i.id}`),
                            )
                          }
                        >
                          {t('accept')}
                        </button>
                        <button
                          className="btn-ghost"
                          onClick={() => void act(() => answer.mutateAsync({ id: i.id, accept: false }))}
                        >
                          {t('decline')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <Head title={t('myTeams')} />
              {d.teams.length ? (
                <ul className="stagger grid gap-4 md:grid-cols-2">
                  {d.teams.map((x) => (
                    <TeamTile key={x.id} x={x} />
                  ))}
                </ul>
              ) : (
                <Empty text={t('noTeams')} />
              )}
            </>
          )}
        </Load>
      </section>
      <section className="panel h-fit p-5 sm:p-6">
        <h2 className="mb-1 text-xl">{t('buildTeam')}</h2>
        <p className="mb-5 text-dim">{t('buildTeamText')}</p>
        {g && (
          <Form
            key={g.id}
            action={t('createTeam')}
            onSubmit={async (f) => {
              let id = '';
              const ok = await act(async () => {
                id = (
                  await send.mutateAsync({
                    name: str(f, 'name'),
                    gameId: g.id,
                    size: Number(str(f, 'size')),
                    roles: f.getAll('roles'),
                    note: str(f, 'note'),
                    invite: pick.map((c) => c.id),
                  })
                ).id;
              });
              if (!ok) return;
              setPick([]);
              void go(`/play/team/${id}`);
            }}
          >
            <Field label={t('teamName')}>
              <input name="name" className="field" required minLength={3} maxLength={60} />
            </Field>
            <div className="grid grid-cols-[2fr_1fr] gap-4">
              <Field label={t('game')}>
                <select className="field" value={g.id} onChange={(e) => setChosen(e.target.value)}>
                  {all.map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label={t('teamSize')}>
                <select name="size" className="field" defaultValue={max}>
                  {Array.from({ length: max - 1 }, (_, i) => i + 2)
                    .filter((n) => n > pick.length)
                    .map((n) => (
                      <option key={n}>{n}</option>
                    ))}
                </select>
              </Field>
            </div>
            <Roles game={g} />
            <Field label={t('teamNote')}>
              <input name="note" className="field" maxLength={300} />
            </Field>
            <div>
              <p className="label">{t('teamWho')}</p>
              {pick.length ? (
                <ul className="grid gap-2">
                  {pick.map((c) => (
                    <li key={c.id} className="flex items-center gap-2 rounded-lg bg-coal p-2">
                      <div className="min-w-0 flex-1">
                        <Person user={c} size={34} />
                      </div>
                      <button
                        type="button"
                        className="icon-btn"
                        aria-label={`${t('remove')}: ${c.name}`}
                        onClick={() => setPick(pick.filter((x) => x.id !== c.id))}
                      >
                        <X size={17} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-dim">
                  {t('teamWhoNone')}{' '}
                  <Link to="/play" className="text-lime hover:underline">
                    {t('playersArea')}
                  </Link>
                </p>
              )}
            </div>
          </Form>
        )}
      </section>
    </div>
  );
}
const Roles = ({ game, on = [] }: { game: Game; on?: string[] }) => {
  const t = useT();
  return (
    <fieldset>
      <legend className="label">{t('teamRoles')}</legend>
      <div className="flex flex-wrap gap-2">
        {game.roles.map((r) => (
          <label
            key={r}
            className="flex min-h-10 cursor-pointer items-center gap-2 rounded-lg border border-line px-3 has-checked:border-lime/60 has-checked:text-lime"
          >
            <input
              type="checkbox"
              name="roles"
              value={r}
              className="accent-lime"
              defaultChecked={on.includes(r)}
            />
            {r}
          </label>
        ))}
      </div>
    </fieldset>
  );
};
function TeamTile({ x }: { x: TeamRow }) {
  const t = useT();
  const g = useGame(x.game_id);
  return (
    <li style={spine(g?.accent)} className="panel lift relative isolate overflow-hidden">
      <Link to={`/play/team/${x.id}`} className="block p-5">
        <Art id={x.game_id} {...(g ? { accent: g.accent } : {})} className="scene -z-20" />
        <span className="veil -z-10" />
        <span className="flex items-center gap-2 font-display text-xl font-medium">
          <span className="truncate">{x.name}</span>
          {x.owner && <Crown size={17} className="shrink-0 text-gold" aria-label={t('teamOwner')} />}
        </span>
        <span className="mt-1 flex gap-3 text-sm">
          <GameTag id={x.game_id} />
          <span className="tabular-nums">
            {x.members.length}/{x.size}
          </span>
        </span>
        <span className="mt-6 block">
          <Slots size={x.size} people={x.members} />
        </span>
      </Link>
    </li>
  );
}

export function Play() {
  const { area = '' } = useParams();
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const [pick, setPick] = useState<Card[]>([]);
  const q = useApi<Players>(me ? '/api/play/players' : null);
  const teams = useApi<Teams>(me ? '/api/teams' : null);
  if (area && area !== 'team' && area !== 'matches') return <Navigate to="/play" replace />;
  return (
    <>
      <Banner art="arena" title={t('play')} text={t('playText')}>
        {me ? (
          q.data && <ReadyState mine={q.data.mine} />
        ) : (
          <button className="btn-main px-5" onClick={() => signIn(locale)}>
            {t('signIn')}
          </button>
        )}
      </Banner>
      <Areas
        label={t('play')}
        list={[
          { to: '/play', key: 'playersArea' },
          { to: '/play/team', key: 'buildTeam', count: teams.data?.invites.length ?? 0 },
          { to: '/play/matches', key: 'openTeams' },
        ]}
      />
      {area === 'matches' ? (
        <Matches />
      ) : !me ? (
        <Empty text={t('playGuest')}>
          <Link to="/play/matches" className="btn-soft">
            {t('openTeams')}
          </Link>
        </Empty>
      ) : area === 'team' ? (
        <TeamArea pick={pick} setPick={setPick} />
      ) : (
        <PlayersArea pick={pick} setPick={setPick} />
      )}
    </>
  );
}

interface TeamPage {
  team: {
    id: string;
    name: string;
    game_id: string;
    size: number;
    roles_wanted: string[];
    note: string;
    owner_id: string;
    owner: boolean;
    room: string | null;
    member: boolean;
    invited: boolean;
    closed_at: string | null;
  };
  members: { card: Card; rank: string | null; role: string | null }[];
  invites: { card: Card; status: 'pending' | 'declined' }[];
  openings: { id: string; title: string; status: string }[];
}
export function TeamDetail() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const act = useAct();
  const go = useNavigate();
  const games = useGames();
  const [modal, setModal] = useState<'invite' | 'opening' | 'edit' | 'leave' | null>(null);
  const [out, setOut] = useState<Card | null>(null);
  const q = useApi<TeamPage>(`/api/teams/${id}`);
  const send = useSend(
    (v: [string, string, unknown?]) => api(`/api/teams/${id}${v[0]}`, v[1], v[2]),
    ['/api/teams', '/api/conversations', '/api/lfg'],
  );
  const run = (path: string, method: string, data?: unknown, done?: Key) =>
    act(() => send.mutateAsync([path, method, data]), done);
  const close = () => setModal(null);
  return (
    <Load q={q}>
      {({ team: x, members, invites, openings }) => {
        const g = games.find((y) => y.id === x.game_id);
        const waiting = invites.filter((i) => i.status === 'pending');
        const free = x.size - members.length;
        return (
          <>
            <Banner
              art={x.game_id}
              {...(g ? { accent: g.accent } : {})}
              title={x.name}
              text={[g?.name, `${members.length}/${x.size}`].filter(Boolean).join(', ')}
            >
              {x.invited && !x.member ? (
                <>
                  <button
                    className="btn-main"
                    onClick={() => void run('/answer', 'POST', { accept: true }, 'teamJoined')}
                  >
                    {t('joinTeam')}
                  </button>
                  <button
                    className="btn-soft"
                    onClick={() =>
                      void run('/answer', 'POST', { accept: false }).then((ok) => ok && void go('/play/team'))
                    }
                  >
                    {t('decline')}
                  </button>
                </>
              ) : (
                x.room && (
                  <>
                    <Link to={`/chat/${x.room}`} className="btn-main">
                      <MessagesSquare size={18} />
                      {t('teamChat')}
                    </Link>
                    {x.owner && !x.closed_at && (
                      <>
                        {free > 0 && (
                          <>
                            <button className="btn-soft" onClick={() => setModal('invite')}>
                              <UserPlus size={18} />
                              {t('invitePlayers')}
                            </button>
                            <button className="btn-soft" onClick={() => setModal('opening')}>
                              <Megaphone size={18} />
                              {t('postOpening')}
                            </button>
                          </>
                        )}
                        <button className="btn-soft" onClick={() => setModal('edit')}>
                          <Pencil size={17} />
                          {t('edit')}
                        </button>
                      </>
                    )}
                    <button className="btn-soft" onClick={() => setModal('leave')}>
                      {t('leaveTeam')}
                    </button>
                  </>
                )
              )}
            </Banner>
            <div className="grid gap-8 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
              <section>
                <Head title={t('team')} />
                <ul className="stagger grid gap-3 sm:grid-cols-2">
                  {members.map((m) => (
                    <li key={m.card.id} className="panel flex items-center gap-2 p-4">
                      <div className="min-w-0 flex-1">
                        <Person
                          user={m.card}
                          size={48}
                          sub={[m.rank, m.role].filter(Boolean).join(', ') || `@${m.card.handle}`}
                        />
                      </div>
                      {m.card.id === x.owner_id && (
                        <Crown size={18} className="text-gold" aria-label={t('teamOwner')} />
                      )}
                      {x.owner && m.card.id !== me?.id && (
                        <button
                          className="icon-btn hover:text-danger"
                          aria-label={`${t('remove')}: ${m.card.name}`}
                          onClick={() => setOut(m.card)}
                        >
                          <X size={18} />
                        </button>
                      )}
                    </li>
                  ))}
                  {invites.map((i) => (
                    <li
                      key={i.card.id}
                      className="flex items-center gap-2 rounded-xl border border-dashed border-line p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <Person
                          user={i.card}
                          size={48}
                          sub={t(i.status === 'pending' ? 'inviteWaiting' : 'inviteDeclined')}
                        />
                      </div>
                      {x.owner && i.status === 'pending' && (
                        <button
                          className="icon-btn"
                          aria-label={`${t('cancel')}: ${i.card.name}`}
                          onClick={() => void run(`/invites/${i.card.id}`, 'DELETE')}
                        >
                          <X size={18} />
                        </button>
                      )}
                    </li>
                  ))}
                  {Array.from({ length: Math.max(0, free - waiting.length) }, (_, i) => (
                    <li
                      key={i}
                      className="grid min-h-20 place-items-center rounded-xl border border-dashed border-line text-dim"
                    >
                      {x.roles_wanted[i] ?? t('openSpot')}
                    </li>
                  ))}
                </ul>
              </section>
              <aside className="grid content-start gap-8">
                {(x.note || x.roles_wanted.length > 0) && (
                  <section>
                    <Head title={t('teamPlan')} />
                    <div className="panel grid gap-3 p-4">
                      {x.note && (
                        <p translate="yes" className="break-words">
                          {x.note}
                        </p>
                      )}
                      {x.roles_wanted.length > 0 && (
                        <p className="flex flex-wrap gap-1.5">
                          {x.roles_wanted.map((r) => (
                            <span key={r} className="chip">
                              {r}
                            </span>
                          ))}
                        </p>
                      )}
                    </div>
                  </section>
                )}
                {x.member && (
                  <section>
                    <Head title={t('teamOpenings')} />
                    {openings.length ? (
                      <ul className="panel divide-y divide-line/70 overflow-hidden">
                        {openings.map((o) => (
                          <li key={o.id}>
                            <Link to={`/lfg/${o.id}`} className="row-link flex justify-between gap-3 p-4">
                              <span className="truncate font-medium">{o.title}</span>
                              <span className="shrink-0 text-sm text-lime">{t(`st_${o.status}` as Key)}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-dim">{t('teamNoOpenings')}</p>
                    )}
                  </section>
                )}
              </aside>
            </div>
            {modal === 'invite' && (
              <InvitePlayers
                game={x.game_id}
                skip={[...members.map((m) => m.card.id), ...invites.map((i) => i.card.id)]}
                onClose={close}
                onInvite={(userId) => run('/invites', 'POST', { userIds: [userId] })}
              />
            )}
            {modal === 'opening' && (
              <NewLfg
                team={{ id: x.id, name: x.name, gameId: x.game_id, roles: x.roles_wanted, free }}
                onClose={close}
              />
            )}
            {modal === 'edit' && g && (
              <Modal title={t('edit')} onClose={close}>
                <Form
                  action={t('save')}
                  onSubmit={async (f) => {
                    const ok = await run(
                      '',
                      'PATCH',
                      {
                        name: str(f, 'name'),
                        size: Number(str(f, 'size')),
                        roles: f.getAll('roles'),
                        note: str(f, 'note'),
                      },
                      'saved',
                    );
                    if (ok) close();
                  }}
                >
                  <Field label={t('teamName')}>
                    <input
                      name="name"
                      className="field"
                      required
                      minLength={3}
                      maxLength={60}
                      defaultValue={x.name}
                    />
                  </Field>
                  <Field label={t('teamSize')}>
                    <select name="size" className="field" defaultValue={x.size}>
                      {Array.from({ length: Math.min(g.max_party, TEAM.max) - 1 }, (_, i) => i + 2)
                        .filter((n) => n >= members.length)
                        .map((n) => (
                          <option key={n}>{n}</option>
                        ))}
                    </select>
                  </Field>
                  <Roles game={g} on={x.roles_wanted} />
                  <Field label={t('teamNote')}>
                    <input name="note" className="field" maxLength={300} defaultValue={x.note} />
                  </Field>
                </Form>
              </Modal>
            )}
            {modal === 'leave' && (
              <Confirm
                title={t('leaveTeam')}
                text={t(x.owner && members.length > 1 ? 'leaveTeamOwner' : 'leaveTeamText')}
                action={t('leaveTeam')}
                onClose={close}
                onOk={async () => {
                  if (await act(() => api(`/api/teams/${id}/members/${me?.id}`, 'DELETE'))) {
                    void go('/play/team');
                    for (const k of ['/api/teams', '/api/conversations'])
                      void queryClient.invalidateQueries({ queryKey: [k] });
                  }
                }}
              />
            )}
            {out && (
              <Confirm
                title={`${t('remove')}: ${out.name}`}
                text={t('removeFromTeam')}
                action={t('remove')}
                onClose={() => setOut(null)}
                onOk={() => run(`/members/${out.id}`, 'DELETE')}
              />
            )}
          </>
        );
      }}
    </Load>
  );
}

/** Quem dá para chamar: à disposição agora neste jogo e amigos. */
function InvitePlayers({
  game,
  skip,
  onInvite,
  onClose,
}: {
  game: string;
  skip: string[];
  onInvite: (id: string) => Promise<boolean>;
  onClose: () => void;
}) {
  const t = useT();
  const friends = useFriends();
  const [text, setText] = useState('');
  const [sent, setSent] = useState<string[]>([]);
  const q = useApi<Players>(`/api/play/players?game=${game}`);
  const ready = (q.data?.players ?? []).map((p) => ({ card: p.card, sub: t('playersArea') }));
  const list = [
    ...ready,
    ...friends
      .filter((f) => !ready.some((r) => r.card.id === f.card.id))
      .map((f) => ({ card: f.card, sub: t('friends') })),
  ].filter(
    (x) =>
      (!skip.includes(x.card.id) || sent.includes(x.card.id)) &&
      `${x.card.name} ${x.card.handle}`.toLowerCase().includes(text.trim().toLowerCase()),
  );
  return (
    <Modal title={t('invitePlayers')} onClose={onClose}>
      <label className="relative mb-4 block">
        <Search size={18} aria-hidden className="absolute top-1/2 left-3 -translate-y-1/2 text-dim" />
        <input
          type="search"
          className="field pl-10"
          aria-label={t('search')}
          placeholder={t('search')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      {list.length ? (
        <ul className="grid max-h-[55dvh] gap-3 overflow-y-auto">
          {list.map((x) => (
            <li key={x.card.id} className="flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <Person user={x.card} size={40} sub={x.sub} />
              </div>
              <button
                className="btn-soft"
                disabled={sent.includes(x.card.id)}
                onClick={() => void onInvite(x.card.id).then((ok) => ok && setSent((s) => [...s, x.card.id]))}
              >
                {t(sent.includes(x.card.id) ? 'invited' : 'inviteOne')}
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <Empty text={t('noOneToInvite')} />
      )}
    </Modal>
  );
}
