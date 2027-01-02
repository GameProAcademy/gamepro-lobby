import { describe, expect, it } from 'vitest';
import {
  codeOf,
  EMOTES,
  ownsEmote,
  emoteOf,
  emotesIn,
  packsBetween,
  PACKS,
  plainEmotes,
  splitEmotes,
} from './emotes';
import { input, TIERS } from './index';

describe('pacotes de emojis', () => {
  it('código cabe na tabela de reações', () => {
    for (const id of EMOTES.keys()) expect(codeOf(id).length).toBeLessThanOrEqual(16);
  });
  it('níveis sempre sobem; do segundo em diante, um por patente', () => {
    const levels = PACKS.filter((p) => p.level > 0).map((p) => p.level);
    expect(levels).toEqual([...levels].sort((a, b) => a - b));
    expect(levels.slice(1)).toEqual(TIERS.slice(1).map((t) => t.from));
  });
  it('separa texto e emoji, e deixa o resto como está', () => {
    expect(splitEmotes('boa :fox-laugh: gg').map((p) => (typeof p === 'string' ? p : p.id))).toEqual([
      'boa ',
      'fox-laugh',
      ' gg',
    ]);
    expect(splitEmotes('às 10:30: :fox-nada: :gato:')).toEqual(['às 10:30: :fox-nada: :gato:']);
    expect(emotesIn(':slime-glhf::slime-wow:').map((e) => e.id)).toEqual(['slime-glhf', 'slime-wow']);
    expect(emoteOf('fox-laugh')).toBeUndefined();
  });
  it('sem desenho, vira emoji comum ou palavra; código cortado some', () => {
    expect(plainEmotes('boa :fox-laugh: :robot-gg:')).toBe('boa 😂 GG');
    expect(plainEmotes('boa :fox-la')).toBe('boa ');
  });
  it('pacote do Passe: nível nenhum abre, só a assinatura', () => {
    const e = emoteOf(':wolf-vip:');
    const fox = emoteOf(':fox-laugh:');
    if (!e || !fox) throw new Error('faltou o desenho');
    expect([ownsEmote(e, { level: 99, pass: false }), ownsEmote(e, { level: 1, pass: true })]).toEqual([
      false,
      true,
    ]);
    expect(ownsEmote(fox, { level: 1, pass: true })).toBe(false);
    expect(PACKS.filter((p) => p.level === 0)).toHaveLength(1);
  });
  it('pular níveis abre todos os pacotes do caminho', () => {
    expect(packsBetween(2, 10).map((p) => p.id)).toEqual(['slime', 'fox', 'robot']);
    expect(packsBetween(10, 11)).toEqual([]);
  });
  it('reação aceita emoji comum e de pacote, mas não figurinha nem invenção', () => {
    const ok = (emoji: string) => input.react.safeParse({ emoji }).success;
    expect([ok('🔥'), ok(':fox-laugh:'), ok(':robot-gg:'), ok(':fox-nada:'), ok('💩')]).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
