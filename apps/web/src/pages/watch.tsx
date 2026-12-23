import { mediaPage, REACTIONS } from '@lobby/shared';
import { ExternalLink, LoaderCircle, Play, Users } from 'lucide-react';
import { use, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { api, queryClient, signIn, useApi, useMe, useSend, type Card, type EventCard } from '../api';
import { LocaleContext, useDates, useT } from '../i18n';
import { mountPlayer, type Player, type Source } from '../player';
import { Empty, Field, Form, Load, Modal, PageHead, Person, str, useAct } from '../ui';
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

function Stage({ id, media, host, bus }: { id: string; media: WatchState; host: boolean; bus: Bus }) {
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
      void act(() => api(`/api/events/${id}/playback`, 'PUT', { playing, position }));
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
      <span aria-hidden className="pointer-events-none absolute inset-y-0 right-0 left-72 overflow-hidden">
        {list.map((c) => (
          <span key={c.id} className="cheer absolute bottom-0 text-2xl" style={{ left: `${c.x}%` }}>
            {c.emoji}
          </span>
        ))}
      </span>
    </div>
  );
}

export function Watch() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const act = useAct();
  const { locale } = use(LocaleContext);
  const { when, num } = useDates();
  const q = useApi<EventPage>(`/api/events/${id}`);
  const send = useSend(
    (v: [string, unknown?]) => api(`/api/events/${id}${v[0]}`, 'PUT', v[1]),
    ['/api/events'],
  );
  const [bus] = useState<Bus>({});
  const [cheers, setCheers] = useState<{ id: number; emoji: string; x: number }[]>([]);
  const [swap, setSwap] = useState(false);
  const [pass, setPass] = useState(false);
  const socket = useRef<(raw: string) => void>(undefined);
  const refetch = () => void queryClient.invalidateQueries({ queryKey: [`/api/events/${id}`] });
  const onEvent = useCallback(
    (e: Record<string, unknown>) => {
      if (e.t === 'playback') bus.playback?.(Boolean(e.playing), Number(e.position));
      // Reconectou ou trocaram o vídeo: busca o estado atual, sem depender do que se perdeu.
      if (e.t === 'open' || e.t === 'media')
        void queryClient.invalidateQueries({ queryKey: [`/api/events/${id}`] });
      if (e.t === 'cheer') {
        const item = { id: ++cheerId, emoji: String(e.emoji), x: Math.random() * 85 };
        setCheers((l) => [...l.slice(-19), item]);
        setTimeout(() => setCheers((l) => l.filter((c) => c.id !== item.id)), 2600);
      }
    },
    [bus, id],
  );
  return (
    <Load q={q}>
      {({ event: e, watch: w, participants }) => {
        if (!w) return <Empty text={t('notFound')} />;
        const host = e.host.id === me?.id;
        const driving = w.driver === me?.id;
        const driver = participants.find((p) => p.id === w.driver);
        const others = participants.filter((p) => p.id !== e.host.id);
        const giveTo = (userId: string | null) =>
          act(() => send.mutateAsync(['/controller', { userId }]).then(refetch), 'saved');
        const over = Boolean(e.canceled_at) || Date.parse(e.ends_at) < Date.now();
        return (
          <div className="grid gap-6 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_25rem]">
            <section>
              <PageHead title={e.title}>
                <div className="flex flex-wrap gap-2">
                  {host && !over && (
                    <button className="btn-soft" onClick={() => setSwap(true)}>
                      {t('swapVideo')}
                    </button>
                  )}
                  {!over && w.synced && w.driver !== e.host.id && (host || driving) ? (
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
                  {me && !over && <InviteFriends id={id} />}
                  <ShareLink path={`/events/${id}`} />
                </div>
              </PageHead>
              {!me || (!e.joined && !host) ? (
                <Empty text={t(over ? 'watchOver' : 'watchJoin')}>
                  {!over &&
                    (me ? (
                      <button
                        className="btn-main"
                        onClick={() => void act(() => send.mutateAsync(['/join']).then(refetch))}
                      >
                        {t('going')}
                      </button>
                    ) : (
                      <button className="btn-main" onClick={() => signIn(locale)}>
                        {t('signIn')}
                      </button>
                    ))}
                </Empty>
              ) : (
                <>
                  <Stage key={`${w.provider}${w.id}`} id={id} media={w} host={driving} bus={bus} />
                  <Cheers list={cheers} send={(x) => socket.current?.(`react:${x}`)} />
                </>
              )}
              <p className="mt-5 flex flex-wrap gap-x-5 gap-y-1 text-dim">
                <span>{when(e.starts_at)}</span>
                <span className="flex items-center gap-1.5">
                  <Users size={16} aria-label={t('participants')} />
                  {num(e.participant_count)}
                </span>
                <span>
                  {t('hostedBy')}{' '}
                  <Link to={`/u/${e.host.handle}`} className="text-text hover:text-lime">
                    {e.host.name}
                  </Link>
                </span>
                {w.synced && driver && driver.id !== e.host.id && (
                  <span>
                    {t('controlledBy')} <span className="text-text">{driver.name}</span>
                  </span>
                )}
              </p>
            </section>
            {me && (e.joined || host) && <Room id={w.room} embedded onEvent={onEvent} socket={socket} />}
            {pass && (
              <Modal title={t('passControl')} onClose={() => setPass(false)}>
                <p className="mb-4 text-dim">{t('passControlText')}</p>
                {!others.length && <Empty text={t('passNobody')} />}
                <ul className="grid gap-3">
                  {others.map((p) => (
                    <li key={p.id} className="flex items-center justify-between gap-3">
                      <Person user={p} size={38} />
                      <button
                        className="btn-soft"
                        onClick={() => void giveTo(p.id).then((ok) => ok && setPass(false))}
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
                    if (await act(() => send.mutateAsync(['/media', { url: str(f, 'media') }])))
                      setSwap(false);
                  }}
                >
                  <Field label={t('mediaUrl')}>
                    <input name="media" className="field" required maxLength={300} inputMode="url" />
                  </Field>
                  <p className="-mt-2 text-sm text-dim">{t('mediaHelp')}</p>
                </Form>
              </Modal>
            )}
          </div>
        );
      }}
    </Load>
  );
}
