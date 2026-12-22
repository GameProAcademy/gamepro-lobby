-- GamePro AI: chave geral, teto diário de gasto e uso por pessoa. Nunca guarda pergunta nem texto enviado.
create table platform (
  id boolean primary key default true check (id),
  ai_enabled boolean not null default true
);
insert into platform default values;
-- O dia é UTC, igual à cota gratuita da Cloudflare. `neurons` inclui o reservado pelas chamadas em andamento.
create table ai_days (
  day date primary key,
  neurons real not null default 0,
  requests int not null default 0
);
create table ai_usage (
  user_id uuid not null references users (id) on delete cascade,
  day date not null,
  requests int not null default 0,
  primary key (user_id, day)
);
-- Só resumos de tópico. A chave é o hash do texto lido: mudou o conteúdo ou o que a pessoa pode ver, muda a chave.
create table ai_cache (
  key text primary key,
  result jsonb not null,
  created_at timestamptz not null default now()
);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on platform, ai_days, ai_usage, ai_cache to lobby_app;
  end if;
end $$;
