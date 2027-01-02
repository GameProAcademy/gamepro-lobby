import {
  drawAvatar,
  levelForXp,
  lookOf,
  MEDALS,
  REPORT_REASONS,
  tierForLevel,
  xpForLevel,
} from '@lobby/shared';
import { Flag, LoaderCircle, X } from 'lucide-react';
import {
  createContext,
  use,
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
import { Link, NavLink } from 'react-router';
import { api, ApiFailure, signIn, useApi, useGames, type Card } from './api';
import { Art } from './art';
import { withEmotes } from './emotes';
import { Dot, useOnline } from './online';
import { hasKey, LocaleContext, useDates, useT, type Key } from './i18n';

// ───────── Avisos curtos
type Toast = { id: number; text: string; bad?: boolean };
export const ToastContext = createContext<(text: string, bad?: boolean) => void>(() => {});
export function Toasts({ children }: { children: ReactNode }) {
  const [list, setList] = useState<Toast[]>([]);
  const add = (text: string, bad?: boolean) => {
    const id = Date.now() + Math.random();
    setList((l) => [...l.slice(-2), { id, text, ...(bad ? { bad } : {}) }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), 5000);
  };
  return (
    <ToastContext value={add}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-4 bottom-24 z-50 grid justify-items-center gap-2 lg:bottom-8"
      >
        {list.map((t) => (
          <p
            key={t.id}
            className={`panel rise px-4 py-3 shadow-xl shadow-black/50 ${t.bad ? 'border-danger/50 text-danger' : ''}`}
          >
            {t.text}
          </p>
        ))}
      </div>
    </ToastContext>
  );
}
/** Executa uma ação e traduz o erro do servidor para a pessoa. */
export function useAct() {
  const toast = use(ToastContext);
  const t = useT();
  return async (fn: () => Promise<unknown>, done?: Key): Promise<boolean> => {
    try {
      await fn();
      if (done) toast(t(done));
      return true;
    } catch (e) {
      const key = `err_${e instanceof ApiFailure ? e.code : 'generic'}`;
      toast(t(hasKey(key) ? key : 'err_generic'), true);
      return false;
    }
  };
}

// ───────── Identidade: hexágono com a cor da faixa e o anel de progresso
const portraits = new Map<string, string>();
/** Sem foto, a pessoa ganha um avatar desenhado, sempre o mesmo. */
function portrait(seed: string) {
  let src = portraits.get(seed);
  if (!src) portraits.set(seed, (src = `data:image/svg+xml,${encodeURIComponent(drawAvatar(lookOf(seed)))}`));
  return src;
}
/** Medalha com fita. O miolo muda com a medalha, para não depender só da cor. */
export function Medal({ n, size = 20 }: { n: number; size?: number }) {
  const t = useT();
  const m = MEDALS[n - 1];
  if (!m) return null;
  const star = (x: number, y: number, r: number) =>
    Array.from({ length: 10 }, (_, i) => {
      const a = (Math.PI / 5) * i - Math.PI / 2;
      const d = i % 2 ? r * 0.45 : r;
      return `${(x + d * Math.cos(a)).toFixed(1)},${(y + d * Math.sin(a)).toFixed(1)}`;
    }).join(' ');
  const label = `${t('medal')}: ${t(`m_${m.id}`)}`;
  return (
    <svg viewBox="0 0 24 28" width={size} height={(size * 28) / 24} role="img" aria-label={label}>
      <title>{label}</title>
      <path d="M6 1h5l2 9H9zM18 1h-5l-2 9h4z" fill={m.shade} />
      <circle cx="12" cy="17.5" r="9.6" fill="var(--color-ink)" />
      <circle cx="12" cy="17.5" r="8.6" fill={m.color} />
      <circle cx="12" cy="17.5" r="6.8" fill="none" stroke={m.shade} strokeWidth="1" />
      {n === 4 ? (
        <path d="M8.6 14.2h6.8l2 2.6L12 22.6l-5.4-5.8z" fill={m.shade} />
      ) : (
        (n === 1
          ? [[12, 17.7, 4.6]]
          : n === 2
            ? [
                [9.2, 17.6, 3],
                [14.8, 17.6, 3],
              ]
            : [
                [12, 14.6, 2.7],
                [9, 19.4, 2.7],
                [15, 19.4, 2.7],
              ]
        ).map(([x = 0, y = 0, r = 0]) => <polygon key={`${x}${y}`} points={star(x, y, r)} fill={m.shade} />)
      )}
    </svg>
  );
}
/** Medalha de quem assina o Passe GamePro: hexágono com coroa, diferente das medalhas de conquista até no contorno. */
export function PassMedal({ size = 20 }: { size?: number }) {
  const label = useT()('passMedal');
  return (
    <svg viewBox="0 0 28 30" width={size} height={(size * 30) / 28} role="img" aria-label={label}>
      <title>{label}</title>
      <path d="M14 1l12 7v14l-12 7-12-7V8z" fill="#ffd166" stroke="var(--color-ink)" strokeWidth="2" />
      <path d="M14 5l8.6 5v10L14 25l-8.6-5V10z" fill="#1c2a14" stroke="#a4ee65" strokeWidth="1.5" />
      <path d="M8.5 11.5l3 2.5L14 9.5l2.5 4.5 3-2.5-1 7.5h-9z" fill="#a4ee65" />
    </svg>
  );
}
/** Todas as medalhas ganhas, da primeira à mais alta. */
export function Medals({ n, size = 22 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-1 align-middle">
      {MEDALS.slice(0, n).map((m, i) => (
        <Medal key={m.id} n={i + 1} size={size} />
      ))}
    </span>
  );
}
export function Avatar({
  user,
  size = 40,
  presence,
}: {
  user: Pick<Card, 'name' | 'avatar' | 'level'> & { id?: string; medal?: number; pass?: boolean };
  size?: number;
  /** Status já conhecido pela tela (amigo de perfil privado); nulo não mostra nada. */
  presence?: string | null | undefined;
}) {
  const known = useOnline(user.id);
  const status = presence === undefined ? known : presence;
  const dot = Math.round(Math.max(9, Math.min(20, size * 0.24)));
  const tier = tierForLevel(user.level);
  const face = user.avatar ?? portrait(user.id ?? user.name);
  // Foto trocada ou fora do ar: o desenho aparece no lugar da imagem quebrada.
  const [broken, setBroken] = useState('');
  return (
    <span className="relative block w-fit shrink-0">
      <span
        className="hex grid place-items-center"
        style={{ width: size, height: size * 1.08, background: tier.color }}
        aria-hidden
      >
        <span
          className="hex grid place-items-center overflow-hidden bg-raise"
          style={{ width: size - 4, height: (size - 4) * 1.08 }}
        >
          <img
            src={broken === face ? portrait(user.id ?? user.name) : face}
            alt=""
            className="size-full object-cover"
            loading="lazy"
            onError={() => setBroken(face)}
          />
        </span>
      </span>
      {/* Do lado oposto ao da medalha. */}
      {status && (
        <Dot presence={status} size={dot} className="absolute bottom-[14%] -left-[3%] ring-2 ring-panel" />
      )}
      {user.pass && (
        <span className="absolute -top-1 -right-1.5">
          <PassMedal size={Math.round(Math.max(14, Math.min(32, size * 0.36)))} />
        </span>
      )}
      {!!user.medal && (
        <span className="absolute -right-1.5 -bottom-1">
          <Medal n={user.medal} size={Math.round(Math.max(15, Math.min(34, size * 0.4)))} />
        </span>
      )}
    </span>
  );
}
export function Person({
  user,
  size = 32,
  sub,
  presence,
}: {
  user: Card;
  size?: number;
  sub?: ReactNode;
  presence?: string;
}) {
  return (
    <Link to={`/u/${user.handle}`} className="group flex min-w-0 items-center gap-2.5">
      <Avatar user={user} size={size} presence={presence} />
      <span className="min-w-0">
        <span className="block truncate font-medium group-hover:text-lime">{user.name}</span>
        {sub !== undefined && <span className="block truncate text-sm text-dim">{sub}</span>}
      </span>
    </Link>
  );
}
export function XpBar({ xp }: { xp: number }) {
  const t = useT();
  const { num } = useDates();
  const level = levelForXp(xp);
  const [from, to] = [xpForLevel(level), xpForLevel(level + 1)];
  const tier = tierForLevel(level);
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between gap-3 text-sm">
        <span style={{ color: tier.color }} className="font-medium">
          {t(`t_${tier.id}`)}, {t('level').toLowerCase()} {level}
        </span>
        <span className="text-dim tabular-nums">
          {num(xp)} / {num(to)} XP
        </span>
      </div>
      <div
        role="progressbar"
        aria-valuemin={from}
        aria-valuemax={to}
        aria-valuenow={xp}
        aria-label={`${num(to - xp)} ${t('xpToNext')}`}
        className="h-2 overflow-hidden rounded-full bg-ink"
      >
        <div
          className="h-full rounded-full transition-[width] duration-1000 ease-glide"
          style={{
            width: `${((xp - from) / (to - from)) * 100}%`,
            background: `linear-gradient(90deg, var(--color-moss), ${tier.color})`,
          }}
        />
      </div>
    </div>
  );
}
export function useGame(id: string | null) {
  return useGames().find((g) => g.id === id);
}
export function GameTag({ id }: { id: string | null }) {
  const g = useGame(id);
  return g ? (
    <span className="text-sm font-medium" style={{ color: g.accent }}>
      {g.name}
    </span>
  ) : null;
}
export function spine(accent: string | undefined) {
  return { '--game': accent ?? 'var(--color-line)' } as React.CSSProperties;
}

