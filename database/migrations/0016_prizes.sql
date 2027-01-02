-- Comemoração de prêmio (30 dias no Buks Space ao completar metade das conquistas).
-- Só amplia a lista de tipos. Para voltar: o código anterior não grava este tipo e a lista maior não o atrapalha.
alter table celebrations drop constraint celebrations_kind_check;
alter table celebrations add constraint celebrations_kind_check check (kind in ('xp','level','achievement','medal','prize'));
