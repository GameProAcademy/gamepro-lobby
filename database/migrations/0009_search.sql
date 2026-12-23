-- Busca sem diferença de acento nem de maiúscula: "tatica" acha "Tática".
create extension if not exists unaccent with schema public;
-- Imutável de propósito: o dicionário é fixo, e índice e coluna gerada exigem isso.
create function fold(value text) returns text language sql immutable parallel safe strict
  as $$ select lower(public.unaccent('public.unaccent'::regdictionary, value)) $$;
-- Todas as palavras precisam aparecer, cada uma podendo estar pela metade. Usa o mesmo separador do índice.
create function find_words(value text) returns tsquery language sql immutable parallel safe strict
  as $$ select to_tsquery('simple', coalesce(string_agg('''' || replace(replace(w.lexeme, '\', '\\'), '''', '''''') || ''':*', ' & '), ''))
          from unnest(to_tsvector('simple', public.fold(value))) w $$;

-- Dado derivado de título e texto: recalculado aqui, nada se perde.
alter table topics drop column search;
alter table topics add column search tsvector
  generated always as (to_tsvector('simple', public.fold(title || ' ' || body))) stored;
create index topics_search on topics using gin (search);
drop index users_name_trgm;
create index users_name_trgm on users using gin (public.fold(handle || ' ' || display_name) gin_trgm_ops);
