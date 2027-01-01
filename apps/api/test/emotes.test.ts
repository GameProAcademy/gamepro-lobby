import { EMOTES } from '@lobby/shared';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const DIR = new URL('../../web/public/emotes/', import.meta.url);

describe('desenhos dos pacotes', () => {
  it('cada emoji do catálogo tem o seu desenho, e nenhum desenho sobra', () => {
    expect(readdirSync(DIR).sort()).toEqual([...EMOTES.keys()].map((id) => `${id}.svg`).sort());
  });
  it('desenho não traz script nem endereço de fora, e respeita movimento reduzido', () => {
    for (const id of EMOTES.keys()) {
      const svg = readFileSync(new URL(`${id}.svg`, DIR), 'utf8');
      expect(svg).not.toMatch(/<script|href|url\(|\son\w+=/);
      expect(svg).toContain('prefers-reduced-motion');
      expect(svg).toContain('#still:target');
    }
  });
});
