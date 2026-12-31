-- Medalhas e contagem de conquistas ao lado do XP, para o ranking geral não recontar tudo a cada visita.
-- Só acrescenta. Para voltar: o código anterior ignora as colunas; o tipo novo de comemoração só é gravado pelo código novo.
alter table user_progress
  add column achievements int not null default 0 check (achievements >= 0),
  -- 0 nenhuma, 1 bronze, 2 prata, 3 ouro, 4 diamante. Faixas em MEDALS (packages/shared).
  add column medal smallint not null default 0 check (medal between 0 and 4);
create index user_progress_achievements on user_progress (achievements desc, xp desc);
create index user_progress_medals on user_progress (medal desc, achievements desc, xp desc);

alter table celebrations drop constraint celebrations_kind_check;
alter table celebrations add constraint celebrations_kind_check check (kind in ('xp','level','achievement','medal'));

-- Quem já tem conquistas recebe a medalha agora. Membro Fundador só entra na conta de quem o tem: ele tem prazo para acabar.
with goals as (
  select x.id from unnest(array['first_step','social_player','first_topic','talker','community_builder','helpful_player',
                                'team_finder','event_hunter','game_explorer','veteran','founding_member']) as x(id)
   where not exists (select 1 from achievement_rules r where r.id = x.id and not r.active)
), won as (
  select a.user_id, count(*)::int as everything,
         count(g.id)::numeric / greatest((select count(*) from goals where id <> 'founding_member')
           + count(g.id) filter (where g.id = 'founding_member'), 1) as share
    from achievement_unlocks a left join goals g on g.id = a.achievement_id group by 1
)
update user_progress p set achievements = w.everything,
       medal = case when w.share >= 1 then 4 when w.share >= 0.85 then 3 when w.share >= 0.7 then 2 when w.share > 0.5 then 1 else 0 end
  from won w where w.user_id = p.user_id;