// ───────── Estados
export const Loading = ({ rows = 4 }: { rows?: number }) => (
  <div className="grid gap-3" aria-busy="true">
    {Array.from({ length: rows }, (_, i) => (
      <div key={i} className="skeleton h-20" style={{ animationDelay: `${i * 0.15}s` }} />
    ))}
  </div>
);
export function Empty({ text, children }: { text: string; children?: ReactNode }) {
  return (
    <div className="grid content-center justify-items-center gap-4 rounded-xl border border-dashed border-line px-6 py-12 text-center text-dim">
      <p className="max-w-md">{text}</p>
      {children}
    </div>
  );
}
/** Carregando, erro (com nova tentativa) e conteúdo, sempre iguais em todas as telas. */
export function Load<T>({
  q,
  children,
  rows,
}: {
  q: { data: T | undefined; error: unknown; refetch: () => unknown };
  children: (d: T) => ReactNode;
  rows?: number;
}) {
  const t = useT();
  if (q.data) return children(q.data);
  if (!q.error) return <Loading {...(rows ? { rows } : {})} />;
  if (q.error instanceof ApiFailure && q.error.status === 401)
    return (
      <Empty text={t('needSignIn')}>
        <SignIn />
      </Empty>
    );
  const gone = q.error instanceof ApiFailure && [403, 404].includes(q.error.status);
  return (
    <Empty text={t(gone ? 'notFound' : 'loadError')}>
      {!gone && (
        <button className="btn-soft" onClick={() => void q.refetch()}>
          {t('retry')}
        </button>
      )}
    </Empty>
  );
}
export function Tabs<K extends Key>({
  list,
  value,
  onChange,
  children,
}: {
  list: readonly K[];
  value: K;
  onChange: (k: K) => void;
  children?: ReactNode;
}) {
  const t = useT();
  return (
    <div className="mb-4 flex flex-wrap items-center gap-1 border-b border-line/70">
      {/* Só as abas são da lista; busca e botões ao lado não. Setas andam entre elas. */}
      <div
        role="tablist"
        className="flex max-w-full overflow-x-auto [scrollbar-width:none]"
        onKeyDown={(e) => {
          const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
          const tabs = [...e.currentTarget.children] as HTMLElement[];
          const next =
            step && tabs[(tabs.indexOf(e.target as HTMLElement) + step + tabs.length) % tabs.length];
          if (next) next.focus();
        }}
      >
        {list.map((k) => (
          <button
            key={k}
            role="tab"
            aria-selected={value === k}
            onClick={() => onChange(k)}
            className={`min-h-11 shrink-0 border-b-2 px-3 font-medium whitespace-nowrap transition-colors duration-300 ${value === k ? 'border-lime text-text' : 'border-transparent text-dim hover:text-text'}`}
          >
            {t(k)}
          </button>
        ))}
      </div>
      {children}
    </div>
  );
}
/** Partes de uma mesma área, cada uma com o próprio endereço. */
export function Areas({ label, list }: { label: string; list: { to: string; key: Key; count?: number }[] }) {
  const t = useT();
  return (
    <nav aria-label={label} className="mb-6 flex gap-1 overflow-x-auto border-b border-line/70">
      {list.map((a) => (
        <NavLink
          key={a.to}
          to={a.to}
          end
          className={({ isActive }) =>
            `flex min-h-11 shrink-0 items-center gap-2 border-b-2 px-3 font-medium whitespace-nowrap transition-colors duration-300 ${isActive ? 'border-lime text-text' : 'border-transparent text-dim hover:text-text'}`
          }
        >
          {t(a.key)}
          {!!a.count && <span className="count">{a.count}</span>}
        </NavLink>
      ))}
    </nav>
  );
}
/** Abertura de uma área: cenário, título e o que dá para fazer ali. */
export function Banner({
  art = 'arena',
  accent,
  title,
  text,
  children,
}: {
  art?: string;
  accent?: string;
  title: string;
  text?: string;
  children?: ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} · GamePro Lobby`;
  }, [title]);
  return (
    <header className="relative isolate mb-6 overflow-hidden rounded-2xl border border-line">
      <Art id={art} {...(accent ? { accent } : {})} className="scene -z-10" />
      <div className="veil-side -z-10" />
      <div className="grid gap-4 p-5 sm:p-8 lg:min-h-52 lg:content-end">
        <div className="max-w-[62ch]">
          <h1 className="text-3xl sm:text-4xl">{title}</h1>
          {text && <p className="mt-2 text-lg text-text/80">{text}</p>}
        </div>
        {children && <div className="flex flex-wrap items-center gap-3">{children}</div>}
      </div>
    </header>
  );
}
/** Título de seção com caminho para ver tudo. */
export function Head({ title, to, more }: { title: string; to?: string; more?: string }) {
  const t = useT();
  return (
    <div className="mb-3 flex items-baseline justify-between gap-4">
      <h2 className="text-xl">{title}</h2>
      {to && (
        <Link to={to} className="shrink-0 text-sm text-dim hover:text-lime">
          {more ?? t('seeAll')}
          <span className="sr-only">: {title}</span>
        </Link>
      )}
    </div>
  );
}
export interface AuditRow {
  id: number;
  action: string;
  actor: string | null;
  target?: string | null;
  reason: string | null;
  created_at: string;
}
export function AuditList({ events }: { events: AuditRow[] }) {
  const t = useT();
  const { ago } = useDates();
  if (!events.length) return <Empty text={t('noAudit')} />;
  return (
    <ul className="panel divide-y divide-line/70">
      {events.map((e) => {
        const key = `a_${e.action.replace('.', '_')}`;
        return (
          <li key={e.id} className="flex flex-wrap gap-x-4 px-4 py-2.5">
            <span className="font-medium">{hasKey(key) ? t(key) : e.action}</span>
            <span className="text-dim">
              @{e.actor ?? '–'}
              {e.target && `, @${e.target}`}
            </span>
            <span className="min-w-0 break-words text-dim">{e.reason}</span>
            <span className="ml-auto text-sm text-dim">{ago(e.created_at)}</span>
          </li>
        );
      })}
    </ul>
  );
}
export function PageHead({ title, children }: { title: string; children?: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · GamePro Lobby`;
  }, [title]);
  return (
    <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
      <h1 className="text-3xl">{title}</h1>
      {children}
    </header>
  );
}

