import { DurableObject } from 'cloudflare:workers';
import { emoteOf, ownsEmote, REACTIONS } from '@lobby/shared';
import type { Env } from './env';
import { remind } from './reminders';

/**
 * Tempo real com WebSocket Hibernation. O Postgres é a verdade; estes objetos só distribuem eventos já
 * persistidos e estado efêmero (digitando/presença), sem consultar o banco — assim o Neon pode dormir.
 */
interface Who {
  id: string;
  name: string;
  /** Nível e Passe ao entrar: decidem quais emojis de pacote a pessoa manda ao vivo. */
  level?: number;
  pass?: boolean;
  /** Como a pessoa escolheu aparecer, e se só amigos podem saber. */
  presence?: string;
  hidden?: boolean;
  askedAt?: number;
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
      pass: req.headers.get('x-lobby-pass') === '1',
      presence: req.headers.get('x-lobby-presence') ?? 'online',
      hidden: req.headers.get('x-lobby-hidden') === '1',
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
      if (special && !ownsEmote(special, { level: who.level ?? 1, pass: who.pass === true })) return;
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
    const id = this.who()?.id ?? userId;
    for (const ws of this.live()) ws.close(4001, 'reauth');
    await this.board()?.leave(id);
    const rooms = Object.keys((await this.ctx.storage.get<Record<string, number>>('rooms')) ?? {});
    await this.ctx.storage.delete('rooms');
    await Promise.allSettled(rooms.map(async (r) => this.env.ROOMS?.getByName(r).reauth(userId)));
  }
  private board = () => this.env.BOARD?.getByName('all');
  private who = () => this.live()[0]?.deserializeAttachment() as Who | undefined;
  protected override joined(): void {
    const who = this.who();
    if (who) this.ctx.waitUntil(this.beat(who));
  }
  private async beat(who: Who): Promise<void> {
    await this.board()?.beat(who.id, who.presence ?? 'online', who.hidden ?? false);
  }
  /** Mudou nas configurações: vale na hora, sem reconectar. */
  async mark(presence: string, hidden: boolean): Promise<void> {
    for (const ws of this.live())
      ws.serializeAttachment({ ...(ws.deserializeAttachment() as Who), presence, hidden });
    const who = this.who();
    if (who) await this.beat(who);
  }
  /** A única coisa que o aparelho pergunta: quem está online. A pergunta também diz que ele continua aqui. */
  override async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (raw !== 'online') return ws.close(1008, 'policy');
    const who = ws.deserializeAttachment() as Who;
    if (who.askedAt && Date.now() - who.askedAt < 2000) return;
    ws.serializeAttachment({ ...who, askedAt: Date.now() });
    await this.beat(who);
    const users = (await this.board()?.list()) ?? {};
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'online', users }));
  }
  override async webSocketClose(ws: WebSocket): Promise<void> {
    const who = ws.deserializeAttachment() as Who;
    if (!this.live().some((x) => x !== ws)) await this.board()?.leave(who.id);
  }
}

/** Quanto vale um sinal de vida. O aparelho dá um a cada dois minutos; celular congelado some sozinho. */
const ONLINE = 5 * 60_000;
/**
 * O quadro de quem está online, um só para o Lobby inteiro. Não usa o Postgres, para ele poder dormir, e guarda em disco
 * porque a memória se perde quando o objeto hiberna.
 */
export class Board extends DurableObject<Env> {
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.storage.sql.exec(
      'create table if not exists seen (id text primary key, presence text not null, hidden integer not null, until integer not null) without rowid',
    );
  }
  beat(id: string, presence: string, hidden: boolean): void {
    // Invisível é como estar fora: nem entra no quadro.
    if (presence === 'invisible') return this.leave(id);
    this.ctx.storage.sql.exec(
      'insert into seen values (?, ?, ?, ?) on conflict (id) do update set presence = excluded.presence, hidden = excluded.hidden, until = excluded.until',
      id,
      presence,
      hidden ? 1 : 0,
      Date.now() + ONLINE,
    );
  }
  leave(id: string): void {
    this.ctx.storage.sql.exec('delete from seen where id = ?', id);
  }
  /** Para qualquer pessoa conectada: perfil privado fica de fora. */
  list(): Record<string, string> {
    this.ctx.storage.sql.exec('delete from seen where until < ?', Date.now());
    return this.read('where hidden = 0 order by until desc limit 3000');
  }
  /** Para amigos e para a própria pessoa: vale também o perfil privado. */
  of(ids: string[]): Record<string, string> {
    const all = this.read('where until >= ?', Date.now());
    return Object.fromEntries(ids.flatMap((id) => (all[id] ? [[id, all[id]]] : [])));
  }
  private read(where: string, ...args: number[]): Record<string, string> {
    return Object.fromEntries(
      this.ctx.storage.sql
        .exec<{ id: string; presence: string }>(`select id, presence from seen ${where}`, ...args)
        .toArray()
        .map((r) => [r.id, r.presence]),
    );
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
