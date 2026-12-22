-- Avisos no aparelho (Web Push). O aparelho pertence à sessão: sair, sair de tudo ou apagar a conta o remove junto.
create table push_devices (
  endpoint text primary key check (length(endpoint) between 20 and 1000),
  user_id uuid not null references users (id) on delete cascade,
  session text not null references sessions (token_hash) on delete cascade,
  p256dh text not null check (length(p256dh) = 87),
  auth text not null check (length(auth) = 22),
  created_at timestamptz not null default now()
);
create index push_devices_user on push_devices (user_id);
create index push_devices_session on push_devices (session);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on push_devices to lobby_app;
  end if;
end $$;
