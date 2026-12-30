import type { Hono } from 'hono';
import { z } from 'zod';
import { audit, mustStaff } from '../access';
import { body, me, notFound, USER_CARD, uuid, writer, type App } from '../http';

/** Contas automáticas do teste beta: quem roda é o workflow `agentes.yml`; aqui a administração acompanha e desliga. */
export function agentRoutes(app: Hono<App>) {
  app.get('/api/admin/agents', async (c) => {
    mustStaff(me(c), 'admin');
    const db = c.get('db');
    const state = await db.one<{ on: boolean; usd: number; until: string | null }>(
      'select agents_on as "on", agents_day_usd::float as usd, agents_until as until from platform',
    );
    return c.json({
      ...state,
      ...(await db.one(
        `select (select count(*) from users where automated)::int as accounts,
                (select coalesce(sum(cost_usd), 0) from agent_runs
                  where started_at >= date_trunc('day', now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')::float as today,
                (select coalesce(sum(cost_usd), 0) from agent_runs)::float as total`,
      )),
      runs: await db.q(
        `select id, started_at, ended_at, turns, actions, failures, cost_usd::float as cost, detail from agent_runs order by id desc limit 24`,
      ),
      // Pessoas reais ainda sem aviso: as contas automáticas não falam com elas.
      waiting: await db.q(
        `select ${USER_CARD('u')} as card, u.created_at from users u
          where not u.automated and u.told_at is null and u.staff_role is null and u.iss <> 'deleted' order by u.created_at desc limit 50`,
      ),
    });
  });

  app.put('/api/admin/agents', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const { on } = await body(c, z.object({ on: z.boolean() }));
    await c.get('db').tx(async (db) => {
      // Desligar encerra as sessões e bloqueia todas de uma vez. O que escreveram e curtiram fica.
      await db.q(
        'update platform set agents_on = $1, agents_until = case when $1 then null else agents_until end',
        [on],
      );
      await db.q(
        `update users set suspended_until = case when $1 then null else now() + interval '10 years' end where automated`,
        [on],
      );
      if (!on)
        for (const t of ['sessions', 'availability'])
          await db.q(`delete from ${t} where user_id in (select id from users where automated)`);
      await audit(db, user, on ? 'agents.on' : 'agents.off', 'platform');
    });
    return c.json({ ok: true });
  });

  app.put('/api/admin/agents/told/:id', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const { told } = await body(c, z.object({ told: z.boolean() }));
    const id = uuid(c.req.param('id'));
    await c.get('db').tx(async (db) => {
      const row = await db.one(
        `update users set told_at = case when $2 then now() end where id = $1 and not automated and iss <> 'deleted' returning 1 as ok`,
        [id, told],
      );
      if (!row) throw notFound();
      await audit(db, user, told ? 'agents.told' : 'agents.untold', id);
    });
    return c.json({ ok: true });
  });
}
