-- Respostas entram na busca geral, com as mesmas regras de acento e começo de palavra dos tópicos.
-- Dado derivado do texto: nada é alterado nem perdido.
alter table replies add column search tsvector
  generated always as (to_tsvector('simple', public.fold(body))) stored;
create index replies_search on replies using gin (search);
