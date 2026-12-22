import { expect, it } from 'vitest';
import { levelForXp, pickLocale, tierForLevel, xpForLevel } from './index';

it('nível e XP são inversos exatos em toda a curva', () => {
  for (let l = 1; l <= 200; l++) {
    expect(levelForXp(xpForLevel(l))).toBe(l);
    if (l > 1) expect(levelForXp(xpForLevel(l) - 1)).toBe(l - 1);
  }
});
it('faixa acompanha o nível', () => {
  expect(tierForLevel(1).id).toBe('rookie');
  expect(tierForLevel(10).id).toBe('striker');
  expect(tierForLevel(999).id).toBe('legend');
});
it('idioma: exato, base e padrão inglês', () => {
  expect(pickLocale(['pt-PT', 'en'])).toBe('pt-PT');
  expect(pickLocale(['pt'])).toBe('pt-BR');
  expect(pickLocale(['es-AR'])).toBe('es');
  expect(pickLocale(['de', 'ja'])).toBe('en');
});
