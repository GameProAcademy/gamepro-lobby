import assert from 'node:assert/strict';
import test from 'node:test';
import { dayOf, localeOf, plan, startOf } from './day.mjs';
import { CASTS } from './people.mjs';

const brt = (d, h, m = 0) => Date.UTC(2026, 11, d, h + 3, m);
const cron = (h) => `3 ${(h + 3) % 24} * * *`;

test('um idioma por dia, na ordem pedida, e recomeça', () => {
  const days = [30, 31, 32, 33, 34, 35].map((d) => localeOf(dayOf(brt(d, 20))));
  assert.deepEqual(days, ['pt-BR', 'pt-PT', 'es', 'en', 'fr', 'pt-BR']);
  assert.equal(localeOf(dayOf(brt(31, 1))), 'pt-BR', 'atraso depois da meia-noite troca a turma');
});
test('cada dia começa em outra hora, sempre dentro do bloco', () => {
  for (let d = 0; d < 60; d++) {
    assert.ok(startOf(d) >= 18 * 60 && startOf(d) + 35 < 24 * 60, `dia ${d}`);
    assert.notEqual(Math.floor(startOf(d) / 60), Math.floor(startOf(d + 1) / 60));
  }
});
test('só um horário do dia abre, com a reserva logo depois', () => {
  for (let d = 0; d < 20; d++) {
    const at = (h) => brt(30 + d, h, 3);
    const plans = [18, 19, 20, 21, 22, 23].map((h) => plan(cron(h), at(h)));
    assert.equal(plans.filter((p) => p.go && !p.late).length, 1);
    assert.equal(plans.filter((p) => p.late).length, 1);
    const main = plans.find((p) => p.go && !p.late);
    assert.ok(main.wait > 0 && main.wait <= 45 * 60_000, `espera ${main.wait}`);
  }
  assert.equal(plan(cron(18), brt(30, 19, 30)).wait, 0, 'atrasado começa na hora');
});
test('cinco turmas de 24, sem apelido repetido', () => {
  const all = Object.values(CASTS).flat();
  assert.equal(all.length, 120);
  for (const k of ['sub', 'handle']) assert.equal(new Set(all.map((p) => p[k])).size, 120);
  for (const c of Object.values(CASTS)) assert.equal(new Set(c.map((p) => p.name)).size, 24);
  assert.ok(all.every((p) => /^[a-z0-9_]{3,24}$/.test(p.handle)));
});
