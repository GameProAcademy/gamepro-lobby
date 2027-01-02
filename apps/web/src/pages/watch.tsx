import { codeOf, mediaPage, REACTIONS } from '@lobby/shared';
import { ExternalLink, LoaderCircle, Lock, MonitorPlay, Play, Smile, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, queryClient, useApi, useMe, type Card, type EventCard, type RoomCard } from '../api';
import { Art } from '../art';
import { EmotePicker, Reaction } from '../emotes';
import { NameDot } from '../online';
import { useDates, useT } from '../i18n';
import { mountPlayer, type Player, type Source } from '../player';
import { GameSelect } from '../game-picker';
import {
  SignIn,
  Banner,
  Confirm,
  Empty,
  Field,
  Form,
  GameTag,
  Head,
  Load,
  Modal,
  orNull,
  PageHead,
  Report,
  Person,
  spine,
  str,
  useAct,
  useGame,
} from '../ui';
import { Room } from './chat';
import { InviteFriends, ShareLink } from './play';

interface WatchState extends Source {
  playing: boolean;
  position: number;
  /** Segundos desde a última mudança, medidos no servidor. */
  age: number;
  room: string;
  /** Quem controla o vídeo agora. */
  driver: string;
}
export interface EventPage {
  event: EventCard;
  canManage: boolean;
  participants: Card[];
  watch: WatchState | null;
}
interface Target {
  playing: boolean;
  position: number;
  at: number;
}
const DRIFT = 3;
const where = (t: Target) => t.position + (t.playing ? (performance.now() - t.at) / 1000 : 0);

