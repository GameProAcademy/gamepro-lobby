import { describe, expect, it } from 'vitest';
import { LOCALES } from './index';
import { PASS_KEYS, PASS_SUBJECTS, passFor, passUrl, saysCs2 } from './pass';

describe('indicação do Passe', () => {
  it('segue o assunto da conversa nos cinco idiomas', () => {
    const cases: [string, string][] = [
      ['Como revisar minha demo?', 'demos'],
      ['Aquela smoke da janela na Mirage', 'utility'],
      ['Minha mira treme no duelo', 'aim'],
      ['Qual DPI vocês usam', 'setup'],
      ['Como segurar o B da Inferno', 'maps'],
      ['Quando forçar? Economia do round 2', 'economy'],
      ['Presa no mesmo nível da Faceit', 'rank'],
      ['Procuro IGL para campeonato', 'team'],
      ['Je tilt à chaque partie', 'mindset'],
      ['¿Cómo mejorar la puntería?', 'aim'],
      ['How do I climb Premier?', 'rank'],
      ['Quero começar no YouTube', 'creator'],
    ];
    for (const [text, subject] of cases) expect([text, passFor('cs2', text)]).toEqual([text, subject]);
  });
  it('palavra dentro de outra não conta', () => {
    expect(passFor('valorant', 'miragem, maple, estreamento')).toBeNull();
  });
  it('fora de CS2 só indica o que serve para qualquer jogo', () => {
    expect(passFor('valorant', 'minha mira e a smoke')).toBeNull();
    expect(passFor(null, 'bom dia')).toBeNull();
    expect(passFor('lol', 'fico com tilt')).toBe('mindset');
  });
  it('CS2 sem assunto claro reveza, e o mesmo lugar mostra sempre a mesma', () => {
    const seen = new Set([0, 1, 2, 3, 4].map((n) => passFor('cs2', 'bom dia', n)));
    expect(seen.size).toBe(5);
    expect(passFor('cs2', 'bom dia', 7)).toBe(passFor('cs2', 'bom dia', 7));
  });
  it('o primeiro texto com assunto manda', () => {
    expect(passFor('cs2', ['Smoke da Mirage', 'meu time perdeu e quero a demo'])).toBe('utility');
  });
  it('fica quieto em conversa de sofrimento', () => {
    expect(passFor('cs2', ['Parei no rank', 'estou com depressão'])).toBeNull();
    expect(passFor('cs2', 'ando com muita ansiedade')).toBeNull();
  });
  it('percebe quando a pergunta é de CS2', () => {
    expect(saysCs2('como melhorar no CS2?')).toBe(true);
    expect(saysCs2('counter-strike')).toBe(true);
    expect(saysCs2('discos de vinil')).toBe(false);
  });
  it('leva à página do produto certo, no idioma da pessoa, com a origem marcada', () => {
    const url = new URL(passUrl('demos', 'pt-BR', 'topic'));
    expect(url.origin + url.pathname).toBe('https://gamepro.gg/pt-br/analise-cs2/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      utm_source: 'gamepro_lobby',
      utm_medium: 'app',
      utm_campaign: 'passe_insights',
      utm_content: 'topic_demos_pt-br',
    });
    for (const k of PASS_KEYS)
      for (const l of LOCALES)
        expect(passUrl(k, l, 'x')).toMatch(
          new RegExp(
            `^https://gamepro.gg/${l.toLowerCase()}/[a-z0-9-]+/\\?.*passe_${PASS_SUBJECTS[k].product}`,
          ),
        );
  });
});
