import { HumanCheck } from './human';
import { turnOff, useKeepPush } from './push';
import { LOCALES, type Locale } from '@lobby/shared';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  Castle,
  Download,
  House,
  LayoutGrid,
  LogOut,
  Menu,
  Search as SearchIcon,
  MessagesSquare,
  Medal,
  MonitorPlay,
  Settings,
  ScrollText,
  ShieldCheck,
  Swords,
  Trophy,
  Bot,
  UserRound,
  Users,
} from 'lucide-react';
import { lazy, StrictMode, Suspense, useEffect, useState, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import {
  BrowserRouter,
  Link,
  Navigate,
  NavLink,
  Outlet,
  Route,
  Routes,
  useLocation,
  useNavigate,
  useParams,
} from 'react-router';
import { api, openSocket, queryClient, useApi, useMe, type Me } from './api';
import { Logo } from './brand';
import { Celebrations } from './celebrate';
import { CookieNotice } from './cookie-notice';
import { setOnline } from './online';
import { OwnLanguageNote } from './own-language';
import { initialLocale, LocaleContext, useDates, useT, type Key } from './i18n';
import { openGameProApp, useGameProApp } from './gameproApp';
import { Language } from './language';
import './styles.css';
import { SignIn, Avatar, Loading, Modal, Toasts, useAct } from './ui';

const forum = () => import('./pages/forum');
const community = () => import('./pages/community');
const people = () => import('./pages/people');
const play = () => import('./pages/play');
const together = () => import('./pages/together');
const games = () => import('./pages/games');
const watch = () => import('./pages/watch');
const Home = lazy(() => import('./pages/home').then((m) => ({ default: m.Home })));
const landing = () => import('./pages/landing');
const Landing = lazy(() => landing().then((m) => ({ default: m.Landing })));
const Forum = lazy(() => forum().then((m) => ({ default: m.Forum })));
const Topic = lazy(() => forum().then((m) => ({ default: m.Topic })));
const Communities = lazy(() => community().then((m) => ({ default: m.Communities })));
const Community = lazy(() => community().then((m) => ({ default: m.Community })));
const Invite = lazy(() => community().then((m) => ({ default: m.Invite })));
const ChatHub = lazy(() => import('./pages/chat').then((m) => ({ default: m.ChatHub })));
const Profile = lazy(() => people().then((m) => ({ default: m.Profile })));
const Friends = lazy(() => people().then((m) => ({ default: m.Friends })));
const Progress = lazy(() => import('./pages/progress').then((m) => ({ default: m.Progress })));
const Ranking = lazy(() => import('./pages/ranking').then((m) => ({ default: m.Ranking })));
const SettingsPage = lazy(() => people().then((m) => ({ default: m.SettingsPage })));
const Notifications = lazy(() => people().then((m) => ({ default: m.Notifications })));
const Play = lazy(() => together().then((m) => ({ default: m.Play })));
const TeamDetail = lazy(() => together().then((m) => ({ default: m.TeamDetail })));
const LfgDetail = lazy(() => play().then((m) => ({ default: m.LfgDetail })));
const Events = lazy(() => play().then((m) => ({ default: m.Events })));
const EventDetail = lazy(() => play().then((m) => ({ default: m.EventDetail })));
const WatchLobby = lazy(() => watch().then((m) => ({ default: m.WatchLobby })));
const Watch = lazy(() => watch().then((m) => ({ default: m.Watch })));
const WatchRoom = lazy(() => watch().then((m) => ({ default: m.WatchRoom })));
const Games = lazy(() => games().then((m) => ({ default: m.Games })));
const GamePage = lazy(() => games().then((m) => ({ default: m.GamePage })));
const Assistant = lazy(() => import('./ai').then((m) => ({ default: m.Assistant })));
const Appeals = lazy(() => import('./pages/appeals').then((m) => ({ default: m.Appeals })));
const Search = lazy(() => import('./pages/search').then((m) => ({ default: m.Search })));
const Rules = lazy(() => import('./pages/rules').then((m) => ({ default: m.Rules })));
const Admin = lazy(() => import('./pages/admin').then((m) => ({ default: m.Admin })));

type Item = {
  to: string;
  key: Key;
  icon: typeof House;
  auth?: boolean;
  /** Outros endereços da mesma área. */
  also?: RegExp;
  count?: (me: Me) => number;
};
const GLOBAL: Item[] = [
  { to: '/', key: 'home', icon: House },
  { to: '/play', key: 'play', icon: Swords, also: /^\/lfg\// },
  { to: '/chat', key: 'chat', icon: MessagesSquare, count: (me) => me.chats },
  { to: '/communities', key: 'communities', icon: Castle, also: /^\/(discussions|games|c|t)(\/|$)/ },
  { to: '/watch', key: 'watchTogether', icon: MonitorPlay },
  { to: '/events', key: 'events', icon: CalendarDays },
  { to: '/ranking', key: 'ranking', icon: Medal },
];
const MINE: Item[] = [
  { to: '/friends', key: 'friends', icon: Users },
  { to: '/progress', key: 'myProgress', icon: Trophy },
  { to: '/notifications', key: 'notifications', icon: Bell, count: (me) => me.unread },
  { to: '/settings', key: 'settings', icon: Settings },
];
const item = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium transition-colors duration-300 ${isActive ? 'bg-raise text-lime' : 'text-dim hover:bg-raise/60 hover:text-text'}`;

function NavItem({ n, me, onGo }: { n: Item; me: Me | null; onGo?: () => void }) {
  const t = useT();
  const { pathname } = useLocation();
  const count = me && n.count ? n.count(me) : 0;
  return (
    <NavLink
      to={n.to}
      end={n.to === '/'}
      onClick={onGo}
      className={({ isActive }) => item({ isActive: isActive || Boolean(n.also?.test(pathname)) })}
    >
      <n.icon size={20} />
      <span className="min-w-0 flex-1 truncate">{t(n.key)}</span>
      {count > 0 && <span className="count">{count > 99 ? '99+' : count}</span>}
    </NavLink>
  );
}
/** Some quando o App GamePro já está instalado; dentro dele, leva à escolha de área. */
function AppItem() {
  const t = useT();
  const state = useGameProApp();
  if (state !== 'available' && state !== 'inside') return null;
  const Icon = state === 'inside' ? LayoutGrid : Download;
  return (
    <button className={`${item({ isActive: false })} w-full text-left`} onClick={openGameProApp}>
      <Icon size={20} />
      <span className="min-w-0 flex-1 truncate">{t(state === 'inside' ? 'switchArea' : 'installApp')}</span>
    </button>
  );
}
/** Dois blocos com nomes claros: o que é de todos e o que é meu. */
function Menus({ me, onGo }: { me: Me | null; onGo?: () => void }) {
  const t = useT();
  const go = onGo ? { onGo } : {};
  return (
    <>
      <nav aria-label={t('navLobby')} className="grid gap-0.5">
        {GLOBAL.map((n) => (
          <NavItem key={n.to} n={n} me={me} {...go} />
        ))}
      </nav>
      {me && (
        <nav aria-label={t('navMine')} className="mt-5 grid gap-0.5">
          <p aria-hidden className="px-3 pb-1 text-sm text-dim">
            {t('navMine')}
          </p>
          <NavItem n={{ to: `/u/${me.handle}`, key: 'myProfile', icon: UserRound }} me={me} {...go} />
          {MINE.map((n) => (
            <NavItem key={n.to} n={n} me={me} {...go} />
          ))}
        </nav>
      )}
      <nav aria-label={t('navTools')} className="mt-5 grid gap-0.5 border-t border-line/60 pt-3">
        {me && <NavItem n={{ to: '/assistant', key: 'assistant', icon: Bot }} me={me} {...go} />}
        {me?.staff_role && <NavItem n={{ to: '/admin', key: 'admin', icon: ShieldCheck }} me={me} {...go} />}
        <NavItem n={{ to: '/rules', key: 'rulesNav', icon: ScrollText }} me={me} {...go} />
        <AppItem />
      </nav>
    </>
  );
}

function Shell() {
  const t = useT();
  const me = useMe();
  const [menu, setMenu] = useState(false);
  const { pathname, search } = useLocation();
  const go = useNavigate();
  const qc = useQueryClient();
  const act = useAct();
  const { when } = useDates();
  const id = me?.id;
  useEffect(() => {
    setMenu(false);
    window.scrollTo(0, 0);
  }, [pathname]);
  // Um canal por pessoa: avisos, DMs e conquistas chegam sem consulta repetida ao servidor.
  useEffect(() => {
    if (!id) return;
    const refresh = (prefix: string) =>
      void qc.invalidateQueries({ predicate: (q) => String(q.queryKey[0]).startsWith(prefix) });
    const s = openSocket('/ws/me', {
      state: (open) => {
        if (open) ask();
      },
      event: (e) => {
        if (e.t === 'online') setOnline(e.users as Record<string, string>);
        if (e.t === 'celebrate') {
          refresh('/api/celebrations');
          refresh('/api/me');
          refresh('/api/progress');
          refresh('/api/notifications');
        }
        if (e.t === 'notify') {
          refresh('/api/notifications');
          refresh('/api/me');
          // O que estiver aberto se atualiza sem recarregar.
          refresh('/api/topics/');
          refresh('/api/friends');
          refresh('/api/users/');
          refresh('/api/lfg');
          refresh('/api/teams');
          refresh('/api/home');
          refresh('/api/events');
          refresh('/api/appeals');
          refresh('/api/reports');
        }
        if (e.t === 'dm') {
          refresh('/api/conversations');
          refresh('/api/me');
          refresh('/api/teams');
        }
      },
    });
    // Pergunta quem está online e, com isso, diz que continua aqui. Não passa pelo banco.
    const ask = () => void s.send('online');
    const back = () => {
      if (!document.hidden) ask();
    };
    const every = setInterval(ask, 120_000);
    document.addEventListener('visibilitychange', back);
    return () => {
      clearInterval(every);
      document.removeEventListener('visibilitychange', back);
      setOnline(null);
      s.close();
    };
  }, [id, qc]);
  useKeepPush(id);
  // Ctrl+K ou ⌘K, de qualquer tela.
  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      if (document.querySelector('dialog[open]')) return;
      e.preventDefault();
      const field = document.querySelector<HTMLInputElement>('#search');
      if (field) field.select();
      else void go('/search');
    };
    window.addEventListener('keydown', open);
    return () => window.removeEventListener('keydown', open);
  }, [go]);
  const signOut = () =>
    act(async () => {
      await turnOff().catch(() => {});
      location.href = (await api<{ url: string }>('/auth/logout', 'POST')).url;
    });
  const leave = me && (
    <button className={`${item({ isActive: false })} w-full`} onClick={() => void signOut()}>
      <LogOut size={20} />
      {t('signOut')}
    </button>
  );
  // Início de quem ainda não entrou: página inteira, sem menu lateral. O aparelho lembra quem já entrou, para a
  // resposta de /api/me não trocar uma tela pela outra.
  const { isPending } = useApi('/api/me');
  useEffect(() => {
    if (!isPending) keepSeen(Boolean(id));
  }, [isPending, id]);
  if (pathname === '/' && !me && !(isPending && hasSeen()) && !search.includes('auth_error'))
    return (
      <>
        <a href="#main" className="btn-main fixed top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
          {t('skip')}
        </a>
        <Suspense fallback={<Loading />}>
          <Landing />
        </Suspense>
      </>
    );
  return (
    <div className="mx-auto min-h-dvh max-w-[1840px] lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="btn-main fixed top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
        {t('skip')}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col overflow-y-auto border-r border-line/60 bg-coal/60 p-4 lg:flex">
        <Logo />
        <div className="mt-5">
          <Menus me={me} />
        </div>
        <div className="mt-auto pt-4">{leave}</div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-1 border-b border-line/60 bg-ink/85 px-4 backdrop-blur-lg lg:px-8">
          <div className="lg:hidden">
            <Logo />
          </div>
          {pathname !== '/search' && (
            <form
              role="search"
              className="relative w-full min-w-0 max-w-md max-lg:hidden"
              onSubmit={(e) => {
                e.preventDefault();
                const q = new FormData(e.currentTarget).get('q');
                void go(
                  `/search?${new URLSearchParams({ q: typeof q === 'string' ? q.trim() : '' }).toString()}`,
                );
              }}
            >
              <SearchIcon
                size={18}
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-dim"
              />
              <input
                id="search"
                type="search"
                name="q"
                className="field pl-10"
                maxLength={60}
                autoComplete="off"
                aria-label={t('searchLobby')}
                aria-keyshortcuts="Control+K Meta+K"
                placeholder={t('searchLobby')}
              />
            </form>
          )}
          <div className="ml-auto flex items-center gap-1 sm:shrink-0">
            {pathname !== '/search' && (
              <Link
                to="/search"
                aria-label={t('searchLobby')}
                className={`icon-btn lg:hidden ${me ? '' : 'max-sm:hidden'}`}
              >
                <SearchIcon size={20} />
              </Link>
            )}
            <Language me={me} />
            {me ? (
              <>
                <Link
                  to="/notifications"
                  className="icon-btn relative"
                  aria-label={`${t('notifications')}${me.unread ? `: ${me.unread}` : ''}`}
                >
                  <Bell size={20} />
                  {me.unread > 0 && (
                    <span className="absolute top-1.5 right-1 grid h-4.5 min-w-4.5 place-items-center rounded-full bg-lime px-1 text-xs font-semibold text-ink">
                      {me.unread > 99 ? '99+' : me.unread}
                    </span>
                  )}
                </Link>
                <Link to={`/u/${me.handle}`} aria-label={me.name} className="ml-1">
                  <Avatar user={me} size={38} />
                </Link>
              </>
            ) : (
              <SignIn className="ml-1 sm:shrink-0 sm:whitespace-nowrap" />
            )}
          </div>
        </header>
        <main id="main" tabIndex={-1} className="px-4 py-6 pb-28 outline-none lg:px-8 lg:py-8">
          {me?.suspended_until && Date.parse(me.suspended_until) > Date.now() && pathname !== '/appeals' && (
            <p
              role="status"
              className="panel mb-6 flex flex-wrap items-center justify-between gap-3 border-danger/50 px-4 py-3"
            >
              <span>
                {t('suspendedNote')} {when(me.suspended_until)}.
              </span>
              <Link to="/appeals" className="btn-soft">
                {t('appeal')}
              </Link>
            </p>
          )}
          {FILTERED.test(pathname) && <OwnLanguageNote />}
          <div
            key={`${pathname.split('/')[1]}${me?.own_language && (FILTERED.test(pathname) || pathname.startsWith('/chat')) ? me.locale : ''}`}
            className="page-in"
          >
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
      <nav
        aria-label="Lobby"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-coal/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
      >
        {GLOBAL.slice(0, 4).map((n) => (
          <NavLink
            key={n.to}
            to={n.to}
            end={n.to === '/'}
            className={({ isActive }) =>
              `relative grid min-h-15 min-w-0 content-center justify-items-center gap-1 text-[0.6875rem] tracking-tight ${isActive || n.also?.test(pathname) ? 'text-lime' : 'text-dim'}`
            }
          >
            <n.icon size={21} />
            <span className="max-w-full truncate">{t(n.key === 'play' ? 'playShort' : n.key)}</span>
            {!!(me && n.count?.(me)) && (
              <span className="count absolute top-1.5 left-1/2 ml-1.5">{n.count(me)}</span>
            )}
          </NavLink>
        ))}
        <button
          className="grid min-h-15 content-center justify-items-center gap-1 text-[0.6875rem] tracking-tight text-dim"
          onClick={() => setMenu(true)}
        >
          <Menu size={21} />
          {t('more')}
        </button>
      </nav>
      {menu && (
        <Modal title={t('more')} onClose={() => setMenu(false)}>
          <NavLink to="/search" className={`${item({ isActive: false })} mb-3`}>
            <SearchIcon size={20} />
            {t('searchLobby')}
          </NavLink>
          <Menus me={me} />
          <div className="mt-3">{leave}</div>
        </Modal>
      )}
      {me && <Celebrations />}
      {me && <HumanCheck />}
    </div>
  );
}
/** Telas com publicações de outras pessoas. O chat tem o próprio aviso, dentro do canal. */
const FILTERED = /^\/($|discussions|t\/|communities|c\/|play|lfg\/|events|watch|games\/|search)/;
const SEEN = 'lobby.in';
function hasSeen() {
  try {
    return localStorage.getItem(SEEN) === '1';
  } catch {
    return false;
  }
}
function keepSeen(yes: boolean) {
  try {
    if (yes) localStorage.setItem(SEEN, '1');
    else localStorage.removeItem(SEEN);
  } catch {
    /* armazenamento bloqueado */
  }
}
/** Guardado no aparelho para a próxima abertura já começar no idioma certo. */
function keepLocale(l: Locale) {
  try {
    localStorage.setItem('lobby.locale', l);
  } catch {
    /* armazenamento bloqueado */
  }
}
function Root() {
  const [locale, set] = useState<Locale>(initialLocale);
  const { data } = useApi<{ user: Me | null }>('/api/me');
  const account = data?.user?.locale;
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  useEffect(() => {
    // Conta conectada: vale o idioma salvo nela, em qualquer aparelho.
    if (account && (LOCALES as readonly string[]).includes(account)) {
      set(account as Locale);
      keepLocale(account as Locale);
    }
  }, [account]);
  const setLocale = (l: Locale) => {
    set(l);
    keepLocale(l);
  };
  return (
    <LocaleContext value={{ locale, setLocale }}>
      <Toasts>
        <Routes>
          <Route element={<Shell />}>
            <Route index element={<Home />} />
            <Route path="discussions" element={<Forum />} />
            <Route path="t/:id" element={<Topic />} />
            <Route path="communities" element={<Communities />} />
            <Route path="c/:slug" element={<Community />} />
            <Route path="c/:slug/chat/:id" element={<ToChat />} />
            <Route path="invite/:code" element={<Invite />} />
            <Route path="chat/:id?" element={<ChatHub />} />
            <Route path="messages/:id" element={<ToChat />} />
            <Route path="u/:handle" element={<Profile />} />
            <Route path="friends" element={<Friends />} />
            <Route path="progress/:area?" element={<Progress />} />
            <Route path="ranking" element={<Ranking />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="play/:area?" element={<Play />} />
            <Route path="play/team/:id" element={<TeamDetail />} />
            <Route path="lfg/:id" element={<LfgDetail />} />
            <Route path="events" element={<Events />} />
            <Route path="events/:id" element={<EventDetail />} />
            <Route path="watch" element={<WatchLobby />} />
            <Route
              path="watch/:id"
              element={
                <WatchDoor>
                  <Watch />
                </WatchDoor>
              }
            />
            <Route
              path="watch/room/:id"
              element={
                <WatchDoor>
                  <WatchRoom />
                </WatchDoor>
              }
            />
            <Route path="games" element={<Games />} />
            <Route path="games/:id" element={<GamePage />} />
            <Route path="appeals" element={<Appeals />} />
            <Route path="search" element={<Search />} />
            <Route path="rules" element={<Rules />} />
            <Route path="admin" element={<Admin />} />
            {Object.entries(MOVED).map(([from, to]) => (
              <Route key={from} path={from} element={<Moved to={to} />} />
            ))}
            <Route path="*" element={<Missing />} />
          </Route>
        </Routes>
        <CookieNotice />
      </Toasts>
    </LocaleContext>
  );
}
/**
 * A sala usa os scripts oficiais do YouTube e da Twitch, liberados só no documento de /watch (CSP em apps/api/src/app.ts).
 * Quem chega navegando pelo app precisa carregar esse documento de verdade.
 */
const bornInRoom = location.pathname.startsWith('/watch/');
function WatchDoor({ children }: { children: ReactNode }) {
  useEffect(() => {
    if (!bornInRoom) location.reload();
  }, []);
  return bornInRoom ? children : <Loading />;
}
/** Endereços da versão 1 que ainda chegam por avisos antigos e links salvos, com os filtros que tinham. */
const MOVED = {
  forum: '/discussions',
  lfg: '/play/matches',
  messages: '/chat',
  achievements: '/progress/achievements',
  // Só aqui, nunca no servidor: por meses ele mandou /ranking para cá com 301, que o navegador guarda.
  'progress/ranking': '/ranking',
};
function Moved({ to }: { to: string }) {
  const { search } = useLocation();
  return <Navigate to={to + search} replace />;
}
function ToChat() {
  const { id = '' } = useParams();
  return <Navigate to={`/chat/${id}`} replace />;
}
function Missing() {
  const t = useT();
  return (
    <div className="grid justify-items-center gap-4 py-20 text-center">
      <p className="text-dim">{t('notFound')}</p>
      <Link className="btn-soft" to="/">
        {t('home')}
      </Link>
    </div>
  );
}

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <Root />
      </BrowserRouter>
    </QueryClientProvider>
  </StrictMode>,
);
