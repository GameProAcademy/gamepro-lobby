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

/** `cron` é a linha que disparou: vale o horário marcado, não o real, que o GitHub atrasa. */
export function plan(cron, at) {
  const day = dayOf(at);
  const start = startOf(day);
  const hour = mod(Number(cron.split(' ')[1]) - 3, 24);
  const due = FIRST + day * 864e5 + (start + 180) * 60_000;
  if (hour === Math.floor(start / 60)) return { go: true, late: false, wait: Math.max(0, due - at) };
  // Uma hora depois, só para o caso de o GitHub ter pulado a primeira. Quem confere se já houve é o run.mjs.
  if (hour === Math.floor(start / 60) + 1) return { go: true, late: true, wait: 0 };
  return { go: false, late: false, wait: 0 };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const now = Date.now();
  // Disparo manual não tem cron: começa na hora.
  const p = process.env.SCHEDULE ? plan(process.env.SCHEDULE, now) : { go: true, late: false, wait: 0 };
  console.log(
    `Turma ${localeOf(dayOf(now))}: ${p.go ? `começa em ${Math.round(p.wait / 60_000)} min` : 'não é a hora de hoje'}.`,
  );
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `go=${p.go}\nlate=${p.late}\n`);
  await new Promise((r) => setTimeout(r, p.wait));
}
