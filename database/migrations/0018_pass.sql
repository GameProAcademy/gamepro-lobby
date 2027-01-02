-- Passe GamePro: o GamePro ID avisa quem tem. 'subscriber' assina (ou é a administração); 'access' tem acesso liberado sem assinar.
-- `pass_version` é a ordem do aviso: um aviso atrasado nunca desfaz um mais novo.
-- Só acrescenta. Para voltar: o código anterior não lê estas colunas, e elas podem ficar.
alter table users
  add column pass text check (pass in ('access','subscriber')),
  add column pass_version bigint not null default 0;

-- O prêmio do Buks Space passou a valer desde a primeira conquista: quem já tem uma recebe o aviso agora, uma vez só.
with lucky as (
  select distinct k.user_id from achievement_unlocks k join users u on u.id = k.user_id
   where u.iss <> 'deleted' and not u.automated
     and not exists (select 1 from celebrations c where c.user_id = k.user_id and c.kind = 'prize')
), popped as (
  insert into celebrations (user_id, kind, payload) select user_id, 'prize', '{"prize":"books"}' from lucky
)
insert into notifications (user_id, category, link, data, dedupe_key)
select user_id, 'achievement', '/progress/emotes', '{"prize":"books"}', 'prize:books' from lucky l
 where not exists (select 1 from notification_prefs p where p.user_id = l.user_id and p.category = 'achievement' and not p.enabled)
on conflict (user_id, dedupe_key) do nothing;
