import { describe, expect, it } from 'vitest';
import { campaign, measures, readChoice, regionOf, screenOf } from './cookies';

describe('cookies', () => {
  it('pergunta antes na Europa e quando não sabe o país', () => {
    for (const cc of ['PT', 'FR', 'ES', 'GB', 'CH', 'NO', 'RE'])
      expect(regionOf(`ip=1\nloc=${cc}\n`), cc).toBe('ask');
    for (const bad of ['', 'loc=XX\n', 'loc=T1\n', '<html>']) expect(regionOf(bad), bad).toBe('ask');
    for (const cc of ['BR', 'US', 'MX', 'AO']) expect(regionOf(`ip=1\nloc=${cc}\n`), cc).toBe('open');
  });
  it('a escolha da pessoa vale mais que o país', () => {
    expect(readChoice('a=1; gp_consent=denied; b=2')).toBe('denied');
    expect(readChoice('gp_consent=granted.marketing')).toBe('granted');
    expect(readChoice('xgp_consent=granted')).toBeNull();
    expect(measures({ choice: null, region: null })).toBe(false);
    expect(measures({ choice: null, region: 'ask' })).toBe(false);
    expect(measures({ choice: null, region: 'open' })).toBe(true);
    expect(measures({ choice: 'denied', region: 'open' })).toBe(false);
    expect(measures({ choice: 'granted', region: 'ask' })).toBe(true);
  });
  it('nenhum id, perfil, convite ou busca sai do Lobby', () => {
    expect(screenOf('/')).toBe('/');
    expect(screenOf('/chat/8812')).toBe('/chat/:id');
    expect(screenOf('/u/alice')).toBe('/u/:id');
    expect(screenOf('/invite/segredo')).toBe('/invite/:id');
    expect(screenOf('/c/time-secreto/chat/5')).toBe('/c/:id');
    expect(screenOf('/play/matches')).toBe('/play/matches');
    expect(screenOf('/watch/room/9')).toBe('/watch/room');
    expect(screenOf('/qualquer-coisa')).toBe('/other');
    expect(campaign('?q=segredo&utm_source=ig&token=x')).toBe('?utm_source=ig');
    expect(campaign('?q=segredo')).toBe('');
  });
});
