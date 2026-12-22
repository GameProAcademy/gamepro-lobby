-- GamePro Lobby 0001: fundação. Banco exclusivo do Lobby.
-- Identidade: (iss, sub) do GamePro ID. E-mail e tokens OAuth NÃO são armazenados.
create extension if not exists pg_trgm;

create table users (
  id uuid primary key default gen_random_uuid(),
  iss text not null,
  sub text not null,
  gamepro_id text,
  handle text not null unique check (handle ~ '^[a-z0-9_]{3,24}$'),
  display_name text not null check (length(display_name) between 1 and 60),
  avatar_url text,
  bio text not null default '' check (length(bio) <= 500),
  country text,
  locale text not null default 'en' check (locale in ('pt-BR','pt-PT','en','es','fr')),
  presence text not null default 'online' check (presence in ('online','away','busy','invisible')),
  is_private boolean not null default false,
  dm_policy text not null default 'everyone' check (dm_policy in ('everyone','friends','nobody')),
  ai_enabled boolean not null default false,
  staff_role text check (staff_role in ('moderator','admin','super_admin')),
  suspended_until timestamptz,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  unique (iss, sub)
);
create index users_name_trgm on users using gin ((handle || ' ' || display_name) gin_trgm_ops);

create table sessions (
  token_hash text primary key,
  user_id uuid not null references users (id) on delete cascade,
  sid text,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index sessions_user on sessions (user_id);
create index sessions_sid on sessions (sid) where sid is not null;
-- logout_token de uso único (OIDC Back-Channel Logout)
create table logout_jtis (jti text primary key, seen_at timestamptz not null default now());

-- Jogos genéricos: modos, ranks, funções e regiões são dados, não código.
create table games (
  id text primary key check (id ~ '^[a-z0-9-]{2,40}$'),
  name text not null,
  accent text not null default '#a4ee65' check (accent ~ '^#[0-9a-f]{6}$'),
  genre text not null,
  modes text[] not null default '{}',
  ranks text[] not null default '{}',
  roles text[] not null default '{}',
  regions text[] not null default '{}',
  max_party int not null default 5 check (max_party between 2 and 100),
  active boolean not null default true,
  sort_order int not null default 100
);
create table user_games (
  user_id uuid not null references users (id) on delete cascade,
  game_id text not null references games (id),
  rank text, role text,
  primary key (user_id, game_id)
);
create index user_games_game on user_games (game_id);

create table communities (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9-]{3,40}$'),
  name text not null check (length(name) between 3 and 60),
  description text not null default '' check (length(description) <= 1000),
  rules text not null default '' check (length(rules) <= 4000),
  game_id text references games (id),
  visibility text not null default 'public' check (visibility in ('public','private','invite')),
  owner_id uuid not null references users (id),
  member_count int not null default 0,
  featured boolean not null default false,
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index communities_game on communities (game_id) where deleted_at is null;
create index communities_owner on communities (owner_id);
create table community_roles (
  id uuid primary key default gen_random_uuid(),
  community_id uuid not null references communities (id) on delete cascade,
  name text not null check (length(name) between 1 and 40),
  permissions text[] not null default '{}',
  position int not null default 0,
  is_default boolean not null default false,
  unique (community_id, name),
  unique (community_id, id)
);
create table memberships (
  community_id uuid not null references communities (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role_id uuid not null,
  status text not null default 'active' check (status in ('active','pending','banned')),
  timeout_until timestamptz,
  joined_at timestamptz not null default now(),
  primary key (community_id, user_id),
  foreign key (community_id, role_id) references community_roles (community_id, id)
);
create index memberships_user on memberships (user_id);
create table invites (
  code text primary key,
  community_id uuid not null references communities (id) on delete cascade,
  created_by uuid not null references users (id),
  max_uses int not null default 25 check (max_uses between 1 and 1000),
  uses int not null default 0,
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index invites_community on invites (community_id);

-- Uma "conversa" é canal de comunidade, DM, grupo ou sala de LFG: o mesmo motor de mensagens para tudo.
create table conversations (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('channel','dm','group')),
  community_id uuid references communities (id) on delete cascade,
  name text check (length(name) between 1 and 60),
  dm_key text unique,
  slow_mode_seconds int not null default 0 check (slow_mode_seconds between 0 and 21600),
  position int not null default 0,
  last_message_at timestamptz,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  check ((kind = 'channel') = (community_id is not null))
);
create index conversations_community on conversations (community_id, position);
create table conversation_members (
  conversation_id uuid not null references conversations (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  primary key (conversation_id, user_id)
);
create index conversation_members_user on conversation_members (user_id);
create table messages (
  id bigint generated always as identity primary key,
  conversation_id uuid not null references conversations (id) on delete cascade,
  author_id uuid not null references users (id),
  client_id uuid not null,
  body text not null check (length(body) between 1 and 4000),
  reply_to bigint references messages (id),
  pinned boolean not null default false,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz,
  unique (conversation_id, author_id, client_id)
);
create index messages_page on messages (conversation_id, id desc);
create index messages_reply on messages (reply_to) where reply_to is not null;
create index messages_trgm on messages using gin (body gin_trgm_ops) where deleted_at is null;
create table read_states (
  user_id uuid not null references users (id) on delete cascade,
  conversation_id uuid not null references conversations (id) on delete cascade,
  last_read_id bigint not null default 0,
  primary key (user_id, conversation_id)
);
create index read_states_conversation on read_states (conversation_id);

create table topics (
  id bigint generated always as identity primary key,
  community_id uuid not null references communities (id) on delete cascade,
  author_id uuid not null references users (id),
  game_id text references games (id),
  category text not null default 'general' check (category in ('general','guides','questions','news','showcase')),
  title text not null check (length(title) between 5 and 140),
  body text not null check (length(body) between 1 and 20000),
  tags text[] not null default '{}',
  pinned boolean not null default false,
  locked boolean not null default false,
  solution_id bigint,
  reply_count int not null default 0,
  reaction_count int not null default 0,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  last_activity_at timestamptz not null default now(),
  deleted_at timestamptz,
  search tsvector generated always as (to_tsvector('simple', title || ' ' || body)) stored
);
create index topics_feed on topics (last_activity_at desc) where deleted_at is null;
create index topics_community on topics (community_id, last_activity_at desc) where deleted_at is null;
create index topics_author on topics (author_id);
create index topics_search on topics using gin (search);
create index topics_tags on topics using gin (tags);
create table replies (
  id bigint generated always as identity primary key,
  topic_id bigint not null references topics (id) on delete cascade,
  author_id uuid not null references users (id),
  parent_id bigint references replies (id),
  body text not null check (length(body) between 1 and 10000),
  reaction_count int not null default 0,
  created_at timestamptz not null default now(),
  edited_at timestamptz,
  deleted_at timestamptz
);
create index replies_topic on replies (topic_id, id);
create index replies_author on replies (author_id);
create index replies_parent on replies (parent_id) where parent_id is not null;
alter table topics add foreign key (solution_id) references replies (id);
create table edit_history (
  id bigint generated always as identity primary key,
  target_type text not null check (target_type in ('topic','reply','message')),
  target_id bigint not null,
  previous text not null,
  edited_at timestamptz not null default now()
);
create index edit_history_target on edit_history (target_type, target_id);
create table favorites (
  user_id uuid not null references users (id) on delete cascade,
  topic_id bigint not null references topics (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, topic_id)
);
create table polls (
  topic_id bigint primary key references topics (id) on delete cascade,
  options text[] not null check (cardinality(options) between 2 and 8)
);
create table poll_votes (
  topic_id bigint not null references polls (topic_id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  option_index int not null check (option_index between 0 and 7),
  primary key (topic_id, user_id)
);
create table reactions (
  target_type text not null check (target_type in ('topic','reply','message')),
  target_id bigint not null,
  user_id uuid not null references users (id) on delete cascade,
  emoji text not null check (length(emoji) <= 16),
  created_at timestamptz not null default now(),
  primary key (target_type, target_id, user_id, emoji)
);

-- Amizade: um registro por par (menor id primeiro) impede pedidos cruzados duplicados.
create table friendships (
  user_a uuid not null references users (id) on delete cascade,
  user_b uuid not null references users (id) on delete cascade,
  requested_by uuid not null references users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted')),
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_b on friendships (user_b);
create table blocks (
  blocker_id uuid not null references users (id) on delete cascade,
  blocked_id uuid not null references users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (blocker_id, blocked_id),
  check (blocker_id <> blocked_id)
);
create index blocks_blocked on blocks (blocked_id);

create table lfg_sessions (
  id uuid primary key default gen_random_uuid(),
  host_id uuid not null references users (id),
  game_id text not null references games (id),
  mode text, rank_min text, rank_max text, region text,
  language text not null,
  roles_wanted text[] not null default '{}',
  slots int not null check (slots between 1 and 99),
  starts_at timestamptz not null,
  duration_minutes int not null default 60 check (duration_minutes between 15 and 720),
  mic_required boolean not null default false,
  title text not null check (length(title) between 3 and 100),
  description text not null default '' check (length(description) <= 1000),
  status text not null default 'open' check (status in ('open','full','closed','completed')),
  created_at timestamptz not null default now()
);
create index lfg_open on lfg_sessions (game_id, starts_at) where status = 'open';
create index lfg_host on lfg_sessions (host_id);
create table lfg_applications (
  session_id uuid not null references lfg_sessions (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  role text,
  note text not null default '' check (length(note) <= 300),
  status text not null default 'pending' check (status in ('pending','accepted','declined')),
  created_at timestamptz not null default now(),
  primary key (session_id, user_id)
);
create index lfg_applications_user on lfg_applications (user_id);

create table events (
  id uuid primary key default gen_random_uuid(),
  community_id uuid references communities (id) on delete cascade,
  game_id text references games (id),
  host_id uuid not null references users (id),
  kind text not null check (kind in ('community','tournament','training','meetup','session','watch_party')),
  title text not null check (length(title) between 3 and 100),
  description text not null default '' check (length(description) <= 4000),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  capacity int check (capacity between 2 and 10000),
  participant_count int not null default 0,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index events_upcoming on events (starts_at) where canceled_at is null;
create index events_community on events (community_id);
create table event_participants (
  event_id uuid not null references events (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (event_id, user_id)
);
create index event_participants_user on event_participants (user_id);

create table notifications (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  category text not null check (category in ('mention','reply','reaction','friend','invite','event','lfg','message','moderation')),
  actor_id uuid references users (id) on delete set null,
  link text not null,
  data jsonb not null default '{}',
  dedupe_key text,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);
create index notifications_user on notifications (user_id, id desc);
create table notification_prefs (
  user_id uuid not null references users (id) on delete cascade,
  category text not null,
  enabled boolean not null,
  primary key (user_id, category)
);

-- Gamificação: ledger imutável; o saldo é derivado e sempre atualizado na mesma transação.
create table xp_transactions (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  action text not null,
  ref text not null,
  amount int not null,
  game_id text references games (id),
  community_id uuid references communities (id) on delete set null,
  reverses bigint unique references xp_transactions (id),
  created_at timestamptz not null default now(),
  unique (user_id, action, ref)
);
create index xp_user_time on xp_transactions (user_id, created_at desc);
create index xp_time on xp_transactions (created_at);
create table user_progress (
  user_id uuid primary key references users (id) on delete cascade,
  xp int not null default 0 check (xp >= 0),
  level int not null default 1
);
create index user_progress_rank on user_progress (xp desc);
create table achievement_unlocks (
  user_id uuid not null references users (id) on delete cascade,
  achievement_id text not null,
  unlocked_at timestamptz not null default now(),
  primary key (user_id, achievement_id)
);
-- Fila de popups: cada linha aparece uma única vez (seen_at).
create table celebrations (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  kind text not null check (kind in ('xp','level','achievement')),
  payload jsonb not null,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create index celebrations_pending on celebrations (user_id, id) where seen_at is null;

create table reports (
  id bigint generated always as identity primary key,
  reporter_id uuid not null references users (id),
  target_type text not null check (target_type in ('user','topic','reply','message','community','lfg','event')),
  target_id text not null,
  community_id uuid references communities (id) on delete cascade,
  reason text not null check (reason in ('spam','harassment','hate','cheating','sexual','illegal','other')),
  details text not null default '' check (length(details) <= 1000),
  status text not null default 'open' check (status in ('open','actioned','dismissed')),
  handled_by uuid references users (id),
  handled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (reporter_id, target_type, target_id)
);
create index reports_open on reports (created_at) where status = 'open';
create table audit_events (
  id bigint generated always as identity primary key,
  actor_id uuid references users (id) on delete set null,
  community_id uuid references communities (id) on delete cascade,
  action text not null,
  target text not null,
  reason text,
  metadata jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index audit_community on audit_events (community_id, id desc);

insert into games (id, name, accent, genre, modes, ranks, roles, regions, max_party, sort_order) values
 ('cs2','Counter-Strike 2','#f2b33d','Tactical FPS','{Premier,Competitive,Wingman,FACEIT,Casual}',
  '{"0-4999","5000-9999","10000-14999","15000-19999","20000-24999","25000-29999","30000+"}',
  '{Entry,AWPer,Support,Lurker,IGL}','{SA,NA,EU,AS,OCE,AF}',5,10),
 ('valorant','Valorant','#ff5c69','Tactical FPS','{Competitive,Unrated,Swiftplay,"Team Deathmatch",Premier}',
  '{Iron,Bronze,Silver,Gold,Platinum,Diamond,Ascendant,Immortal,Radiant}',
  '{Duelist,Initiator,Controller,Sentinel}','{BR,LATAM,NA,EU,AP,KR}',5,20),
 ('lol','League of Legends','#4fc3e8','MOBA','{"Ranked Solo/Duo","Ranked Flex",Draft,ARAM,Clash}',
  '{Iron,Bronze,Silver,Gold,Platinum,Emerald,Diamond,Master,Grandmaster,Challenger}',
  '{Top,Jungle,Mid,Bot,Support}','{BR,LAN,LAS,NA,EUW,EUNE,KR,OCE}',5,30),
 ('fortnite','Fortnite','#a98bff','Battle Royale','{"Battle Royale","Zero Build",Ranked,Creative,Reload}',
  '{Bronze,Silver,Gold,Platinum,Diamond,Elite,Champion,Unreal}',
  '{Fragger,IGL,Support,Builder}','{BR,NAE,NAC,NAW,EU,ME,ASIA,OCE}',4,40);
