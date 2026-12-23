-- GIF escolhido no provedor (KLIPY). Só a referência: o arquivo nunca passa pelo Lobby nem fica guardado aqui.
alter table messages add column gif jsonb check (gif is null or (jsonb_typeof(gif) = 'object' and length(gif::text) <= 1200));
