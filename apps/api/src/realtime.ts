import { DurableObject } from 'cloudflare:workers';
import type { Env } from './env';

/**
 * Tempo real com WebSocket Hibernation. O Postgres é a verdade; estes objetos só distribuem eventos já
 * persistidos e estado efêmero (digitando/presença), sem consultar o banco — assim o Neon pode dormir.
 */
interface Who {
  id: string;
  name: string;
  typingAt?: number;
  /** Reautorização obrigatória: depois disso o cliente reconecta e passa de novo pela checagem do Worker. */
  exp: number;
}
const TTL = 30 * 60_000;
const MAX_PER_USER = 5;

abstract class Sockets extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  /** Só o Worker chega aqui, com identidade já verificada nos cabeçalhos internos. */
  override fetch(req: Request): Response {
    const id = req.headers.get('x-lobby-user');
    if (!id || req.headers.get('upgrade') !== 'websocket') return new Response(null, { status: 400 });
    const mine = this.live(id);
    if (mine.length >= MAX_PER_USER) mine[0]?.close(4008, 'too_many');
    const { 0: client, 1: server } = new WebSocketPair();
    this.ctx.acceptWebSocket(server, [id]);
    const who: Who = {
      id,
      name: decodeURIComponent(req.headers.get('x-lobby-name') ?? ''),
      exp: Date.now() + TTL,
    };
    server.serializeAttachment(who);
    this.joined();
    return new Response(null, { status: 101, webSocket: client });
  }
  protected joined(): void {}
  /** Conexões em fechamento continuam na lista do runtime; escrever nelas lança erro. */
  protected live(userId?: string): WebSocket[] {
    return this.ctx.getWebSockets(userId).filter((ws) => ws.readyState === WebSocket.OPEN);
  }
  send(event: object): void {
    const data = JSON.stringify(event);
    for (const ws of this.live()) {
      const who = ws.deserializeAttachment() as Who;
      if (who.exp < Date.now()) ws.close(4001, 'reauth');
      else ws.send(data);
    }
  }
  /** Perdeu o acesso (saiu, expulso, banido): derruba na hora. */
  kick(userId: string): void {
    for (const ws of this.live(userId)) ws.close(4003, 'forbidden');
  }
}

export class Room extends Sockets {
  protected override joined(): void {
    this.presence();
  }
  private presence(except?: WebSocket): void {
    const users = new Map<string, string>();
    for (const ws of this.live()) {
      if (ws === except) continue;
      const w = ws.deserializeAttachment() as Who;
      users.set(w.id, w.name);
    }
    this.send({
      t: 'presence',
      users: [...users].slice(0, 200).map(([id, name]) => ({ id, name })),
      total: users.size,
    });
  }
  override webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): void {
    // O único comando aceito do cliente é "digitando". Mensagens entram por HTTP, onde há validação e gravação.
    if (raw !== 'typing') return ws.close(1008, 'policy');
    const who = ws.deserializeAttachment() as Who;
    if (who.exp < Date.now()) return ws.close(4001, 'reauth');
    if (who.typingAt && Date.now() - who.typingAt < 2000) return;
    ws.serializeAttachment({ ...who, typingAt: Date.now() });
    const data = JSON.stringify({ t: 'typing', id: who.id, name: who.name });
    for (const other of this.live()) if (other !== ws) other.send(data);
  }
  override webSocketClose(ws: WebSocket): void {
    this.presence(ws);
  }
}

/** Um por usuário: notificações, conquistas e status online. */
export class UserHub extends Sockets {
  online(): boolean {
    return this.live().length > 0;
  }
  override webSocketMessage(ws: WebSocket): void {
    ws.close(1008, 'policy');
  }
}