// ───────── Janela: <dialog> nativo prende o foco e fecha no Esc
export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  const t = useT();
  useEffect(() => {
    ref.current?.showModal();
    // Sem isto o foco cai no X, e a barra de espaço fecharia a janela de quem começa a digitar.
    ref.current
      ?.querySelector<HTMLElement>('form :is(input:not([type=file], [type=hidden]), textarea, select)')
      ?.focus();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      // Uma janela aberta por cima desta também avisa aqui quando fecha.
      onClose={(e) => e.target === ref.current && onClose()}
      onClick={(e) => e.target === ref.current && ref.current?.close()}
      className="m-auto max-h-[92dvh] w-[min(36rem,calc(100vw-1.5rem))] overflow-y-auto rounded-2xl border border-line bg-panel p-0 text-text shadow-2xl shadow-black backdrop:bg-black/70 backdrop:backdrop-blur-sm max-sm:mb-0 max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none"
    >
      <div className="rise p-5 sm:p-6">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 id={id} className="text-xl">
            {title}
          </h2>
          <button className="icon-btn -mr-2" aria-label={t('close')} onClick={() => ref.current?.close()}>
            <X size={20} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="label">{label}</span>
      {children}
    </label>
  );
}
export function Form({
  onSubmit,
  action,
  wait,
  children,
}: {
  onSubmit: (f: FormData) => Promise<unknown>;
  action: string;
  /** Há imagem subindo: enviar agora publicaria sem ela, sem avisar. */
  wait?: boolean;
  children: ReactNode;
}) {
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setBusy(true);
    await onSubmit(new FormData(e.currentTarget));
    setBusy(false);
  };
  return (
    <form onSubmit={(e) => void submit(e)} className="grid gap-4">
      {children}
      <button className="btn-main justify-self-end" disabled={busy || wait}>
        {(busy || wait) && <LoaderCircle size={18} className="animate-spin" />}
        {action}
      </button>
    </form>
  );
}
export function Toggle({
  label,
  on,
  set,
  name,
  disabled,
}: {
  label: string;
  on: boolean;
  set?: (v: boolean) => void;
  name?: string;
  disabled?: boolean;
}) {
  return (
    <label className="relative flex min-h-12 cursor-pointer items-center justify-between gap-4 px-4 py-2">
      {label}
      <input
        type="checkbox"
        role="switch"
        name={name}
        disabled={disabled}
        className="peer sr-only"
        {...(set ? { checked: on, onChange: (e) => set(e.target.checked) } : { defaultChecked: on })}
      />
      <span
        aria-hidden
        className="relative h-6 w-11 shrink-0 rounded-full bg-raise transition-colors duration-500 peer-checked:bg-lime peer-focus-visible:outline-2 peer-focus-visible:outline-lime after:absolute after:top-1 after:left-1 after:size-4 after:rounded-full after:bg-dim after:transition-transform after:duration-500 after:ease-glide peer-checked:after:translate-x-5 peer-checked:after:bg-ink"
      />
    </label>
  );
}

