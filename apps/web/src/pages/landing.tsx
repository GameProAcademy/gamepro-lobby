import { levelForXp, REACTIONS, tierForLevel, XP_RULES, xpForLevel } from '@lobby/shared';
import { Check, Pause, Play, Plus, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Link } from 'react-router';
import { useApi, type CommunityCard, type EventCard, type TopicCard } from '../api';
import { Art } from '../art';
import { Logo } from '../brand';
import { Badge, useAchievementText } from '../celebrate';
import { useGameSearch } from '../game-picker';
import { CookieButton } from '../cookie-notice';
import { useDates, useT, type Key } from '../i18n';
import { Language } from '../language';
import { Avatar, SignIn } from '../ui';
import { CommunityTile } from './community';
import { TopicRow } from './forum';
import { GameTile } from './games';
import { useL } from './landing-texts';
import { EventRow } from './play';

/**
 * Início de quem ainda não entrou. As demonstrações usam as peças e as regras do próprio Lobby, com pessoas inventadas
 * e identificadas como demonstração. Nada do que se faz aqui sai do navegador, e nenhum número de uso é inventado.
 */
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Bate a cada `ms`, só com a demonstração na tela, a aba aberta e sem pausa. */
function useBeat(box: RefObject<HTMLElement | null>, on: boolean, ms: number, beat: () => void) {
  const [seen, setSeen] = useState(false);
  const run = useRef(beat);
  useEffect(() => {
    run.current = beat;
  });
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setSeen(Boolean(e?.isIntersecting)), { threshold: 0.3 });
    o.observe(el);
    return () => o.disconnect();
  }, [box]);
  useEffect(() => {
    if (!on || !seen) return;
    const id = setInterval(() => !document.hidden && run.current(), ms);
    return () => clearInterval(id);
  }, [on, seen, ms]);
}

/** Moldura das demonstrações: diz o que é e deixa parar o movimento. */
function Stage({
  title,
  on,
  onToggle,
  box,
  className = '',
  children,
}: {
  title: ReactNode;
  on: boolean;
  onToggle: () => void;
  box: RefObject<HTMLDivElement | null>;
  className?: string;
  children: ReactNode;
}) {
  const l = useL();
  return (
    <div ref={box} className={`stage panel relative overflow-hidden ${className}`}>
      <div className="flex min-h-12 items-center gap-3 border-b border-line/70 pr-1 pl-4">
        <p className="min-w-0 flex-1 truncate font-medium">{title}</p>
        <span className="text-sm text-dim">{l('demo')}</span>
        <button type="button" className="icon-btn" aria-label={l(on ? 'pause' : 'resume')} onClick={onToggle}>
          {on ? <Pause size={17} /> : <Play size={17} />}
        </button>
      </div>
      {children}
    </div>
  );
}

const CAST = [
  { name: 'Maya', avatar: null, level: 24 },
  { name: 'Téo', avatar: null, level: 12 },
  { name: 'Kenji', avatar: null, level: 41 },
  { name: 'Iris', avatar: null, level: 17 },
] as const;
const PICKS = [
  {
    id: 'cs2',
    name: 'Counter-Strike 2',
    accent: '#f2b33d',
    roles: ['IGL', 'Entry', 'AWP', 'Support', 'Lurker'],
  },
  {
    id: 'valorant',
    name: 'Valorant',
    accent: '#ff5c69',
    roles: ['Sentinel', 'Duelist', 'Initiator', 'Controller', 'Flex'],
  },
  {
    id: 'lol',
    name: 'League of Legends',
    accent: '#4fc3e8',
    roles: ['Mid', 'Jungle', 'Top', 'Bot', 'Support'],
  },
  { id: 'fortnite', name: 'Fortnite', accent: '#a98bff', roles: ['IGL', 'Fragger', 'Support', 'Sniper'] },
  { id: 'free-fire', name: 'Free Fire', accent: '#ff8a3c', roles: ['IGL', 'Fragger', 'Support', 'Sniper'] },
  {
    id: 'dota-2',
    name: 'Dota 2',
    accent: '#d8543c',
    roles: ['Mid', 'Carry', 'Offlane', 'Support', 'Hard Support'],
  },
] as const;
type Pick = (typeof PICKS)[number];
const lines = ['say1', 'say2', 'say3'] as const;

