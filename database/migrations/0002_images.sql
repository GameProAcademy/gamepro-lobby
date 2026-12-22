-- Imagens no R2 (bucket próprio). A linha é a fonte da verdade: guarda dono, tamanho e a que conteúdo pertence.
-- Sem vínculo = ainda não publicada ou solta; a limpeza diária apaga.
create table images (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references users (id),
  mime text not null check (mime in ('image/webp','image/jpeg')),
  width int not null check (width between 1 and 4096),
  height int not null check (height between 1 and 4096),
  bytes int not null check (bytes between 1 and 1500000),
  position int not null default 0,
  message_id bigint references messages (id) on delete set null,
  topic_id bigint references topics (id) on delete set null,
  reply_id bigint references replies (id) on delete set null,
  community_id uuid unique references communities (id) on delete set null,
  created_at timestamptz not null default now(),
  check (num_nonnulls(message_id, topic_id, reply_id, community_id) <= 1)
);
create index images_owner on images (owner_id, created_at);
create index images_message on images (message_id) where message_id is not null;
create index images_topic on images (topic_id) where topic_id is not null;
create index images_reply on images (reply_id) where reply_id is not null;
create index images_loose on images (created_at) where num_nonnulls(message_id, topic_id, reply_id, community_id) = 0;
-- Mensagem só com imagem: o texto pode ser vazio (a API exige texto ou imagem).
alter table messages drop constraint messages_body_check;
alter table messages add constraint messages_body_check check (length(body) <= 4000);
-- Tabelas criadas depois do papel lobby_app não herdam as permissões dele.
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select, insert, update, delete on images to lobby_app;
  end if;
end $$;
