import pg from 'pg';

// int8 cabe em Number com folga (ids sequenciais); evita ids como texto na API.
pg.types.setTypeParser(20, Number);

export type Row = Record<string, unknown>;
export interface Db {
  q<T extends object = Row>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T extends object = Row>(sql: string, params?: unknown[]): Promise<T | undefined>;
  /** Transação; chamadas aninhadas reaproveitam a transação aberta. */
  tx<R>(fn: (db: Db) => Promise<R>): Promise<R>;
}

function wrap(client: pg.Client, inTx: boolean): Db {
  const db: Db = {
    async q<T extends object>(sql: string, params: unknown[] = []) {
      return (await client.query(sql, params)).rows as T[];
    },
    async one<T extends object>(sql: string, params: unknown[] = []) {
      return (await db.q<T>(sql, params))[0];
    },
    async tx(fn) {
      if (inTx) return fn(db);
      await client.query('begin');
      try {
        const out = await fn(wrap(client, true));
        await client.query('commit');
        return out;
      } catch (err) {
        await client.query('rollback');
        throw err;
      }
    },
  };
  return db;
}

/** Uma conexão por requisição (Workers não compartilham sockets entre requisições; use a URL com pooler). */
export async function connect(url: string): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new pg.Client({ connectionString: url, connectionTimeoutMillis: 10_000 });
  await client.connect();
  return { db: wrap(client, false), close: () => client.end() };
}
