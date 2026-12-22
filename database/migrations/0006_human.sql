-- Quem passou pela verificação contra robôs publica sem repetir até esta data.
alter table users add column human_until timestamptz;
