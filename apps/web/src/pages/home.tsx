import { Gamepad2, MessagesSquare, MonitorPlay, Plus, Swords } from 'lucide-react';
import { useEffect } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AskHelp } from '../ai';
import {
  useApi,
  useGames,
  useMe,
  type AchievementRow,
  type Card,
  type CommunityCard,
  type EventCard,
  type Lfg,
  type MyReady,
  type PlayerCard,
  type RoomCard,
  type TopicCard,
} from '../api';
import { Art } from '../art';
import { Badge, useAchievementText } from '../celebrate';
import { PassHint, day } from '../pass';
import { useDates, useT } from '../i18n';
import { SignIn, Avatar, Empty, Head, Load, Person, XpBar } from '../ui';
import { CommunityTile } from './community';
import { TopicRow } from './forum';
import { GameTile } from './games';
import { EventRow, LfgRow } from './play';
import { PlayerTile, ReadyState } from './together';
import { RoomTile } from './watch';

interface HomeData {
  players: PlayerCard[];
  availability: MyReady | null;
  ready: number;
  rooms: RoomCard[];
  sessions: Lfg[];
  events: EventCard[];
  topics: TopicCard[];
  communities: CommunityCard[];
  friends: { kind: 'topic' | 'event' | 'lfg'; ref: string; title: string; at: string; card: Card }[];
}
const WHERE = { topic: '/t/', event: '/events/', lfg: '/lfg/' };

