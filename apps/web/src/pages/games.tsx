import { useState } from 'react';
import { Link, useParams } from 'react-router';
import {
  useApi,
  useGames,
  useMe,
  type CommunityCard,
  type EventCard,
  type Game,
  type Lfg,
  type PlayerCard,
  type TopicCard,
} from '../api';
import { Art } from '../art';
import { useGameSearch, useGenre } from '../game-picker';
import { PassHint, day } from '../pass';
import { useDates, useT } from '../i18n';
import { Areas, Banner, Empty, Head, Load, spine } from '../ui';
import { CommunityTile } from './community';
import { TopicRow } from './forum';
import { EventRow, LfgRow } from './play';
import { PlayerTile } from './together';

/** Comunidades, discussões e jogos: três jeitos de descobrir a mesma coisa. */
export function Explore() {
  const t = useT();
  return (
    <Areas
      label={t('communities')}
      list={[
        { to: '/communities', key: 'communities' },
        { to: '/discussions', key: 'discussions' },
        { to: '/games', key: 'games' },
      ]}
    />
  );
}

/** Capa em pé, com o nome sempre legível sobre a arte. */
export function GameTile({ g, wide }: { g: Pick<Game, 'id' | 'name' | 'accent' | 'genre'>; wide?: boolean }) {
  const genre = useGenre();
  return (
    <li style={spine(g.accent)} className="panel lift relative isolate overflow-hidden">
      <Link
        to={`/games/${g.id}`}
        className={`flex flex-col justify-end p-4 ${wide ? 'aspect-video sm:p-6' : 'aspect-3/4'}`}
      >
        <Art id={g.id} accent={g.accent} className="scene -z-20" tall />
        <span className="veil-cover -z-10" />
        <span
          className={`font-display leading-tight font-semibold wrap-anywhere ${wide ? 'text-2xl sm:text-3xl' : 'text-lg'}`}
        >
          {g.name}
        </span>
        <span className="mt-0.5 text-sm text-text/75">{genre(g.genre)}</span>
      </Link>
    </li>
  );
}