export const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === 'string' ? v.trim() : '';
};
export const orNull = (f: FormData, k: string) => str(f, k) || null;
export function Confirm({
  title,
  text,
  action,
  reason,
  onClose,
  onOk,
}: {
  title: string;
  text: string;
  action: string;
  reason?: boolean;
  onClose: () => void;
  onOk: (reason: string) => Promise<unknown>;
}) {
  return (
    <Modal title={title} onClose={onClose}>
      <Form
        action={action}
        onSubmit={async (f) => {
          await onOk(str(f, 'reason'));
          onClose();
        }}
      >
        {reason ? (
          <Field label={text}>
            <input name="reason" className="field" required minLength={3} maxLength={300} autoFocus />
          </Field>
        ) : (
          <p className="text-dim">{text}</p>
        )}
      </Form>
    </Modal>
  );
}
export function Report({ type, id }: { type: string; id: string | number }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const act = useAct();
  return (
    <>
      <button className="icon-btn" aria-label={t('report')} title={t('report')} onClick={() => setOpen(true)}>
        <Flag size={17} />
      </button>
      {open && (
        <Modal title={t('report')} onClose={() => setOpen(false)}>
          <Form
            action={t('report')}
            onSubmit={async (f) => {
              if (
                await act(
                  () =>
                    api('/api/reports', 'POST', {
                      targetType: type,
                      targetId: String(id),
                      reason: str(f, 'reason'),
                      details: str(f, 'details'),
                    }),
                  'reported',
                )
              )
                setOpen(false);
            }}
          >
            <Field label={t('reason')}>
              <select name="reason" className="field">
                {REPORT_REASONS.map((r) => (
                  <option key={r} value={r}>
                    {t(`r_${r}`)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label={t('description')}>
              <textarea name="details" className="field" rows={3} maxLength={1000} />
            </Field>
          </Form>
        </Modal>
      )}
    </>
  );
}
/** Texto do usuário: só parágrafos, links http(s), @menções e, onde o servidor confere o nível, emojis de pacote. Nada de HTML. */
/** Texto de gente: pode ser traduzido pelo navegador. A `key` refaz o trecho inteiro se ele mudar depois de traduzido. */
export function Prose({ text, emotes }: { text: string; emotes?: boolean }) {
  return (
    <div key={text} translate="yes" className="max-w-[72ch] leading-relaxed break-words whitespace-pre-wrap">
      {emotes ? withEmotes(text, links) : links(text)}
    </div>
  );
}
const links = (text: string, key = '') =>
  text.split(/(https?:\/\/[^\s<>"]+|(?<=^|\s)@[a-z0-9_]{3,24})/g).map((p, n) => {
    const i = `${key}${n}`;
    return p.startsWith('@') ? (
      <Link key={i} to={`/u/${p.slice(1)}`} className="font-medium text-lime hover:underline">
        {p}
      </Link>
    ) : /^https?:\/\//.test(p) ? (
      <a
        key={i}
        href={p}
        target="_blank"
        rel="noopener noreferrer nofollow ugc"
        className="text-lime underline decoration-lime/40 hover:decoration-lime"
      >
        {p}
      </a>
    ) : (
      p
    );
  });

/** Login. Fica guardado o lugar, sem aparecer, até sabermos se a pessoa já entrou: nunca pisca para quem entrou. */
export function SignIn({ className = '', label }: { className?: string; label?: string }) {
  const t = useT();
  const { locale } = use(LocaleContext);
  const { isPending } = useApi('/api/me');
  return (
    <button
      className={`btn-main ${className} ${isPending ? 'invisible' : ''}`}
      onClick={() => signIn(locale)}
    >
      {label ?? t('signIn')}
    </button>
  );
}
