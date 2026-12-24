-- Lobby 2.0: disponibilidade para jogar, equipes com convite e salas de vídeo sem evento.
-- Só acrescenta. A versão anterior do Worker continua funcionando com este banco.

-- Disponibilidade: uma por pessoa, sempre com hora para acabar. Rank e função continuam em user_games.
create table availability (
  user_id uuid primary key references users (id) on delete cascade,
  style text not null default 'any' check (style in ('any','casual','competitive')),
  party text not null default 'any' check (party in ('any','duo','team')),
  languages text[] not null default '{}',
  mic boolean not null default false,
  note text not null default '' check (length(note) <= 200),
  visibility text not null default 'everyone' check (visibility in ('everyone','friends')),
  starts_at timestamptz not null default now(),
  until timestamptz not null,
  updated_at timestamptz not null default now(),
  check (until > starts_at)
);
create index availability_until on availability (until);
create table availability_games (
  user_id uuid not null references availability (user_id) on delete cascade,
  game_id text not null references games (id),
  mode text,
  region text,
  primary key (user_id, game_id)
);
create index availability_games_game on availability_games (game_id);

-- Equipe: um grupo de conversa com jogo, tamanho e funções procuradas. Quem participa é quem está no grupo.
alter table conversation_members add column joined_at timestamptz not null default now();
create table teams (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null unique references conversations (id) on delete cascade,
  owner_id uuid not null references users (id),
  game_id text not null references games (id),
  size int not null check (size between 2 and 10),
  roles_wanted text[] not null default '{}',
  note text not null default '' check (length(note) <= 300),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create index teams_owner on teams (owner_id);
create table team_invites (
  team_id uuid not null references teams (id) on delete cascade,
  user_id uuid not null references users (id) on delete cascade,
  invited_by uuid not null references users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','accepted','declined','canceled')),
  created_at timestamptz not null default now(),
  answered_at timestamptz,
  primary key (team_id, user_id)
);
create index team_invites_user on team_invites (user_id) where status = 'pending';
alter table lfg_sessions add column team_id uuid references teams (id) on delete set null;

-- Sala de vídeo: a de evento segue presa ao evento; a independente tem anfitrião, nome e convite próprios.
alter table watch_parties add column id uuid not null default gen_random_uuid();
alter table watch_parties drop constraint watch_parties_pkey;
alter table watch_parties alter column event_id drop not null;
alter table watch_parties add primary key (id);
alter table watch_parties add unique (event_id);
alter table watch_parties
  add column host_id uuid references users (id),
  add column name text check (length(name) between 1 and 60),
  add column game_id text references games (id),
  add column visibility text not null default 'public' check (visibility in ('public','private')),
  add column invite_code text,
  add column created_at timestamptz not null default now(),
  add column active_at timestamptz not null default now(),
  add column closed_at timestamptz,
  add check ((event_id is null) = (host_id is not null)),
  add check (event_id is not null or (name is not null and invite_code is not null));
create index watch_parties_open on watch_parties (active_at desc) where host_id is not null and closed_at is null;
create index watch_parties_host on watch_parties (host_id) where host_id is not null;
alter table conversations add column room_id uuid unique references watch_parties (id) on delete cascade;
alter table conversations drop constraint conversations_kind_check;
alter table conversations add constraint conversations_kind_check check (kind in ('channel','dm','group','event','room'));
alter table conversations add constraint conversations_room_check check ((kind = 'room') = (room_id is not null));

-- Sala é escrita por qualquer pessoa e aparece para todos: precisa poder ser denunciada.
alter table reports drop constraint reports_target_type_check;
alter table reports add constraint reports_target_type_check
  check (target_type in ('user','topic','reply','message','community','lfg','event','room'));
alter table notifications drop constraint notifications_category_check;
alter table notifications add constraint notifications_category_check
  check (category in ('mention','reply','reaction','friend','invite','event','lfg','message','moderation','watch','achievement'));
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on availability, availability_games, teams, team_invites to lobby_app;
  end if;
end $$;