export function Games() {
  const t = useT();
  const { num } = useDates();
  const games = useGames();
  const [text, setText] = useState('');
  const [genre, setGenre] = useState('');
  const word = useGenre();
  const genres = [...new Set(games.map((g) => g.genre))].sort((a, b) => word(a).localeCompare(word(b)));
  const list = useGameSearch(text).filter((g) => !genre || g.genre === genre);
  // Destaque: onde há mais gente jogando junto agora; empatou, vale a ordem do cadastro.
  const busy = (g: Game) => g.lfg * 3 + g.communities + g.players;
  const top = [...games].sort((a, b) => busy(b) - busy(a)).slice(0, 2);
  const filtering = Boolean(text.trim() || genre);
  return (
    <>
      <Explore />
      <Banner
        art={top[0]?.id ?? 'arena'}
        {...(top[0] ? { accent: top[0].accent } : {})}
        title={t('discoverGames')}
        text={t('gamesText')}
      />
      {!filtering && games.length > 4 && (
        <section className="mb-10">
          <Head title={t('featuredGames')} />
          <ul className="stagger grid gap-4 md:grid-cols-2">
            {top.map((g) => (
              <GameTile key={g.id} g={g} wide />
            ))}
          </ul>
        </section>
      )}
      <div className="mb-5 grid gap-3 sm:grid-cols-[2fr_1fr]">
        <input
          type="search"
          className="field"
          aria-label={t('searchGames')}
          placeholder={t('searchGames')}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <select
          className="field"
          aria-label={t('genre')}
          value={genre}
          onChange={(e) => setGenre(e.target.value)}
        >
          <option value="">{t('genre')}</option>
          {genres.map((g) => (
            <option key={g} value={g}>
              {word(g)}
            </option>
          ))}
        </select>
      </div>
      {list.length ? (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
          {list.map((g) => (
            // Fora da tela, o navegador não desenha a capa: a lista tem cem.
            <li
              key={g.id}
              className="grid content-start gap-2 [contain-intrinsic-size:auto_18rem] [content-visibility:auto]"
            >
              <ul>
                <GameTile g={g} />
              </ul>
              {g.communities + g.players > 0 && (
                <p className="flex flex-wrap gap-x-3 px-1 text-sm text-dim">
                  {g.communities > 0 && (
                    <span>
                      {t('communities')}: {num(g.communities)}
                    </span>
                  )}
                  {g.players > 0 && (
                    <span>
                      {t('playersArea')}: {num(g.players)}
                    </span>
                  )}
                </p>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <Empty text={t('searchNone')} />
      )}
    </>
  );
}

/** Um jogo: tudo o que dá para fazer nele agora. */
export function GamePage() {
  const { id = '' } = useParams();
  const t = useT();
  const me = useMe();
  const genre = useGenre();
  const g = useGames().find((x) => x.id === id);
  const q = useApi<{
    players: PlayerCard[];
    sessions: Lfg[];
    events: EventCard[];
    topics: TopicCard[];
    communities: CommunityCard[];
  }>(`/api/games/${id}`);
  return (
    <>
      <Explore />
      <Load q={q}>
        {(d) => (
          <>
            <Banner
              art={id}
              {...(g ? { accent: g.accent } : {})}
              title={g?.name ?? id}
              text={g ? genre(g.genre) : ''}
            >
              <Link to={`/play?game=${id}`} className="btn-main">
                {t('findPlayersHere')}
              </Link>
              <Link to={`/play/matches?game=${id}`} className="btn-soft">
                {t('openTeams')}
              </Link>
            </Banner>
            <div className="grid gap-10 *:min-w-0 xl:grid-cols-[minmax(0,1fr)_24rem]">
              <div className="grid content-start gap-10 *:min-w-0">
                {me && (
                  <section>
                    <Head title={t('readyPlayers')} to={`/play?game=${id}`} />
                    {d.players.length ? (
                      <ul className="stagger grid gap-4 sm:grid-cols-2">
                        {d.players.map((p) => (
                          <PlayerTile key={p.card.id} p={p} />
                        ))}
                      </ul>
                    ) : (
                      <Empty text={t('noPlayers')}>
                        <Link to="/play" className="btn-soft">
                          {t('play')}
                        </Link>
                      </Empty>
                    )}
                  </section>
                )}
                <section>
                  <Head title={t('discussions')} to={`/discussions?game=${id}`} />
                  {d.topics.length ? (
                    <ul className="panel divide-y divide-line/70 overflow-hidden">
                      {d.topics.map((x) => (
                        <TopicRow key={x.id} t={x} />
                      ))}
                    </ul>
                  ) : (
                    <Empty text={t('noTopics')} />
                  )}
                </section>
                <section>
                  <Head title={t('communities')} to={`/communities?game=${id}`} />
                  {d.communities.length ? (
                    <div className="stagger grid gap-4 sm:grid-cols-2">
                      {d.communities.map((c) => (
                        <CommunityTile key={c.id} c={c} />
                      ))}
                    </div>
                  ) : (
                    <Empty text={t('noCommunities')} />
                  )}
                </section>
              </div>
              <aside className="grid content-start gap-8">
                <PassHint place="game" game={id} seed={day()} />
                <section>
                  <Head title={t('openTeams')} to={`/play/matches?game=${id}`} />
                  {d.sessions.length ? (
                    <ul className="panel divide-y divide-line/70 overflow-hidden">
                      {d.sessions.map((s) => (
                        <LfgRow key={s.id} s={s} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-dim">{t('noLfg')}</p>
                  )}
                </section>
                <section>
                  <Head title={t('upcoming')} to="/events" />
                  {d.events.length ? (
                    <ul className="panel divide-y divide-line/70 overflow-hidden">
                      {d.events.map((e) => (
                        <EventRow key={e.id} e={e} />
                      ))}
                    </ul>
                  ) : (
                    <p className="text-dim">{t('noEvents')}</p>
                  )}
                </section>
              </aside>
            </div>
          </>
        )}
      </Load>
    </>
  );
}
