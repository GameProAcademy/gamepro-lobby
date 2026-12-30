// Que turma joga hoje e a que horas. Sem banco e sem dependência: a hora errada não acorda nada.
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const ORDER = ['pt-BR', 'pt-PT', 'es', 'en', 'fr'];
const FIRST = Date.UTC(2026, 11, 30);
/** O bloco vai das 18h à meia-noite de Brasília. O dia vira às 6h, para um atraso do GitHub não trocar a turma. */
const OPENS = 18;
const HOURS = 5;
const mod = (a, b) => ((a % b) + b) % b;

export const dayOf = (at) => Math.floor((at - 9 * 3600_000 - FIRST) / 864e5);
export const localeOf = (day) => ORDER[mod(day, ORDER.length)];
/** Início do dia, em minutos depois da meia-noite de Brasília. Nunca repete a hora da véspera e, no ciclo seguinte, cada idioma muda de hora. */
export const startOf = (day) =>
  (OPENS + mod(day * 2 + Math.floor(day / 5), HOURS)) * 60 + 7 + mod(day * 17, 40);

/** Quem dispara no horário é um pedido manual (workflow_dispatch). O cron do GitHub atrasa horas neste repositório, então é
 *  só reserva: vale o relógio, e só depois que a rodada do dia já deveria ter terminado. Se ela já houve, run.mjs não repete. */
export function reserve(at) {
  const day = dayOf(at);
  const minutes = Math.floor((at - 3 * 3600_000 - FIRST - day * 864e5) / 60_000);
  return minutes >= startOf(day) + 45 && minutes < 24 * 60 - 40;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const now = Date.now();
  const late = process.env.EVENT === 'schedule';
  const go = !late || reserve(now);
  console.log(`Turma ${localeOf(dayOf(now))}: ${go ? 'pode começar' : 'não é a hora da reserva'}.`);
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `go=${go}\nlate=${late}\n`);
}
