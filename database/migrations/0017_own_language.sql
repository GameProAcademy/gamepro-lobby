-- "Ver só no meu idioma": escolha da pessoa e idioma guardado em cada publicação.
-- Só acrescenta. Para voltar: o código anterior ignora as colunas; o gatilho continua preenchendo sem atrapalhar.
alter table users add column own_language boolean not null default false;

alter table communities add column lang text;
alter table topics add column lang text;
alter table replies add column lang text;
alter table messages add column lang text;
alter table events add column lang text;
alter table watch_parties add column lang text;

-- O idioma é o de quem publicou, na hora em que publicou: trocar de idioma depois não muda o que já foi escrito.
create function stamp_lang() returns trigger language plpgsql as $$
begin
  if new.lang is null then
    select locale into new.lang from users where id = (to_jsonb(new) ->> tg_argv[0])::uuid;
  end if;
  return new;
end $$;
create trigger stamp_lang before insert on communities for each row execute function stamp_lang('owner_id');
create trigger stamp_lang before insert on topics for each row execute function stamp_lang('author_id');
create trigger stamp_lang before insert on replies for each row execute function stamp_lang('author_id');
create trigger stamp_lang before insert on messages for each row execute function stamp_lang('author_id');
create trigger stamp_lang before insert on events for each row execute function stamp_lang('host_id');
create trigger stamp_lang before insert on watch_parties for each row execute function stamp_lang('host_id');

-- O que já existe recebe o idioma atual de quem escreveu, a melhor informação que há.
update communities x set lang = u.locale from users u where u.id = x.owner_id;
update topics x set lang = u.locale from users u where u.id = x.author_id;
update replies x set lang = u.locale from users u where u.id = x.author_id;
update messages x set lang = u.locale from users u where u.id = x.author_id;
update events x set lang = u.locale from users u where u.id = x.host_id;
update watch_parties x set lang = u.locale from users u where u.id = x.host_id;
