-- Recurso contra punição: um por punição, e a punição é o próprio registro da auditoria.
create table appeals (
  id bigint generated always as identity primary key,
  user_id uuid not null references users (id) on delete cascade,
  sanction_id bigint not null unique references audit_events (id) on delete cascade,
  community_id uuid references communities (id) on delete cascade,
  body text not null check (length(body) between 20 and 1000),
  status text not null default 'open' check (status in ('open','accepted','denied')),
  answer text check (length(answer) <= 300),
  handled_by uuid references users (id) on delete set null,
  handled_at timestamptz,
  created_at timestamptz not null default now()
);
create index appeals_open on appeals (community_id, id) where status = 'open';
create index appeals_user on appeals (user_id);
create index audit_sanctions on audit_events (target, id desc) where action in ('user.suspend','member.ban');

-- Assistir juntos: quem o anfitrião escolheu para controlar o vídeo. Vazio = o próprio anfitrião.
alter table watch_parties add column controller_id uuid references users (id) on delete set null;

-- Capa de evento. As datas repetidas dividem a mesma imagem; event_id é a primeira delas.
alter table images add column event_id uuid unique references events (id) on delete set null;
alter table images drop constraint images_check;
alter table images add constraint images_check
  check (num_nonnulls(message_id, topic_id, reply_id, community_id, event_id) <= 1);
drop index images_loose;
create index images_loose on images (created_at)
  where num_nonnulls(message_id, topic_id, reply_id, community_id, event_id) = 0;
alter table events add column cover uuid references images (id) on delete set null;
create index events_cover on events (cover) where cover is not null;

-- Ajustes da administração sobre as regras padrão do código (packages/shared).
create table xp_rules (
  action text primary key,
  xp int not null check (xp between 0 and 500),
  daily int not null check (daily between 0 and 100),
  cooldown int not null check (cooldown between 0 and 86400)
);
create table achievement_rules (
  id text primary key,
  xp int not null check (xp between 0 and 1000),
  goal int not null check (goal between 1 and 100000),
  active boolean not null
);

-- Saúde: erros por dia e rota (nunca o conteúdo) e a última rodada de cada tarefa agendada.
create table ops_errors (
  day date not null,
  route text not null check (length(route) <= 120),
  n int not null default 1,
  last_at timestamptz not null default now(),
  primary key (day, route)
);
create table ops_jobs (
  job text primary key,
  ok boolean not null,
  detail text not null default '',
  ran_at timestamptz not null default now()
);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on appeals, xp_rules, achievement_rules, ops_errors, ops_jobs to lobby_app;
  end if;
end $$;
