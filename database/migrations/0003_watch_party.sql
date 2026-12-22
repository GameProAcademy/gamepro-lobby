-- Sala de um evento "assistir juntos": o que passa, quem controla (o anfitrião) e o chat dela.
create table watch_parties (
  event_id uuid primary key references events (id) on delete cascade,
  provider text not null check (provider in ('youtube','twitch','kick')),
  media_id text not null check (length(media_id) between 1 and 40),
  -- Só vídeo gravado com API oficial de tocar/pausar/avançar. Ao vivo e Kick: cada pessoa assiste no próprio player.
  synced boolean not null,
  playing boolean not null default false,
  position_seconds real not null default 0 check (position_seconds >= 0),
  changed_at timestamptz not null default now()
);
alter table conversations add column event_id uuid unique references events (id) on delete cascade;
alter table conversations drop constraint conversations_kind_check;
alter table conversations add constraint conversations_kind_check check (kind in ('channel','dm','group','event'));
alter table conversations add constraint conversations_event_check check ((kind = 'event') = (event_id is not null));
create index events_host on events (host_id, starts_at);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on watch_parties to lobby_app;
  end if;
end $$;
