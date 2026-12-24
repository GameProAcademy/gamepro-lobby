import { HumanCheck } from './human';
import { turnOff, useKeepPush } from './push';
import { LOCALES, type Locale } from '@lobby/shared';
import { QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import {
  Bell,
  CalendarDays,
  Castle,
  Gamepad2,
  House,
  LogOut,
  Mail,
  Menu,
  Search as SearchIcon,
  MessagesSquare,
  Settings,
  ScrollText,
  ShieldCheck,
  Swords,
  Trophy,
  Award,
  Bot,
  UserRound,
  Users,
} from 'lucide-react';
import { lazy, StrictMode, Suspense, use, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Link, NavLink, Outlet, Route, Routes, useLocation, useNavigate } from 'react-router';
import { api, openSocket, queryClient, signIn, useApi, useMe, type Me } from './api';
import { Celebrations } from './celebrate';
import { initialLocale, LocaleContext, useDates, useT, type Key } from './i18n';
import './styles.css';
import { Avatar, Loading, Modal, Toasts, useAct, XpBar } from './ui';

const forum = () => import('./pages/forum');
const community = () => import('./pages/community');
const people = () => import('./pages/people');
const play = () => import('./pages/play');
const Home = lazy(() => forum().then((m) => ({ default: m.Home })));
const Forum = lazy(() => forum().then((m) => ({ default: m.Forum })));
const Topic = lazy(() => forum().then((m) => ({ default: m.Topic })));
const Communities = lazy(() => community().then((m) => ({ default: m.Communities })));
const Community = lazy(() => community().then((m) => ({ default: m.Community })));
const Invite = lazy(() => community().then((m) => ({ default: m.Invite })));
const Chat = lazy(() => import('./pages/chat').then((m) => ({ default: m.Chat })));
const Inbox = lazy(() => import('./pages/chat').then((m) => ({ default: m.Inbox })));
const Profile = lazy(() => people().then((m) => ({ default: m.Profile })));
const Friends = lazy(() => people().then((m) => ({ default: m.Friends })));
const Achievements = lazy(() => people().then((m) => ({ default: m.Achievements })));
const Ranking = lazy(() => people().then((m) => ({ default: m.Ranking })));
const SettingsPage = lazy(() => people().then((m) => ({ default: m.SettingsPage })));
const Notifications = lazy(() => people().then((m) => ({ default: m.Notifications })));
const LfgPage = lazy(() => play().then((m) => ({ default: m.LfgPage })));
const LfgDetail = lazy(() => play().then((m) => ({ default: m.LfgDetail })));
const Events = lazy(() => play().then((m) => ({ default: m.Events })));
const EventDetail = lazy(() => play().then((m) => ({ default: m.EventDetail })));
const Watch = lazy(() => import('./pages/watch').then((m) => ({ default: m.Watch })));
const Games = lazy(() => play().then((m) => ({ default: m.Games })));
const Assistant = lazy(() => import('./ai').then((m) => ({ default: m.Assistant })));
const Appeals = lazy(() => import('./pages/appeals').then((m) => ({ default: m.Appeals })));
const Search = lazy(() => import('./pages/search').then((m) => ({ default: m.Search })));
const Rules = lazy(() => import('./pages/rules').then((m) => ({ default: m.Rules })));
const Admin = lazy(() => import('./pages/admin').then((m) => ({ default: m.Admin })));

type Item = { to: string; key: Key; icon: typeof House; auth?: boolean };
const NAV: Item[] = [
  { to: '/', key: 'home', icon: House },
  { to: '/communities', key: 'communities', icon: Castle },
  { to: '/forum', key: 'forum', icon: MessagesSquare },
  { to: '/lfg', key: 'lfg', icon: Swords },
  { to: '/events', key: 'events', icon: CalendarDays },
  { to: '/games', key: 'games', icon: Gamepad2 },
  { to: '/messages', key: 'messages', icon: Mail, auth: true },
  { to: '/friends', key: 'friends', icon: Users, auth: true },
  { to: '/achievements', key: 'achievements', icon: Award, auth: true },
  { to: '/ranking', key: 'ranking', icon: Trophy, auth: true },
  { to: '/assistant', key: 'assistant', icon: Bot, auth: true },
];
const item = ({ isActive }: { isActive: boolean }) =>
  `flex min-h-11 items-center gap-3 rounded-lg px-3 font-medium transition-colors duration-300 ${isActive ? 'bg-raise text-lime' : 'text-dim hover:bg-raise/60 hover:text-text'}`;

const FLAGS: Record<Locale, [string, string]> = {
  'pt-BR': ['br', 'Português (Brasil)'],
  'pt-PT': ['pt', 'Português (Portugal)'],
  en: ['us', 'English'],
  es: ['es', 'Español'],
  fr: ['fr', 'Français'],
};
function Language({ me }: { me: Me | null }) {
  const { locale, setLocale } = use(LocaleContext);
  const t = useT();
  return (
    <label className="relative flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm text-dim hover:bg-raise focus-within:outline-2 focus-within:outline-lime">
      <img src={`/flags/${FLAGS[locale][0]}.svg`} alt="" className="h-4 w-6 rounded-xs object-cover" />
      <span className="whitespace-nowrap max-sm:hidden">{locale}</span>
      <select
        aria-label={t('language')}
        value={locale}
        className="absolute inset-0 cursor-pointer opacity-0"
        onChange={(e) => {
          const l = e.target.value as Locale;
          setLocale(l);
          if (me) void api('/api/me', 'PATCH', { locale: l }).catch(() => {});
        }}
      >
        {LOCALES.map((l) => (
          <option key={l} value={l} className="bg-panel text-text">
            {FLAGS[l][1]}
          </option>
        ))}
      </select>
    </label>
  );
}

function Shell() {
  const t = useT();
  const me = useMe();
  const { locale } = use(LocaleContext);
  const [menu, setMenu] = useState(false);
  const { pathname } = useLocation();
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
      event: (e) => {
        if (e.t === 'celebrate') {
          refresh('/api/celebrations');
          refresh('/api/me');
          refresh('/api/progress');
        }
        if (e.t === 'notify') {
          refresh('/api/notifications');
          refresh('/api/me');
          // O que estiver aberto se atualiza sem recarregar.
          refresh('/api/topics/');
          refresh('/api/friends');
          refresh('/api/users/');
          refresh('/api/lfg');
          refresh('/api/events');
          refresh('/api/appeals');
          refresh('/api/reports');
        }
        if (e.t === 'dm') refresh('/api/conversations');
      },
    });
    return () => s.close();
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
  const nav = NAV.filter((n) => !n.auth || me);
  const signOut = () =>
    act(async () => {
      await turnOff().catch(() => {});
      location.href = (await api<{ url: string }>('/auth/logout', 'POST')).url;
    });
  const extra = (
    <>
      {me && (
        <NavLink to={`/u/${me.handle}`} className={item}>
          <UserRound size={20} />
          {me.name}
        </NavLink>
      )}
      {me && (
        <NavLink to="/settings" className={item}>
          <Settings size={20} />
          {t('settings')}
        </NavLink>
      )}
      {me?.staff_role && (
        <NavLink to="/admin" className={item}>
          <ShieldCheck size={20} />
          {t('admin')}
        </NavLink>
      )}
      <NavLink to="/rules" className={item}>
        <ScrollText size={20} />
        {t('rulesNav')}
      </NavLink>
      {me && (
        <button className={item({ isActive: false })} onClick={() => void signOut()}>
          <LogOut size={20} />
          {t('signOut')}
        </button>
      )}
    </>
  );
  return (
    <div className="mx-auto min-h-dvh max-w-[1840px] lg:grid lg:grid-cols-[15.5rem_minmax(0,1fr)]">
      <a href="#main" className="btn-main fixed top-2 left-2 z-50 -translate-y-20 focus:translate-y-0">
        {t('skip')}
      </a>
      <aside className="sticky top-0 hidden h-dvh flex-col gap-1 overflow-y-auto border-r border-line/60 p-4 lg:flex">
        <Logo />
        <nav aria-label="Lobby" className="mt-5 grid gap-1">
          {nav.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.to === '/'} className={item}>
              <n.icon size={20} />
              {t(n.key)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto grid gap-1 pt-4">
          {me && (
            <Link to="/achievements" className="mb-2 block rounded-lg bg-raise/50 p-3 hover:bg-raise">
              <XpBar xp={me.xp} />
            </Link>
          )}
          {extra}
        </div>
      </aside>
      <div className="min-w-0">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-1 border-b border-line/60 bg-ink/85 px-4 backdrop-blur-lg lg:px-8">
          <div className="lg:hidden">
            <Logo small />
          </div>
          {pathname !== '/search' && (
            <form
              role="search"
              className="relative w-full max-w-md max-lg:hidden"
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
          <div className="ml-auto flex items-center gap-1">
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
              <button
                className="btn-main ml-1 sm:shrink-0 sm:whitespace-nowrap"
                onClick={() => signIn(locale)}
              >
                {t('signIn')}
              </button>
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
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </main>
      </div>
      <nav
        aria-label="Lobby"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-coal/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-lg lg:hidden"
      >
        {[NAV[0], NAV[1], NAV[2], me ? NAV[6] : NAV[3]].map(
          (n) =>
            n && (
              <NavLink
                key={n.to}
                to={n.to}
                end={n.to === '/'}
                className={({ isActive }) =>
                  `grid min-h-15 min-w-0 content-center justify-items-center gap-1 px-1 text-xs ${isActive ? 'text-lime' : 'text-dim'}`
                }
              >
                <n.icon size={21} />
                <span className="max-w-full truncate">{t(n.key)}</span>
              </NavLink>
            ),
        )}
        <button
          className="grid min-h-15 content-center justify-items-center gap-1 text-xs text-dim"
          onClick={() => setMenu(true)}
        >
          <Menu size={21} />
          {t('more')}
        </button>
      </nav>
      {menu && (
        <Modal title={t('more')} onClose={() => setMenu(false)}>
          <nav className="grid gap-1">
            {me && (
              <div className="mb-3">
                <XpBar xp={me.xp} />
              </div>
            )}
            <NavLink to="/search" className={item}>
              <SearchIcon size={20} />
              {t('searchLobby')}
            </NavLink>
            {nav.slice(3).map((n) => (
              <NavLink key={n.to} to={n.to} className={item}>
                <n.icon size={20} />
                {t(n.key)}
              </NavLink>
            ))}
            {extra}
          </nav>
        </Modal>
      )}
      {me && <Celebrations />}
      {me && <HumanCheck />}
    </div>
  );
}
const Logo = ({ small }: { small?: boolean }) => (
  <Link to="/" aria-label="GamePro Lobby" className="flex items-center gap-2 py-1">
    <img src="/gamepro-logo.png" alt="" width={small ? 102 : 116} height={small ? 22 : 25} />
    <span className="font-display text-lg leading-none font-bold text-lime">LOBBY</span>
  </Link>
);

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
            <Route path="forum" element={<Forum />} />
            <Route path="t/:id" element={<Topic />} />
            <Route path="communities" element={<Communities />} />
            <Route path="c/:slug" element={<Community />} />
            <Route path="c/:slug/chat/:id" element={<Chat />} />
            <Route path="invite/:code" element={<Invite />} />
            <Route path="messages" element={<Inbox />} />
            <Route path="messages/:id" element={<Chat />} />
            <Route path="u/:handle" element={<Profile />} />
            <Route path="friends" element={<Friends />} />
            <Route path="achievements" element={<Achievements />} />
            <Route path="ranking" element={<Ranking />} />
            <Route path="assistant" element={<Assistant />} />
            <Route path="settings" element={<SettingsPage />} />
            <Route path="notifications" element={<Notifications />} />
            <Route path="lfg" element={<LfgPage />} />
            <Route path="lfg/:id" element={<LfgDetail />} />
            <Route path="events" element={<Events />} />
            <Route path="events/:id" element={<EventDetail />} />
            <Route path="watch/:id" element={<WatchDoor />} />
            <Route path="games" element={<Games />} />
            <Route path="appeals" element={<Appeals />} />
            <Route path="search" element={<Search />} />
            <Route path="rules" element={<Rules />} />
            <Route path="admin" element={<Admin />} />
            <Route path="*" element={<Missing />} />
          </Route>
        </Routes>
      </Toasts>
    </LocaleContext>
  );
}
/**
 * A sala usa os scripts oficiais do YouTube e da Twitch, liberados só no documento de /watch (CSP em apps/api/src/app.ts).
 * Quem chega navegando pelo app precisa carregar esse documento de verdade.
 */
const bornInRoom = location.pathname.startsWith('/watch/');
function WatchDoor() {
  useEffect(() => {
    if (!bornInRoom) location.reload();
  }, []);
  return bornInRoom ? <Watch /> : <Loading />;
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