function Stage({
  base,
  media,
  host,
  bus,
}: {
  /** Endereço da sala na API: a de um evento ou a independente. */
  base: string;
  media: WatchState;
  host: boolean;
  bus: Bus;
}) {
  const t = useT();
  const act = useAct();
  const box = useRef<HTMLDivElement>(null);
  const player = useRef<Player>(undefined);
  const target = useRef<Target>({ playing: false, position: 0, at: 0 });
  /** Momento do último comando nosso: o que o player relatar logo depois não foi a pessoa. */
  const ours = useRef(0);
  /** O player já aceita comandos. Antes disso ele pode estar pedindo algo à pessoa (login, idade, cookies). */
  const ready = useRef(false);
  /** Desde quando mandamos tocar e o player segue parado. */
  const stuck = useRef(0);
  const [phase, setPhase] = useState<'idle' | 'loading' | 'ready' | 'failed' | 'narrow'>('idle');
  const [following, setFollowing] = useState(true);
  const [blocked, setBlocked] = useState(false);
  const follow = useRef(following);
  useEffect(() => {
    follow.current = following;
  }, [following]);

  useEffect(() => {
    target.current = {
      playing: media.playing,
      position: media.position,
      at: performance.now() - media.age * 1000,
    };
  }, [media.playing, media.position, media.age]);

  const apply = useCallback(
    (now: boolean) => {
      const p = player.current;
      if (!p || !ready.current || !media.synced || host || !follow.current) return;
      const state = p.state();
      if (state === 'paused' && target.current.playing) {
        stuck.current ||= Date.now();
        // Nem todo provedor avisa que o navegador barrou o início automático.
        if (Date.now() - stuck.current > 4000) setBlocked(true);
      } else stuck.current = 0;
      if (state === 'busy' && !now) return;
      const want = where(target.current);
      if (Math.abs(p.time() - want) > DRIFT) {
        ours.current = Date.now();
        p.seek(want);
      }
      if (target.current.playing !== (state === 'playing')) {
        ours.current = Date.now();
        if (target.current.playing) p.play();
        else p.pause();
      }
    },
    [host, media.synced],
  );
  useEffect(() => {
    bus.playback = (playing, position) => {
      target.current = { playing, position, at: performance.now() };
      apply(true);
    };
    const i = setInterval(() => apply(false), 5000);
    return () => {
      clearInterval(i);
      delete bus.playback;
    };
  }, [bus, apply]);
  useEffect(() => () => player.current?.destroy(), []);

  const report = (playing: boolean, at?: number) => {
    if (playing) {
      setBlocked(false);
      stuck.current = 0;
    }
    const p = player.current;
    if (!p || !ready.current || !media.synced) return;
    if (host) {
      const position = Math.max(0, at ?? p.time());
      // Voltar de um engasgo no mesmo ponto não é mudança.
      if (playing === target.current.playing && Math.abs(position - where(target.current)) < 1.5) return;
      target.current = { playing, position, at: performance.now() };
      void act(() => api(`${base}/playback`, 'PUT', { playing, position }));
    } else if (!playing && target.current.playing && Date.now() - ours.current > 1500) setFollowing(false);
  };
  const reportRef = useRef(report);
  useEffect(() => {
    reportRef.current = report;
  });
  // Salto na barra do anfitrião: confere pelo relógio do player, porque nem todo provedor avisa com a posição certa.
  // Engasgo e anúncio só atrasam, não são salto.
  useEffect(() => {
    if (!host || !media.synced) return;
    let last: { time: number; at: number } | undefined;
    const i = setInterval(() => {
      const p = player.current;
      const state = ready.current ? p?.state() : 'busy';
      if (!p || !state || state === 'busy') return;
      const now = { time: p.time(), at: performance.now() };
      const moved = last ? now.time - last.time : 0;
      const passed = last ? (now.at - last.at) / 1000 : 0;
      last = now;
      const playing = state === 'playing';
      // Também pega o play ou a pausa que aconteceu antes de o player avisar que estava pronto.
      if (playing !== target.current.playing || moved < -1 || moved > passed + DRIFT)
        reportRef.current(playing);
    }, 2000);
    return () => clearInterval(i);
  }, [host, media.synced]);
  const start = async () => {
    const el = box.current;
    if (!el) return;
    // A Twitch exige 400×300 no mínimo; em telas menores, melhor abrir no site dela do que descumprir.
    if (media.provider === 'twitch' && el.clientWidth < 400) return setPhase('narrow');
    setPhase('loading');
    try {
      player.current = await mountPlayer(el, media, {
        ready: () => {
          ready.current = true;
          setTimeout(() => apply(true));
        },
        change: (playing, position) => reportRef.current(playing, position),
        blocked: () => setBlocked(true),
        failed: () => setPhase('failed'),
      });
      // Descobre o player assim que ele existe: o que a Twitch pede à pessoa aparece nele.
      setPhase((x) => (x === 'loading' ? 'ready' : x));
    } catch {
      setPhase('failed');
    }
  };
  const site = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' }[media.provider];
  const out = (
    <a className="btn-soft" href={mediaPage(media)} target="_blank" rel="noopener noreferrer">
      <ExternalLink size={17} />
      {t('openOn')} {site}
    </a>
  );
  return (
    <>
      <div
        className={`relative -mx-4 overflow-hidden bg-black sm:mx-0 sm:rounded-xl sm:border sm:border-line ${media.provider === 'twitch' ? 'min-h-75' : 'min-h-52'} aspect-video max-h-[72dvh] w-[calc(100%+2rem)] sm:w-full`}
      >
        <div ref={box} className="absolute inset-0" data-testid="player" />
        {phase !== 'ready' && (
          <div className="absolute inset-0 grid content-center justify-items-center gap-3 p-6 text-center">
            {phase === 'idle' || phase === 'loading' ? (
              <>
                <button
                  className="btn-main px-6 text-lg"
                  disabled={phase === 'loading'}
                  onClick={() => void start()}
                >
                  {phase === 'loading' ? (
                    <LoaderCircle size={20} className="animate-spin" />
                  ) : (
                    <Play size={20} />
                  )}
                  {t('loadPlayer')}
                </button>
                <p className="max-w-[44ch] text-sm text-dim">
                  {t('loadPlayerText')} {site}.
                </p>
              </>
            ) : (
              <>
                <p>{t(phase === 'narrow' ? 'playerNarrow' : 'playerFailed')}</p>
                {out}
              </>
            )}
          </div>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3" role="status">
        <p className="min-w-0 flex-1 basis-60 text-sm text-dim">
          {t(
            blocked
              ? 'playBlocked'
              : !media.synced
                ? 'watchLive'
                : host
                  ? 'watchHost'
                  : following
                    ? 'watchFollow'
                    : 'watchFree',
          )}
        </p>
        {phase === 'ready' && media.synced && !host && !following && (
          <button
            className="btn-main"
            onClick={() => {
              follow.current = true;
              setFollowing(true);
              apply(true);
            }}
          >
            {t('followHost')}
          </button>
        )}
        {phase === 'ready' && out}
      </div>
    </>
  );
}

interface Bus {
  playback?: (playing: boolean, position: number) => void;
}
let cheerId = 0;
function Cheers({
  list,
  send,
}: {
  list: { id: number; emoji: string; x: number }[];
  send: (e: string) => void;
}) {
  const t = useT();
  const [more, setMore] = useState(false);
  return (
    <div className="relative mt-3 flex min-h-14 items-end gap-1" role="group" aria-label={t('k_reaction')}>
      {REACTIONS.map((e) => (
        <button
          key={e}
          className="icon-btn text-xl transition-transform duration-300 hover:-translate-y-0.5"
          onClick={() => send(e)}
        >
          {e}
        </button>
      ))}
      <button
        className="icon-btn"
        aria-label={t('emotePick')}
        title={t('emotePick')}
        onClick={() => setMore(true)}
      >
        <Smile size={22} />
      </button>
      {more && (
        <EmotePicker
          faces
          onClose={() => setMore(false)}
          onPick={(e) => {
            setMore(false);
            send(codeOf(e.id));
          }}
        />
      )}
      <span
        aria-hidden
        className="pointer-events-none absolute inset-y-0 right-0 left-84 overflow-hidden max-sm:-top-24 max-sm:bottom-14 max-sm:left-0"
      >
        {list.map((c) => (
          <span key={c.id} className="cheer absolute bottom-0 text-2xl" style={{ left: `${c.x}%` }}>
            <Reaction code={c.emoji} size={44} />
          </span>
        ))}
      </span>
    </div>
  );
}

/** O que a tela da sala precisa saber, venha ela de um evento ou não. */
interface Party {
  base: string;
  title: string;
  host: Card;
  joined: boolean;
  over: boolean;
  people: number;
  participants: Card[];
  watch: WatchState;
  /** Endereço para chamar gente. */
  share: string;
  note?: string;
  secret?: boolean;
  join: () => Promise<unknown>;
  leave?: () => Promise<unknown>;
}

/** Sala vinculada a um evento. */
export function Watch() {
  const { id = '' } = useParams();
  const t = useT();
  const { when } = useDates();
  const base = `/api/events/${id}`;
  const q = useApi<EventPage>(base);
  return (
    <Load q={q}>
      {({ event: e, watch, participants }) =>
        watch ? (
          <Screen
            p={{
              base,
              title: e.title,
              host: e.host,
              joined: e.joined,
              over: Boolean(e.canceled_at) || Date.parse(e.ends_at) < Date.now(),
              people: e.participant_count,
              participants,
              watch,
              share: `/events/${id}`,
              note: when(e.starts_at),
              join: () => api(`${base}/join`, 'PUT'),
            }}
          />
        ) : (
          <Empty text={t('notFound')} />
        )
      }
    </Load>
  );
}
interface RoomPage {
  room: {
    id: string;
    title: string;
    visibility: 'public' | 'private';
    host: Card;
    joined: boolean;
    over: boolean;
    people: number;
    code: string | null;
  };
  watch: WatchState;
  participants: Card[];
}
/** Sala criada na hora, sem evento. O código do convite privado vem no endereço. */
export function WatchRoom() {
  const { id = '' } = useParams();
  const [params] = useSearchParams();
  const code = params.get('code');
  const base = `/api/rooms/${id}`;
  const q = useApi<RoomPage>(`${base}${code ? `?code=${encodeURIComponent(code)}` : ''}`);
  return (
    <Load q={q}>
      {({ room: r, watch, participants }) => (
        <Screen
          p={{
            base,
            title: r.title,
            host: r.host,
            joined: r.joined,
            over: r.over,
            people: r.people,
            participants,
            watch,
            share: `/watch/room/${id}${r.visibility === 'private' && r.code ? `?code=${r.code}` : ''}`,
            secret: r.visibility === 'private',
            join: () => api(`${base}/join`, 'POST', { code }),
            leave: () => api(`${base}/leave`, 'POST'),
          }}
        />
      )}
    </Load>
  );
}

function Screen({ p }: { p: Party }) {
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { num } = useDates();
  const { base, watch: w, over, participants } = p;
  const refetch = useCallback(
    () =>
      void queryClient.invalidateQueries({
        predicate: (q) => String(q.queryKey[0]).startsWith(base) || q.queryKey[0] === '/api/rooms',
      }),
    [base],
  );
  const send = (path: string, data?: unknown) => api(`${base}${path}`, 'PUT', data).then(refetch);
  const [bus] = useState<Bus>({});
  const [cheers, setCheers] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [swap, setSwap] = useState(false);
  const [pass, setPass] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const socket = useRef<(raw: string) => void>(undefined);
  const onEvent = useCallback(
    (e: Record<string, unknown>) => {
      if (e.t === 'playback') bus.playback?.(Boolean(e.playing), Number(e.position));
      // Reconectou, trocaram o vídeo ou alguém entrou: busca o estado atual, sem depender do que se perdeu.
      if (e.t === 'open' || e.t === 'media') refetch();
      if (e.t === 'cheer') {
        const item = { id: ++cheerId, emoji: String(e.emoji), x: Math.random() * 85 };
        setCheers((l) => [...l.slice(-19), item]);
        setTimeout(() => setCheers((l) => l.filter((c) => c.id !== item.id)), 2600);
      }
    },
    [bus, refetch],
  );
  const host = p.host.id === me?.id;
  const inside = Boolean(me) && (p.joined || host);
  const driving = w.driver === me?.id;
  const driver = participants.find((x) => x.id === w.driver);
  const others = participants.filter((x) => x.id !== p.host.id);
  const giveTo = (userId: string | null) => act(() => send('/controller', { userId }), 'saved');
  return (
    <div className={`grid gap-6 *:min-w-0 ${inside ? 'xl:grid-cols-[minmax(0,1fr)_25rem]' : ''}`}>
      <section>
        <PageHead title={p.title}>
          <div className="flex flex-wrap gap-2">
            {host && !over && (
              <button className="btn-soft" onClick={() => setSwap(true)}>
                {t('swapVideo')}
              </button>
            )}
            {!over && w.synced && w.driver !== p.host.id && (host || driving) ? (
              <button className="btn-soft" onClick={() => void giveTo(null)}>
                {t(host ? 'takeControl' : 'returnControl')}
              </button>
            ) : (
              host &&
              !over &&
              w.synced && (
                <button
                  className="btn-soft"
                  onClick={() => {
                    // Quem entrou depois desta página ainda não está na lista.
                    refetch();
                    setPass(true);
                  }}
                >
                  {t('passControl')}
                </button>
              )
            )}
            {inside && !over && <InviteFriends base={base} />}
            {!over && <ShareLink path={p.share} />}
            {me && !host && p.leave && <Report type="room" id={base.split('/').at(-1) ?? ''} />}
            {inside && !over && p.leave && (
              <button className={host ? 'btn-bad' : 'btn-ghost'} onClick={() => setLeaving(true)}>
                {t(host ? 'closeRoom' : 'leaveRoom')}
              </button>
            )}
          </div>
        </PageHead>
        {!inside || (over && p.leave) ? (
          <div className="relative isolate overflow-hidden rounded-2xl border border-line">
            <Art id="arena" className="scene -z-10" />
            <div className="absolute inset-0 -z-10 bg-ink/75" />
            <div className="grid min-h-72 place-content-center justify-items-center gap-5 p-6 text-center">
              <p className="max-w-md text-lg">{t(over ? 'roomOver' : p.leave ? 'roomJoin' : 'watchJoin')}</p>
              {over ? (
                <Link to="/watch" className="btn-main">
                  {t('watchTogether')}
                </Link>
              ) : me ? (
                <button className="btn-main px-6" onClick={() => void act(() => p.join().then(refetch))}>
                  {t('joinRoom')}
                </button>
              ) : (
                <SignIn className="px-6" />
              )}
            </div>
          </div>
        ) : (
          <>
            <Stage key={`${w.provider}${w.id}`} base={base} media={w} host={driving} bus={bus} />
            <Cheers list={cheers} send={(x) => socket.current?.(`react:${x}`)} />
          </>
        )}
        <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-dim">
          {p.note && <span>{p.note}</span>}
          {p.secret && (
            <span className="flex items-center gap-1.5">
              <Lock size={15} />
              {t('v_room_private')}
            </span>
          )}
          <span className="flex items-center gap-1.5">
            <Users size={16} aria-label={t('participants')} />
            {num(p.people)}
          </span>
          <span>
            {t('hostedBy')}{' '}
            <Link to={`/u/${p.host.handle}`} className="text-text hover:text-lime">
              <NameDot id={p.host.id} />
              {p.host.name}
            </Link>
          </span>
          {w.synced && driver && driver.id !== p.host.id && (
            <span>
              {t('controlledBy')} <span className="text-text">{driver.name}</span>
            </span>
          )}
        </p>
        {inside && participants.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-x-5 gap-y-3" aria-label={t('participants')}>
            {participants.slice(0, 24).map((x) => (
              <li key={x.id}>
                <Person user={x} size={34} />
              </li>
            ))}
          </ul>
        )}
      </section>
      {inside && <Room id={w.room} embedded onEvent={onEvent} socket={socket} />}
      {pass && (
        <Modal title={t('passControl')} onClose={() => setPass(false)}>
          <p className="mb-4 text-dim">{t('passControlText')}</p>
          {!others.length && <Empty text={t('passNobody')} />}
          <ul className="grid gap-3">
            {others.map((x) => (
              <li key={x.id} className="flex items-center justify-between gap-3">
                <Person user={x} size={38} />
                <button
                  className="btn-soft"
                  onClick={() => void giveTo(x.id).then((ok) => ok && setPass(false))}
                >
                  {t('choose')}
                </button>
              </li>
            ))}
          </ul>
        </Modal>
      )}
      {swap && (
        <Modal title={t('swapVideo')} onClose={() => setSwap(false)}>
          <Form
            action={t('swapVideo')}
            onSubmit={async (f) => {
              if (await act(() => send('/media', { url: str(f, 'media') }))) setSwap(false);
            }}
          >
            <Field label={t('mediaUrl')}>
              <input name="media" className="field" required maxLength={300} inputMode="url" />
            </Field>
            <p className="-mt-2 text-sm text-dim">{t('mediaHelp')}</p>
          </Form>
        </Modal>
      )}
      {leaving && (
        <Confirm
          title={t(host ? 'closeRoom' : 'leaveRoom')}
          text={t(host ? 'closeRoomText' : 'leaveRoomText')}
          action={t(host ? 'closeRoom' : 'leaveRoom')}
          onClose={() => setLeaving(false)}
          onOk={() => act(() => (p.leave?.() ?? Promise.resolve()).then(refetch))}
        />
      )}
    </div>
  );
}

const SITE = { youtube: 'YouTube', twitch: 'Twitch', kick: 'Kick' };
export function RoomTile({ r }: { r: RoomCard }) {
  const t = useT();
  const { num } = useDates();
  const g = useGame(r.game_id);
  return (
    <li style={spine(g?.accent)} className="panel lift relative isolate overflow-hidden">
      {/* Recarrega de propósito: só o documento da sala pode carregar os players oficiais. */}
      <a
        href={r.kind === 'event' ? `/watch/${r.id}` : `/watch/room/${r.id}`}
        className="flex h-full flex-col p-4"
      >
        <Art id={r.game_id ?? 'arena'} {...(g ? { accent: g.accent } : {})} className="scene -z-20" />
        <span className="veil -z-10" />
        <span className="flex items-center justify-between gap-2 text-sm">
          <span className="rounded-md bg-ink/75 px-2 py-0.5 font-medium">{SITE[r.provider]}</span>
          <span className="flex items-center gap-1.5 rounded-md bg-ink/75 px-2 py-0.5 tabular-nums">
            <span className={`size-2 rounded-full ${r.live ? 'bg-lime' : 'bg-line'}`} />
            {num(r.live)} {t('hereNow')}
          </span>
        </span>
        <span className="mt-20 flex items-center gap-2 font-display text-lg leading-snug font-medium">
          {r.visibility === 'private' && (
            <Lock size={16} className="shrink-0" aria-label={t('v_room_private')} />
          )}
          <span className="line-clamp-2">{r.title}</span>
        </span>
        <span className="mt-1.5 flex flex-wrap items-center gap-x-3 text-sm text-text/80">
          <span>
            <NameDot id={r.host.id} />
            {r.host.name}
          </span>
          <GameTag id={r.game_id} />
          {r.kind === 'event' && <span>{t('roomOfEvent')}</span>}
        </span>
      </a>
    </li>
  );
}
export function NewRoom({ onClose }: { onClose: () => void }) {
  const t = useT();
  const me = useMe();
  const act = useAct();
  return (
    <Modal title={t('createRoom')} onClose={onClose}>
      <Form
        action={t('createRoom')}
        onSubmit={async (f) => {
          let id = '';
          if (
            await act(async () => {
              id = (
                await api<{ id: string }>('/api/rooms', 'POST', {
                  name: str(f, 'name'),
                  media: str(f, 'media'),
                  visibility: str(f, 'visibility'),
                  gameId: orNull(f, 'game'),
                })
              ).id;
            })
          )
            location.href = `/watch/room/${id}`;
        }}
      >
        <Field label={t('mediaUrl')}>
          <input name="media" className="field" required maxLength={300} inputMode="url" />
        </Field>
        <p className="-mt-2 text-sm text-dim">{t('mediaHelp')}</p>
        <Field label={t('roomName')}>
          <input
            name="name"
            className="field"
            required
            maxLength={60}
            defaultValue={`${t('roomOf')} ${me?.name ?? ''}`.slice(0, 60)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('roomWho')}>
            <select name="visibility" className="field">
              <option value="public">{t('v_room_public')}</option>
              <option value="private">{t('v_room_private')}</option>
            </select>
          </Field>
          <Field label={t('game')}>
            <GameSelect />
          </Field>
        </div>
      </Form>
    </Modal>
  );
}
/** Assistir Juntos: salas abertas agora e como criar a sua, sem marcar evento. */
export function WatchLobby() {
  const t = useT();
  const me = useMe();
  const [open, setOpen] = useState(false);
  const q = useApi<{ rooms: RoomCard[] }>('/api/rooms');
  const create = me ? (
    <button className="btn-main px-5" onClick={() => setOpen(true)}>
      <MonitorPlay size={18} />
      {t('createRoom')}
    </button>
  ) : (
    <SignIn className="px-5" />
  );
  return (
    <>
      <Banner art="arena" title={t('watchTogether')} text={t('watchText')}>
        {create}
      </Banner>
      <Head title={t('roomsNow')} />
      <Load q={q}>
        {(d) =>
          d.rooms.length ? (
            <ul className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {d.rooms.map((r) => (
                <RoomTile key={r.id} r={r} />
              ))}
            </ul>
          ) : (
            <Empty text={t('noRooms')}>{create}</Empty>
          )
        }
      </Load>
      <section className="mt-10 max-w-4xl">
        <Head title={t('syncTitle')} />
        <dl className="grid gap-x-8 gap-y-5 md:grid-cols-3">
          {(['syncAuto', 'syncLive', 'syncYours'] as const).map((k) => (
            <div key={k}>
              <dt className="font-medium text-lime">{t(k)}</dt>
              <dd className="mt-1 text-dim">{t(`${k}Text`)}</dd>
            </div>
          ))}
        </dl>
      </section>
      {open && <NewRoom onClose={() => setOpen(false)} />}
    </>
  );
}
