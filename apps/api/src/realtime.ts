import { DurableObject } from 'cloudflare:workers';
import { emoteOf, REACTIONS } from '@lobby/shared';
import type { Env } from './env';
import { remind } from './reminders';

/**
 * Tempo real com WebSocket Hibernation. O Postgres é a verdade; estes objetos só distribuem eventos já
 * persistidos e estado efêmero (digitando/presença), sem consultar o banco — assim o Neon pode dormir.
 */
interface Who {
  id: string;
  name: string;
  /** Nível ao entrar: decide quais emojis de pacote a pessoa manda ao vivo. */
  level?: number;
  typingAt?: number;
  reactedAt?: number;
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
      level: Number(req.headers.get('x-lobby-level')) || 1,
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
  /** Pessoas com a sala aberta agora, sem tocar no banco. */
  count(): number {
    return new Set(this.live().map((ws) => (ws.deserializeAttachment() as Who).id)).size;
  }
  /** A sessão acabou ou mudou: o cliente reconecta e o Worker confere tudo de novo. */
  reauth(userId: string): void {
    for (const ws of this.live(userId)) ws.close(4001, 'reauth');
  }
  protected override joined(): void {
    this.presence();
  }
  private told = 0;
  private waiting = false;
  /** No máximo um aviso por segundo: com a sala cheia, um por entrada seria a lista inteira para todos a cada pessoa. */
  private presence(except?: WebSocket): void {
    if (this.waiting) return;
    const wait = this.told + 1000 - Date.now();
    if (wait > 0) {
      this.waiting = true;
      setTimeout(() => {
        this.waiting = false;
        this.presence();
      }, wait);
      return;
    }
    this.told = Date.now();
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
    // Do cliente só entram sinais que não são guardados: "digitando" e reação ao vivo (lista fixa de emojis e pacotes do nível).
    // Mensagens entram por HTTP, onde há validação e gravação.
    const sent = typeof raw === 'string' && raw.startsWith('react:') ? raw.slice(6) : '';
    const special = emoteOf(sent);
    const emoji = special?.face ? sent : REACTIONS.find((e) => e === sent);
    if (raw !== 'typing' && !emoji) return ws.close(1008, 'policy');
    const who = ws.deserializeAttachment() as Who;
    if (who.exp < Date.now()) return ws.close(4001, 'reauth');
    if (emoji) {
      if (special && (who.level ?? 1) < special.level) return;
      if (who.reactedAt && Date.now() - who.reactedAt < 700) return;
      ws.serializeAttachment({ ...who, reactedAt: Date.now() });
      return this.send({ t: 'cheer', emoji });
    }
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
  /** Salas abertas pela pessoa, para alcançá-las quando a sessão acaba. Nenhuma conexão passa do TTL sem reautorizar. */
  async entered(room: string): Promise<void> {
    const now = Date.now();
    const rooms = Object.entries((await this.ctx.storage.get<Record<string, number>>('rooms')) ?? {});
    const kept = Object.fromEntries(rooms.filter(([, until]) => until > now));
    await this.ctx.storage.put('rooms', { ...kept, [room]: now + TTL + 60_000 });
  }
  /** Fecha tudo o que a pessoa tem aberto. Quem ainda tem sessão válida volta sozinho; quem não tem, não volta. */
  async reauth(userId: string): Promise<void> {
    for (const ws of this.live()) ws.close(4001, 'reauth');
    const rooms = Object.keys((await this.ctx.storage.get<Record<string, number>>('rooms')) ?? {});
    await this.ctx.storage.delete('rooms');
    await Promise.allSettled(rooms.map(async (r) => this.env.ROOMS?.getByName(r).reauth(userId)));
  }
  online(): boolean {
    return this.live().length > 0;
  }
  override webSocketMessage(ws: WebSocket): void {
    ws.close(1008, 'policy');
  }
}

/** Um por evento: acorda uma vez para avisar os participantes. */
export class Clock extends DurableObject<Env> {
  async wake(eventId: string, at: number): Promise<void> {
    await this.ctx.storage.put('event', eventId);
    await this.ctx.storage.setAlarm(at);
  }
  override async alarm(): Promise<void> {
    // Se falhar, o runtime repete o alarme sozinho; os avisos não duplicam.
    const id = await this.ctx.storage.get<string>('event');
    if (id) await remind(this.env, id);
    await this.ctx.storage.deleteAll();
  }
}
