-- Conversa a partir de uma mensagem: toda resposta aponta para a primeira mensagem da conversa.
alter table messages add column thread_id bigint references messages (id);
with recursive up as (
  select id, reply_to as root from messages where reply_to is not null
  union all
  select up.id, m.reply_to from up join messages m on m.id = up.root where m.reply_to is not null
)
update messages m set thread_id = r.root from (select id, min(root) as root from up group by id) r where r.id = m.id;
create index messages_thread on messages (thread_id, id) where thread_id is not null;

-- Contas em outros serviços. Guarda serviço e nome, nunca um endereço livre.
alter table users add column links jsonb not null default '{}';
