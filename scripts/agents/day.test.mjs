import assert from 'node:assert/strict';
import test from 'node:test';
import { dayOf, localeOf, reserve, startOf } from './day.mjs';
import { CASTS } from './people.mjs';

const brt = (d, h, m = 0) => Date.UTC(2026, 11, d, h + 3, m);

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
test('a reserva só vale depois da hora do dia e antes do fim do bloco', () => {
  assert.equal(reserve(brt(30, 18, 30)), false, 'no meio da rodada');
  assert.equal(reserve(brt(30, 19, 0)), true);
  assert.equal(reserve(brt(30, 23, 30)), false);
  assert.equal(reserve(brt(31, 2, 0)), false, 'madrugada');
  assert.equal(reserve(brt(31, 20, 0)), false, 'antes da hora do dia 31');
  assert.equal(reserve(brt(31, 21, 20)), true);
});
test('cinco turmas de 24, sem apelido repetido', () => {
  const all = Object.values(CASTS).flat();
  assert.equal(all.length, 120);
  for (const k of ['sub', 'handle']) assert.equal(new Set(all.map((p) => p[k])).size, 120);
  for (const c of Object.values(CASTS)) assert.equal(new Set(c.map((p) => p.name)).size, 24);
  assert.ok(all.every((p) => /^[a-z0-9_]{3,24}$/.test(p.handle)));
});
