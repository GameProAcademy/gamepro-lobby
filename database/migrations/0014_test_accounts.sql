-- Contas automáticas do teste beta. Só acrescenta. Para voltar: o código anterior ignora estas colunas e a tabela.
alter table users
  add column automated boolean not null default false,
  -- Quando a administração avisou a pessoa de que há contas automáticas. Sem aviso, elas não falam com a pessoa.
  add column told_at timestamptz;
create index users_automated on users (id) where automated;

alter table platform
  add column agents_on boolean not null default true,
  add column agents_day_usd numeric(6,2) not null default 4 check (agents_day_usd between 0 and 4),
  -- Vazio até a primeira rodada, que marca sete dias.
  add column agents_until timestamptz;

-- Uma linha por rodada. `detail` tem contagens e erros por rota, nunca o que foi escrito.
create table agent_runs (
  id bigint generated always as identity primary key,
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  turns int not null default 0,
  actions int not null default 0,
  failures int not null default 0,
  cost_usd numeric(10,5) not null default 0,
  detail jsonb not null default '{}'
);
create index agent_runs_started on agent_runs (started_at desc);
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'lobby_app') then
    grant select on agent_runs to lobby_app;
  end if;
end $$;
