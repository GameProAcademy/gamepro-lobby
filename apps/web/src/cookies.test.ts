import { describe, expect, it } from 'vitest';
import { campaign, readChoice, screenOf } from './cookies';

describe('cookies', () => {
  it('sem resposta, nada é medido; da versão por país só vale a recusa', () => {
    expect(readChoice(null, '')).toBeNull();
    expect(readChoice('granted', '')).toBe('granted');
    expect(readChoice('denied', '')).toBe('denied');
    expect(readChoice(null, 'a=1; gp_consent=denied; b=2')).toBe('denied');
    expect(readChoice(null, 'gp_consent=granted')).toBeNull();
    expect(readChoice('granted', 'gp_consent=denied')).toBe('granted');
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