const EMBERS = Array.from({ length: 16 }, (_, i) => ({
  left: `${(i * 37 + 5) % 100}%`,
  width: `${6 + ((i * 7) % 5) * 4}px`,
  animationDuration: `${9 + ((i * 5) % 9)}s`,
  animationDelay: `${-((i * 3.7) % 17)}s`,
}));

/**
 * Fundo do topo: jogadores lado a lado (Pexels 7914780, RDNE Stock project), na cor do jogo escolhido, com feixes de
 * luz e hexágonos subindo. O vídeo só é pedido por quem aceita movimento e não economiza dados; os outros ficam com a
 * imagem parada. Pausar a demonstração para tudo, e fora da tela nada roda.
 */
function Backdrop({ accent, on }: { accent: string; on: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const film = useRef<HTMLVideoElement>(null);
  const [seen, setSeen] = useState(true);
  const [ready, setReady] = useState(false);
  const [moving] = useState(
    () => !calm() && !(navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData,
  );
  const live = on && seen;
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const o = new IntersectionObserver(([e]) => setSeen(Boolean(e?.isIntersecting)));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  useEffect(() => {
    const v = film.current;
    if (!v) return;
    // O React não escreve o atributo `muted`, e sem ele o navegador recusa tocar sozinho.
    v.muted = true;
    if (live) void v.play().catch(() => {});
    else v.pause();
  }, [live]);
  return (
    <div
      ref={box}
      aria-hidden="true"
      data-live={live}
      className="backdrop"
      style={{ '--game': accent } as CSSProperties}
    >
      <img src={new URL('../assets/jogar.webp', import.meta.url).href} alt="" />
      {moving && (
        <video
          ref={film}
          muted
          loop
          playsInline
          preload="auto"
          data-ready={ready}
          onPlaying={() => setReady(true)}
        >
          <source src="/video/jogar-1.webm" type='video/webm; codecs="av01.0.05M.08"' />
          <source src="/video/jogar-1.mp4" type="video/mp4" />
        </video>
      )}
      <div className="tint" />
      <div className="beam" />
      <div className="beam" />
      <div className="veil-hero" />
      {EMBERS.map((style) => (
        <i key={style.left + style.width} style={style} />
      ))}
    </div>
  );
}

function Hero() {
  const l = useL();
  const [game, setGame] = useState<Pick>(PICKS[0]);
  // Quem pediu menos movimento vê a equipe já montada.
  const [step, setStep] = useState(() => (calm() ? 9 : 2));
  const [on, setOn] = useState(() => !calm());
  const box = useRef<HTMLDivElement>(null);
  const size = game.roles.length;
  const inside = Math.min(step, size);
  const said = Math.max(0, Math.min(lines.length, step - size - 1));
  const full = inside === size;
  const phase = !full ? 0 : said ? 2 : 1;
  const start = (g: Pick) => {
    setGame(g);
    setStep(calm() ? 9 : 1);
  };
  useBeat(box, on, 1250, () => {
    if (step < size + lines.length + 4) setStep(step + 1);
    else start(PICKS[(PICKS.indexOf(game) + 1) % PICKS.length] ?? PICKS[0]);
  });
  return (
    <section id="play" className="relative isolate overflow-hidden border-b border-line/60">
      <Backdrop accent={game.accent} on={on} />
      <div className="wrap grid items-center gap-10 py-10 lg:min-h-[calc(100svh-4rem)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)] lg:gap-14 lg:py-14">
        <div>
          <h1 className="text-[clamp(2.1rem,4.7vw,4.7rem)] leading-[1.02] font-bold">
            {(['h1', 'h2', 'h3'] as const).map((k, i) => (
              <span key={k} className="hero-line" data-on={!on || phase >= i}>
                {l(k)}{' '}
              </span>
            ))}
          </h1>
          <p className="mt-6 max-w-[46ch] text-lg text-text/90 sm:text-xl">{l('lead')}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <SignIn label={l('join')} className="min-h-13 px-7 text-lg" />
            <Link to="/communities" className="btn-soft min-h-13 px-6 text-lg">
              {l('look')}
            </Link>
          </div>
        </div>
        <Stage title={l('team')} on={on} onToggle={() => setOn(!on)} box={box} className="shadow-2xl">
          <div className="p-4 sm:p-5" style={{ '--game': game.accent } as CSSProperties}>
            <ul aria-label={l('pick')} className="grid grid-cols-6 gap-2">
              {PICKS.map((g) => (
                <li key={g.id}>
                  <button
                    type="button"
                    aria-label={g.name}
                    aria-pressed={g.id === game.id}
                    onClick={() => start(g)}
                    className="pick relative block aspect-3/4 w-full overflow-hidden rounded-lg"
                    style={{ '--game': g.accent } as CSSProperties}
                  >
                    <Art id={g.id} accent={g.accent} className="absolute inset-0 size-full" tall />
                  </button>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-baseline justify-between gap-3">
              <p className="truncate font-display text-lg font-semibold">{game.name}</p>
              <p className="font-display text-lg font-semibold tabular-nums">
                {inside}/{size}
              </p>
            </div>
            <ul
              className="mt-3 grid gap-1"
              style={{ gridTemplateColumns: `repeat(${String(size)}, minmax(0, 1fr))` }}
            >
              {game.roles.map((role, i) => {
                const who = i ? CAST[i - 1] : { name: l('you'), avatar: null, level: 3 };
                return (
                  <li key={game.id + role} className="grid justify-items-center gap-1 text-center">
                    {i < inside && who ? (
                      <span className="pop-in">
                        <Avatar user={who} size={52} />
                      </span>
                    ) : (
                      <button
                        type="button"
                        className="seat hex grid place-items-center"
                        aria-label={`${l('invite')}: ${role}`}
                        onClick={() => setStep(step + 1)}
                      >
                        <Plus size={20} aria-hidden />
                      </button>
                    )}
                    <span className="w-full truncate text-sm font-medium">
                      {i < inside ? who?.name : l('invite')}
                    </span>
                    <span className="w-full truncate text-xs text-dim">{role}</span>
                  </li>
                );
              })}
            </ul>
            <p
              className={`mt-4 flex min-h-11 items-center gap-2.5 rounded-lg px-3.5 font-medium transition-colors duration-500 ${full ? 'bg-lime text-ink' : 'bg-ink/60 text-dim'}`}
            >
              {full ? <Check size={19} aria-hidden /> : <span className="scan" aria-hidden />}
              {l(full ? 'full' : 'looking')}
            </p>
            <ul className="mt-4 grid h-46 content-end gap-3 overflow-hidden">
              {lines.slice(0, said).map((k, i) => (
                <Line key={game.id + k} who={CAST[i] ?? CAST[0]}>
                  {l(k)}
                </Line>
              ))}
              {/* Lugar das falas que ainda vêm, para o painel não ficar vazio. */}
              {lines.slice(said).map((k, i) => (
                <li key={k} aria-hidden className="flex items-center gap-3 opacity-60">
                  <span className="hex h-9 w-8.5 shrink-0 bg-raise" />
                  <span className="h-3 rounded-full bg-raise" style={{ width: `${String(62 - i * 13)}%` }} />
                </li>
              ))}
            </ul>
          </div>
        </Stage>
      </div>
    </section>
  );
}
const Line = ({
  who,
  children,
}: {
  who: { name: string; avatar: string | null; level: number };
  children: ReactNode;
}) => (
  <li className="msg-in flex gap-3">
    <Avatar user={who} size={34} />
    <div className="min-w-0 flex-1">
      <p className="text-sm leading-tight font-medium" style={{ color: tierForLevel(who.level).color }}>
        {who.name}
      </p>
      <div className="break-words text-text/90">{children}</div>
    </div>
  </li>
);

const CHANNELS = [
  { name: 'ch1', say: ['m11', 'm12', 'm13'] },
  { name: 'ch2', say: ['m21', 'm22', 'm23'] },
  { name: 'ch3', say: ['m31', 'm32', 'm33'] },
] as const;
function Talk() {
  const l = useL();
  const [open, setOpen] = useState(0);
  const [shown, setShown] = useState(() => (calm() ? 3 : 1));
  const [on, setOn] = useState(() => !calm());
  const [mine, setMine] = useState<string[]>([]);
  const [cheer, setCheer] = useState(0);
  // Reação escolhida em cada mensagem: tocar de novo tira, como no chat.
  const [marks, setMarks] = useState<Record<string, string>>({});
  const box = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLUListElement>(null);
  const channel = CHANNELS[open] ?? CHANNELS[0];
  const go = (i: number) => {
    setOpen(i);
    setShown(calm() ? 3 : 1);
    setMine([]);
    setCheer(0);
  };
  useBeat(box, on, 1700, () => {
    if (mine.length) {
      if (cheer < 3) setCheer(cheer + 1);
    } else if (shown < 6) setShown(shown + 1);
    else go((open + 1) % CHANNELS.length);
  });
  const cheered = cheer > 0;
  useEffect(() => {
    log.current?.scrollTo({ top: log.current.scrollHeight, behavior: calm() ? 'auto' : 'smooth' });
  }, [shown, mine, open, cheered]);
  return (
    <section
      id="talk"
      className="wrap grid items-center gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.5fr)] lg:gap-14"
    >
      <Copy title={l('talkTitle')} text={l('talkText')}>
        <Link to="/communities" className="btn-soft">
          {l('talkSee')}
        </Link>
      </Copy>
      <Stage title={l('crew')} on={on} onToggle={() => setOn(!on)} box={box}>
        <div className="grid sm:grid-cols-[11rem_minmax(0,1fr)]">
          <ul className="flex gap-1 overflow-x-auto border-line/70 p-2 max-sm:border-b sm:grid sm:content-start sm:border-r">
            {CHANNELS.map((c, i) => (
              <li key={c.name}>
                <button
                  type="button"
                  aria-pressed={i === open}
                  onClick={() => go(i)}
                  className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 text-left font-medium transition-colors duration-300 ${i === open ? 'bg-raise text-lime' : 'text-dim hover:text-text'}`}
                >
                  <span aria-hidden>#</span>
                  {l(c.name)}
                </button>
              </li>
            ))}
          </ul>
          <div className="min-w-0">
            <ul
              ref={log}
              tabIndex={0}
              aria-label={`# ${l(channel.name)}`}
              className="grid h-80 content-start gap-4 overflow-y-auto p-4"
            >
              {channel.say.slice(0, Math.min(3, shown)).map((k, i) => (
                <Line key={k} who={CAST[(i + open) % CAST.length] ?? CAST[0]}>
                  {l(k)}
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {REACTIONS.slice(0, 4).map((e) => {
                      const mineToo = marks[k] === e;
                      return (
                        <button
                          key={e}
                          type="button"
                          aria-label={e}
                          aria-pressed={mineToo}
                          onClick={() => setMarks({ ...marks, [k]: mineToo ? '' : e })}
                          className={`min-h-9 min-w-10 rounded-full border px-2 text-sm transition-[transform,border-color,background] duration-300 ease-glide active:scale-90 ${mineToo ? 'scale-110 border-lime bg-lime/15' : 'border-line bg-ink/40 hover:border-dim'}`}
                        >
                          {e}
                        </button>
                      );
                    })}
                  </div>
                </Line>
              ))}
              {mine.map((text, i) => (
                <Line key={i} who={{ name: l('you'), avatar: null, level: 3 }}>
                  {text}
                  {i === mine.length - 1 && (cheer > 0 || !on) && (
                    <p className="pop-in mt-1.5 w-fit rounded-full border border-line bg-ink/40 px-3 py-1 text-sm tabular-nums">
                      🔥 {on ? cheer : 3}
                    </p>
                  )}
                </Line>
              ))}
            </ul>
            <form
              className="flex gap-2 border-t border-line/70 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const f = e.currentTarget;
                const v = new FormData(f).get('demo');
                const text = typeof v === 'string' ? v.trim() : '';
                if (!text) return;
                setShown(3);
                setMine([...mine, text].slice(-5));
                setCheer(0);
                f.reset();
              }}
            >
              <input
                name="demo"
                className="field"
                maxLength={140}
                autoComplete="off"
                aria-label={l('write')}
                placeholder={l('write')}
              />
              <button className="btn-main px-3.5" aria-label={l('send')}>
                <SendHorizontal size={19} />
              </button>
            </form>
            <p role="status" className="min-h-9 px-4 pb-3 text-sm text-dim">
              {mine.length > 0 && l('only')}
            </p>
          </div>
        </div>
      </Stage>
    </section>
  );
}

const LENGTH = 96;
const clock = (s: number) => `${String(Math.floor(s / 60))}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** O "vídeo" é o próprio relógio desenhado: as duas telas mostram o mesmo ponto, então dá para conferir a olho. */
function Clip({ at, on }: { at: number; on: boolean }) {
  const turn = (at / 8) * Math.PI * 2;
  const [x, y] = [600 + Math.cos(turn) * 300, 330 + Math.sin(turn * 2) * 120];
  return (
    <div className="relative aspect-video overflow-hidden bg-ink">
      <Art id="arena" className="absolute inset-0 size-full" />
      <svg viewBox="0 0 1200 675" className="absolute inset-0 size-full" aria-hidden>
        <path
          d="M300 330C300 90 600 570 600 330S900 90 900 330 600 90 600 330 300 570 300 330Z"
          fill="none"
          stroke="#a4ee65"
          strokeWidth="4"
          strokeDasharray="4 18"
          strokeLinecap="round"
          opacity=".5"
        />
        <g className="clip-ball" style={{ transform: `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)` }}>
          <circle r="62" fill="#a4ee65" opacity=".18" />
          <path d="M0-40L36-20V20L0 40-36 20V-20Z" fill="#e9efe7" />
          <path d="M0-20L18-10V10L0 20-18 10V-10Z" fill="#23ad27" />
        </g>
      </svg>
      {!on && (
        <span className="pop-in absolute inset-0 grid place-items-center bg-ink/45">
          <span className="grid size-16 place-items-center rounded-full bg-ink/80">
            <Pause size={28} aria-hidden />
          </span>
        </span>
      )}
    </div>
  );
}
function Together() {
  const l = useL();
  const [at, setAt] = useState(18);
  const [on, setOn] = useState(() => !calm());
  const box = useRef<HTMLDivElement>(null);
  useBeat(box, on, 250, () => setAt((s) => (s + 0.25) % LENGTH));
  return (
    <section id="watch" className="wrap">
      <Copy title={l('watchTitle')} text={l('watchText')} wide />
      <div
        ref={box}
        className="mt-8 grid items-end gap-5 md:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:gap-8"
      >
        <div className="panel overflow-hidden">
          <p className="flex justify-between gap-3 px-4 py-3 font-medium">
            {l('yours')}
            <span className="text-sm font-normal text-dim">{l('demo')}</span>
          </p>
          <Clip at={at} on={on} />
          <div className="flex items-center gap-3 p-3">
            <button
              type="button"
              className="btn-main size-11 shrink-0 px-0"
              aria-label={l(on ? 'pauseV' : 'playV')}
              onClick={() => setOn(!on)}
            >
              {on ? <Pause size={20} /> : <Play size={20} />}
            </button>
            <input
              type="range"
              min={0}
              max={LENGTH - 1}
              value={Math.floor(at)}
              aria-label={l('seek')}
              aria-valuetext={clock(at)}
              onChange={(e) => setAt(Number(e.target.value))}
              className="h-11 min-w-0 flex-1 accent-lime"
            />
            <span className="w-11 text-right text-sm tabular-nums">{clock(at)}</span>
          </div>
        </div>
        <div>
          <div className="panel overflow-hidden max-md:ml-auto max-md:w-3/5">
            <p className="flex items-center gap-2.5 px-3 py-2.5 text-sm font-medium">
              <Avatar user={CAST[0]} size={26} />
              {l('theirs')}
            </p>
            <Clip at={at} on={on} />
            <div className="flex items-center gap-3 px-3 py-3">
              <span className="h-1.5 flex-1 overflow-hidden rounded-full bg-ink">
                <span
                  className="block h-full rounded-full bg-lime"
                  style={{ width: `${String((at / LENGTH) * 100)}%` }}
                />
              </span>
              <span className="text-sm tabular-nums">{clock(at)}</span>
            </div>
          </div>
          <p
            className={`mt-4 flex items-center gap-2.5 font-medium max-md:justify-end ${on ? 'text-lime' : 'text-gold'}`}
          >
            {on ? <Check size={19} aria-hidden /> : <Pause size={19} aria-hidden />}
            {l(on ? 'inSync' : 'held')}
          </p>
        </div>
      </div>
    </section>
  );
}

const DEEDS = ['lfg_completed', 'topic_created', 'event_joined', 'community_joined'] as const;
const FROM = 905;
function Climb() {
  const l = useL();
  const t = useT();
  const words = useAchievementText();
  const { num } = useDates();
  const [xp, setXp] = useState(FROM);
  const [last, setLast] = useState<{ n: number; id: number } | null>(null);
  const [on, setOn] = useState(() => !calm());
  const [turn, setTurn] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const level = levelForXp(xp);
  const [from, to] = [xpForLevel(level), xpForLevel(level + 1)];
  const tier = tierForLevel(level);
  const up = level > levelForXp(FROM);
  const earn = (k: (typeof DEEDS)[number]) => {
    const n = XP_RULES[k].xp;
    // Perto do nível 7 a demonstração recomeça.
    setXp(xp + n >= xpForLevel(7) ? FROM : xp + n);
    setLast({ n, id: (last?.id ?? 0) + 1 });
  };
  useBeat(box, on, 1900, () => {
    earn(DEEDS[turn % DEEDS.length] ?? 'lfg_completed');
    setTurn(turn + 1);
  });
  return (
    <section
      id="level"
      className="wrap grid items-center gap-8 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-14"
    >
      <Stage title={t('myProgress')} on={on} onToggle={() => setOn(!on)} box={box} className="max-lg:order-2">
        <div className="p-5 sm:p-7">
          <div className="flex items-center gap-5">
            <span
              key={level}
              className="hex pop-in grid h-26 w-24 shrink-0 place-items-center font-display text-4xl font-bold text-ink"
              style={{ background: tier.color }}
            >
              {level}
            </span>
            <div className="min-w-0 flex-1">
              <p className="font-display text-2xl font-semibold" style={{ color: tier.color }}>
                {t(`t_${tier.id}`)}
              </p>
              <p className="relative mt-1 text-dim tabular-nums">
                {num(xp)} / {num(to)} XP
                {last && (
                  <span key={last.id} aria-hidden className="gain ml-3 font-semibold text-lime">
                    +{last.n}
                  </span>
                )}
              </p>
              <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-ink">
                <div
                  className="h-full rounded-full transition-[width] duration-700 ease-glide"
                  style={{ width: `${String(((xp - from) / (to - from)) * 100)}%`, background: tier.color }}
                />
              </div>
            </div>
          </div>
          <ul className="mt-6 grid gap-2 sm:grid-cols-2">
            {DEEDS.map((k) => (
              <li key={k}>
                <button
                  type="button"
                  className="btn-soft h-full w-full justify-between py-2 text-left leading-snug"
                  onClick={() => earn(k)}
                >
                  <span className="min-w-0">{t(`x_${k}` as Key)}</span>
                  <span className="whitespace-nowrap text-lime">+{XP_RULES[k].xp} XP</span>
                </button>
              </li>
            ))}
          </ul>
          <ul className="mt-6 flex flex-wrap gap-x-5 gap-y-3 border-t border-line/70 pt-5">
            {(
              [
                ['first_step', 'common', true],
                ['team_finder', 'rare', true],
                ['talker', 'rare', up],
                ['veteran', 'epic', level > 5],
              ] as const
            ).map(([id, rarity, got]) => (
              <li key={id} className="grid w-20 justify-items-center gap-1.5 text-center text-xs text-dim">
                <span key={String(got)} className={got ? 'pop-in' : ''}>
                  <Badge id={id} rarity={rarity} locked={!got} size={50} />
                </span>
                {words(id)[0]}
              </li>
            ))}
          </ul>
        </div>
      </Stage>
      <Copy title={l('levelTitle')} text={l('levelText')} />
    </section>
  );
}

function GameWall() {
  const l = useL();
  const t = useT();
  const [text, setText] = useState('');
  const found = useGameSearch(text);
  return (
    <section id="games" className="wrap">
      <div className="grid items-end gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Copy title={l('gamesTitle')} text={l('gamesText')} />
        <input
          type="search"
          className="field min-h-13 text-lg"
          aria-label={t('searchGames')}
          placeholder={t('searchGames')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
      </div>
      {/* Altura reservada: a página não pula enquanto a pessoa digita. */}
      <ul className="mt-8 grid min-h-72 grid-cols-2 content-start gap-3 max-sm:[&>:nth-child(n+7)]:hidden sm:grid-cols-4 lg:grid-cols-6 lg:gap-4">
        {found.slice(0, 12).map((g) => (
          <GameTile key={g.id} g={g} />
        ))}
        {!found.length && <li className="col-span-full py-10 text-dim">{t('searchNone')}</li>}
      </ul>
      <Link to="/games" className="btn-soft mt-6">
        {l('gamesAll')}
      </Link>
    </section>
  );
}

/** O que há de verdade no Lobby agora. Sem nada para mostrar, a parte não aparece. */
function Live() {
  const l = useL();
  const t = useT();
  const { data } = useApi<{
    beta: boolean;
    topics: TopicCard[];
    communities: CommunityCard[];
    events: EventCard[];
  }>('/api/home');
  if (!data || !(data.topics.length + data.communities.length + data.events.length)) return null;
  return (
    <section className="wrap">
      <Copy title={l('liveTitle')} text={data.beta ? l('liveBeta') : undefined} />
      <div className="mt-7 grid items-start gap-6 lg:grid-cols-2">
        {data.topics.length > 0 && (
          <div className="min-w-0">
            <ul className="panel divide-y divide-line/70 overflow-hidden">
              {data.topics.slice(0, 4).map((x) => (
                <TopicRow key={x.id} t={x} />
              ))}
            </ul>
            <Link to="/discussions" className="btn-ghost mt-2">
              {t('discussions')}
            </Link>
          </div>
        )}
        {data.communities.length > 0 && (
          <div className="grid min-w-0 gap-4 sm:grid-cols-2">
            {data.communities.slice(0, 4).map((c) => (
              <CommunityTile key={c.id} c={c} />
            ))}
          </div>
        )}
        {data.events.length > 0 && (
          <ul className="panel min-w-0 divide-y divide-line/70 overflow-hidden">
            {data.events.slice(0, 4).map((e) => (
              <EventRow key={e.id} e={e} />
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const Copy = ({
  title,
  text,
  wide,
  children,
}: {
  title: string;
  text?: string;
  wide?: boolean;
  children?: ReactNode;
}) => (
  <div className={wide ? 'grid gap-x-14 gap-y-4 lg:grid-cols-2' : ''}>
    <h2 className="text-3xl leading-[1.1] font-bold sm:text-4xl xl:text-5xl">{title}</h2>
    {text && <p className={`max-w-[58ch] text-lg text-dim ${wide ? '' : 'mt-4'}`}>{text}</p>}
    {children && <div className="mt-6">{children}</div>}
  </div>
);

export function Landing() {
  const l = useL();
  const t = useT();
  const nav = [
    ['#play', l('navPlay')],
    ['#talk', l('navTalk')],
    ['#watch', l('navWatch')],
    ['#level', l('navLevel')],
    ['#games', l('navGames')],
  ] as const;
  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line/60 bg-ink/85 backdrop-blur-lg">
        <div className="wrap flex h-16 items-center gap-2">
          <Logo />
          <nav aria-label="Lobby" className="ml-6 flex gap-1 max-lg:hidden">
            {nav.map(([to, name]) => (
              <a key={to} href={to} className="btn-ghost px-3">
                {name}
              </a>
            ))}
          </nav>
          <div className="ml-auto flex min-w-0 items-center gap-1 sm:gap-2">
            <Language me={null} />
            <SignIn className="min-w-0 max-sm:px-3 max-sm:leading-tight sm:whitespace-nowrap" />
          </div>
        </div>
      </header>
      <main id="main" tabIndex={-1} className="outline-none">
        <Hero />
        <div className="grid gap-24 py-20 *:min-w-0 sm:gap-32 sm:py-28">
          <Talk />
          <Together />
          <Climb />
          <GameWall />
          <section className="wrap">
            <Copy title={l('moreTitle')} />
            <dl className="mt-8 grid gap-x-10 gap-y-7 border-t border-line pt-8 sm:grid-cols-2 xl:grid-cols-4">
              {(['more1', 'more2', 'more3', 'more4'] as const).map((k) => {
                const [name, about] = l(k).split('|');
                return (
                  <div key={k}>
                    <dt className="font-display text-xl font-semibold">{name}</dt>
                    <dd className="mt-2 text-dim">{about}</dd>
                  </div>
                );
              })}
            </dl>
          </section>
          <Live />
          <section className="wrap grid gap-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.6fr)] lg:gap-14">
            <Copy title={l('faqTitle')} />
            <div className="divide-y divide-line border-y border-line">
              {(['q1', 'q2', 'q3', 'q4'] as const).map((k) => {
                const [ask, answer] = l(k).split('|');
                return (
                  <details key={k} className="faq group">
                    <summary className="flex min-h-16 cursor-pointer items-center justify-between gap-4 py-3 text-lg font-medium">
                      {ask}
                      <Plus
                        size={20}
                        aria-hidden
                        className="shrink-0 text-lime transition-transform duration-300 group-open:rotate-45"
                      />
                    </summary>
                    <p className="max-w-[62ch] pb-5 text-dim">{answer}</p>
                  </details>
                );
              })}
            </div>
          </section>
        </div>
        <section className="relative isolate overflow-hidden border-t border-line/60">
          <Art id="arena" className="scene -z-20" />
          <div className="veil-side -z-10" />
          <div className="wrap py-20 sm:py-28">
            <h2 className="text-4xl font-bold sm:text-6xl">{l('endTitle')}</h2>
            <SignIn label={l('join')} className="mt-8 min-h-13 px-7 text-lg" />
          </div>
        </section>
      </main>
      <footer className="border-t border-line/60">
        <div className="wrap flex flex-wrap items-center gap-x-6 gap-y-1 py-6 text-dim">
          {(
            [
              ['/play', 'play'],
              ['/communities', 'communities'],
              ['/discussions', 'discussions'],
              ['/watch', 'watchTogether'],
              ['/events', 'events'],
              ['/games', 'games'],
              ['/rules', 'rulesNav'],
            ] as const
          ).map(([to, k]) => (
            <Link key={to} to={to} className="inline-flex min-h-11 items-center hover:text-text">
              {t(k)}
            </Link>
          ))}
          <CookieButton className="inline-flex min-h-11 items-center hover:text-text" />
          <p className="w-full text-sm">{l('marks')}</p>
        </div>
      </footer>
    </>
  );
}