export function Home() {
  const t = useT();
  const me = useMe();
  const { num, ago } = useDates();
  const [params] = useSearchParams();
  const err = params.get('auth_error');
  const q = useApi<HomeData>('/api/home');
  const all = useGames();
  // Os jogos da pessoa primeiro; o resto na ordem do cadastro.
  const own = new Set(me?.games.map((g) => g.gameId));
  const games = [...all.filter((g) => own.has(g.id)), ...all.filter((g) => !own.has(g.id))];
  const d = q.data;
  useEffect(() => {
    document.title = 'GamePro Lobby';
  }, []);
  return (
    <>
      {err && (
        <p role="alert" className="panel mb-6 border-danger/50 px-4 py-3 text-danger">
          {t(
            err === 'expired'
              ? 'auth_expired'
              : err === 'access_denied'
                ? 'auth_access_denied'
                : err === 'unavailable'
                  ? 'auth_unavailable'
                  : 'auth_failed',
          )}
        </p>
      )}
      <section className="rise relative isolate mb-8 overflow-hidden rounded-2xl border border-line">
        <Art id="arena" className="scene -z-10" />
        <div className="veil-side -z-10" />
        <div className="grid gap-6 p-5 sm:p-9 lg:min-h-96 lg:content-end">
          <div className="max-w-3xl">
            {me ? (
              <h1 className="text-3xl leading-tight font-bold sm:text-5xl">
                {t('hello')} {me.name}
              </h1>
            ) : (
              <h1 className="text-4xl leading-[1.08] font-bold sm:text-6xl">{t('tagline')}</h1>
            )}
            <p className="mt-3 max-w-[56ch] text-lg text-text/85">
              {me
                ? d
                  ? d.ready
                    ? `${num(d.ready)} ${t(d.ready === 1 ? 'readyOne' : 'readyMany')}`
                    : t('readyNobody')
                  : ' '
                : t('pitch')}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {me ? (
              <>
                <Link to="/play" className="btn-main px-6 text-lg">
                  <Swords size={20} />
                  {t('play')}
                </Link>
                <Link to="/chat" className="btn-soft px-6 text-lg">
                  <MessagesSquare size={20} />
                  {t('chat')}
                  {me.chats > 0 && <span className="count">{me.chats}</span>}
                </Link>
                {d?.availability && <ReadyState mine={d.availability} />}
              </>
            ) : (
              <>
                <SignIn className="px-6 text-lg" />
                <Link to="/communities" className="btn-soft px-6 text-lg">
                  {t('communities')}
                </Link>
              </>
            )}
          </div>
        </div>
      </section>
      <Load q={q}>
        {(x) => (
          <div className="grid gap-10 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_22rem] 2xl:grid-cols-[minmax(0,1fr)_26rem]">
            <div className="grid content-start gap-10 *:min-w-0">
              {me && (
                <section>
                  <Head title={t('readyPlayers')} to="/play" />
                  {x.players.length ? (
                    <ul className="rail stagger sm:grid-cols-2 2xl:grid-cols-3">
                      {x.players.slice(0, 6).map((p) => (
                        <PlayerTile key={p.card.id} p={p} />
                      ))}
                    </ul>
                  ) : (
                    <Empty text={t(x.availability ? 'noPlayersMine' : 'noPlayers')}>
                      {!x.availability && (
                        <div className="flex flex-wrap justify-center gap-3">
                          <ReadyState mine={null} />
                        </div>
                      )}
                    </Empty>
                  )}
                </section>
              )}
              {(x.rooms.length > 0 || me) && (
                <section>
                  <Head title={t('roomsNow')} to="/watch" />
                  {x.rooms.length ? (
                    <ul className="rail stagger sm:grid-cols-2">
                      {x.rooms.slice(0, 4).map((r) => (
                        <RoomTile key={r.id} r={r} />
                      ))}
                    </ul>
                  ) : (
                    <Link
                      to="/watch"
                      className="panel lift flex flex-wrap items-center gap-4 p-5 text-dim hover:text-text"
                    >
                      <MonitorPlay size={26} className="text-lime" />
                      <span className="min-w-0 flex-1 basis-56">{t('noRooms')}</span>
                      <span className="font-medium text-lime">{t('createRoom')}</span>
                    </Link>
                  )}
                </section>
              )}
              <section>
                <Head title={t('hot')} to="/discussions" />
                {x.topics.length ? (
                  <ul className="panel divide-y divide-line/70 overflow-hidden">
                    {x.topics.map((y) => (
                      <TopicRow key={y.id} t={y} />
                    ))}
                  </ul>
                ) : (
                  <Empty text={t('noTopics')}>
                    <Link to="/discussions" className="btn-soft">
                      <Plus size={18} />
                      {t('newTopic')}
                    </Link>
                  </Empty>
                )}
              </section>
              <section>
                <Head title={t('discoverGames')} to="/games" />
                <ul className="rail rail-half stagger sm:grid-cols-4">
                  {games.slice(0, 8).map((g) => (
                    <GameTile key={g.id} g={g} />
                  ))}
                </ul>
              </section>
              <section>
                <Head title={t('forYou')} to="/communities" />
                {x.communities.length ? (
                  <div className="rail stagger sm:grid-cols-2 2xl:grid-cols-4">
                    {x.communities.slice(0, 4).map((c) => (
                      <CommunityTile key={c.id} c={c} />
                    ))}
                  </div>
                ) : (
                  <Empty text={t('noCommunities')}>
                    <Link to="/communities" className="btn-soft">
                      <Plus size={18} />
                      {t('newCommunity')}
                    </Link>
                  </Empty>
                )}
              </section>
            </div>
            <aside className="grid content-start gap-8 *:min-w-0 max-xl:md:grid-cols-2">
              {me && <MyCorner />}
              {me?.games.some((g) => g.gameId === 'cs2') && <PassHint place="home" game="cs2" seed={day()} />}
              {(x.sessions.length > 0 || me) && (
                <section>
                  <Head title={t('openTeams')} to="/play/matches" />
                  {x.sessions.length ? (
                    <ul className="panel divide-y divide-line/70 overflow-hidden">
                      {x.sessions.map((s) => (
                        <LfgRow key={s.id} s={s} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-dim">{t('noLfg')}</p>
                  )}
                </section>
              )}
              <section>
                <Head title={t('upcoming')} to="/events" />
                {x.events.length ? (
                  <ul className="panel divide-y divide-line/70 overflow-hidden">
                    {x.events.map((e) => (
                      <EventRow key={e.id} e={e} />
                    ))}
                  </ul>
                ) : (
                  <p className="text-dim">{t('noEvents')}</p>
                )}
              </section>
              {x.friends.length > 0 && (
                <section>
                  <Head title={t('friendsActivity')} to="/friends" />
                  <ul className="panel divide-y divide-line/70 overflow-hidden">
                    {x.friends.map((f) => (
                      <li key={f.kind + f.ref} className="grid gap-1.5 p-4">
                        <Person user={f.card} size={32} sub={`${t(`fr_${f.kind}`)}, ${ago(f.at)}`} />
                        <Link to={WHERE[f.kind] + f.ref} className="truncate font-medium hover:text-lime">
                          {f.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {me && <AskHelp />}
            </aside>
          </div>
        )}
      </Load>
    </>
  );
}

/** Minha área no Início: nível, XP e as últimas conquistas. */
function MyCorner() {
  const t = useT();
  const me = useMe();
  const words = useAchievementText();
  const q = useApi<{ achievements: AchievementRow[] }>('/api/progress');
  if (!me) return null;
  const last = (q.data?.achievements ?? [])
    .filter((a) => a.unlockedAt)
    .sort((a, b) => Date.parse(b.unlockedAt ?? '') - Date.parse(a.unlockedAt ?? ''))
    .slice(0, 4);
  return (
    <section>
      <Head title={t('myProgress')} to="/progress" />
      <div className="panel p-5">
        <div className="flex items-center gap-4">
          <Link to={`/u/${me.handle}`} aria-label={t('myProfile')}>
            <Avatar user={me} size={64} />
          </Link>
          <div className="min-w-0 flex-1">
            <XpBar xp={me.xp} />
          </div>
        </div>
        {last.length > 0 && (
          <ul className="mt-5 flex flex-wrap gap-3">
            {last.map((a) => (
              <li key={a.id} title={words(a.id, a.goal)[0]}>
                <Badge id={a.id} rarity={a.rarity} size={46} />
                <span className="sr-only">{words(a.id, a.goal)[0]}</span>
              </li>
            ))}
          </ul>
        )}
        {!me.games.length && (
          <Link to="/settings" className="btn-soft mt-5">
            <Gamepad2 size={18} />
            {t('pickGames')}
          </Link>
        )}
      </div>
    </section>
  );
}
