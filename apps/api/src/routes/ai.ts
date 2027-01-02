import {
  AI,
  AI_VERDICTS,
  input,
  LOCALES,
  passFor,
  PASS_KEYS,
  PASS_SUBJECTS,
  saysCs2,
  xpForLevel,
} from '@lobby/shared';
import type { Hono } from 'hono';
import { z } from 'zod';
import { aiUser, generate, languageOf, NO_NAMES, sha256, wrap } from '../ai';
import { audit, communityAccess, mustCan, mustRead, mustStaff } from '../access';
import { achievements, metrics, rules } from '../xp';
import { IN_MY_LANGUAGE, body, forbidden, int, me, notFound, writer, type App } from '../http';

/** Texto do modelo: aparado, nunca confiado. */
const line = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform((s) => s.slice(0, max));
const lines = (n: number, max: number) =>
  z
    .array(line(max))
    .catch([])
    .transform((l) => l.slice(0, n));

const summary = z.object({
  summary: line(900),
  points: lines(5, 240),
  solution: line(400).nullable().catch(null),
});
const draft = z.object({ title: line(140), text: line(4000), tags: lines(5, 40) });
const answer = z.object({
  answer: line(1500).nullable(),
  topics: z.array(z.number()).catch([]),
  communities: z.array(z.number()).catch([]),
  course: z.enum(PASS_KEYS).nullable().catch(null),
});
const maybe = z.string().max(60).nullable().catch(null);
const wanted = z.object({
  game: maybe,
  rank: maybe,
  role: maybe,
  region: maybe,
  mode: maybe,
  language: maybe,
  style: z.enum(['casual', 'competitive']).nullable().catch(null),
  now: z.boolean().catch(false),
  mic: z.boolean().catch(false),
});
const triage = z.object({ verdict: z.enum(AI_VERDICTS), why: line(600), check: lines(3, 240) });

const DRAFT = {
  topic: { what: 'a forum topic', title: 140, text: 4000 },
  event: { what: 'a community event description', title: 100, text: 4000 },
  lfg: { what: 'a short post looking for teammates', title: 100, text: 1000 },
} as const;
const COURSES = PASS_KEYS.map((k) => `"${k}"`).join(', ');
const MAX_READ = 16_000;
const COMMON = new Set(
  'para como que com uma por mais mas dos das qual quais onde quando quem isso esse essa este esta tem ter ser não sim the and for with what where when who how which are you para los las del una uno como cual donde quien est les des une pour avec dans que qui quel quelle comment'.split(
    ' ',
  ),
);

export function aiRoutes(app: Hono<App>) {
  app.get('/api/ai', async (c) => {
    const user = me(c);
    const row = await c.get('db').one<{ on: boolean; used: number }>(
      `select p.ai_enabled as on, coalesce((select requests from ai_usage where user_id = $1 and day = (now() at time zone 'utc')::date), 0) as used
         from platform p`,
      [user.id],
    );
    return c.json({
      available: Boolean(c.env.AI && row?.on),
      enabled: user.ai_enabled,
      left: Math.max(0, AI.perUserDay - (row?.used ?? 0)),
      perDay: AI.perUserDay,
    });
  });

  app.post('/api/ai/topics/:id/summary', async (c) => {
    const user = await aiUser(c);
    const db = c.get('db');
    const topic = await db.one<{ id: number; community_id: string; title: string; body: string }>(
      'select id, community_id, title, body from topics where id = $1 and deleted_at is null',
      [int(c.req.param('id'))],
    );
    if (!topic) throw notFound();
    mustRead(await communityAccess(db, { id: topic.community_id }, user), user);
    // Mesmo recorte que a pessoa vê na tela: sem removidas nem gente que ela bloqueou. A solução e as recentes primeiro.
    const replies = await db.q<{
      id: number;
      body: string;
      solution: boolean;
      author: boolean;
      total: number;
    }>(
      `select r.id, left(r.body, 700) as body, r.id = t.solution_id as solution, r.author_id = t.author_id as author,
              count(*) over () as total
         from replies r join topics t on t.id = r.topic_id
        where r.topic_id = $1 and r.deleted_at is null
          and not exists (select 1 from blocks b where b.blocker_id = $2 and b.blocked_id = r.author_id)
        order by (r.id = t.solution_id) desc nulls last, r.id desc limit 80`,
      [topic.id, user.id],
    );
    let size = 0;
    const read = replies.filter((r) => (size += r.body.length + 20) <= MAX_READ).sort((a, b) => a.id - b.id);
    const content = wrap(
      [
        `TOPIC: ${topic.title}\n${topic.body.slice(0, 4000)}`,
        ...read.map(
          (r) =>
            `[${r.solution ? 'reply marked as solution' : r.author ? 'author reply' : 'reply'}] ${r.body}`,
        ),
      ].join('\n\n'),
    );
    const partial = read.length < (replies[0]?.total ?? 0) || topic.body.length > 4000;
    const language = languageOf(user);
    const key = await sha256(`summary1\n${language}\n${content}`);
    const kept = await db.one<{ result: object }>('select result from ai_cache where key = $1', [key]);
    if (kept) return c.json({ ...kept.result, partial });
    const result = await generate(
      c,
      user,
      'summary',
      '{"summary": string, "points": string[], "solution": string | null}',
      summary,
      {
        task: `summarize this forum discussion in ${language}. "summary": at most 3 sentences with the question and where the discussion got. "points": up to 5 short, distinct points raised, keeping disagreements. "solution": what solved it according to the replies, or null. ${NO_NAMES}`,
        content,
        maxTokens: 700,
      },
    );
    await db.q('insert into ai_cache (key, result) values ($1, $2) on conflict do nothing', [
      key,
      JSON.stringify(result),
    ]);
    return c.json({ ...result, partial });
  });

  // Só devolve sugestão: quem publica é a pessoa.
  app.post('/api/ai/draft', async (c) => {
    const user = await aiUser(c);
    const p = await body(c, input.aiDraft);
    const d = DRAFT[p.kind];
    const r = await generate(c, user, 'draft', '{"title": string, "text": string, "tags": string[]}', draft, {
      task: `turn the user's notes into ${d.what}, written in the same language as the notes, in the user's own voice (first person), clear and natural, without exaggeration. Fix spelling and always use the correct accents of that language, even when the notes have none. Keep every fact and do not add dates, ranks, names, prices or promises that are not in the notes. "title": specific, at most ${d.title} characters. "text": at most ${d.text / 4} words, plain paragraphs. "tags": up to 5 single-word lowercase tags about the subject.`,
      content: wrap(p.notes),
      maxTokens: 1100,
    });
    return c.json({
      title: r.title.slice(0, d.title),
      text: r.text.slice(0, d.text),
      tags: [
        ...new Set(
          r.tags
            .map((t) =>
              t
                .toLowerCase()
                .replace(/[^\p{L}\p{N}]+/gu, '-')
                .replace(/^-|-$/g, ''),
            )
            .filter((t) => /^[\p{L}\p{N}-]{2,24}$/u.test(t)),
        ),
      ],
    });
  });

  // Perguntas: só conteúdo de comunidades públicas, e a resposta sempre aponta de onde veio.
  app.post('/api/ai/ask', async (c) => {
    const user = await aiUser(c);
    const { question, community } = await body(c, input.aiAsk);
    const db = c.get('db');
    // Dentro de uma comunidade, só o conteúdo dela, com a mesma regra de quem pode ler.
    let only: string | null = null;
    let game: string | null = saysCs2(question) ? 'cs2' : null;
    if (community) {
      const a = await communityAccess(db, { slug: community }, user);
      mustRead(a, user);
      only = a.community.id;
      game = a.community.game_id ?? game;
    }
    const words = [
      ...new Set((question.toLowerCase().match(/[\p{L}\p{Nd}]{3,}/gu) ?? []).filter((w) => !COMMON.has(w))),
    ].slice(0, 12);
    // Sem resposta no Lobby, a indicação do Passe sai do assunto da pergunta, sem gastar a cota.
    const course = passFor(game, question, question.length);
    const none = { answer: null, topics: [], communities: [], course };
    if (!words.length) return c.json(none);
    const topics = await db.q<{
      id: number;
      title: string;
      body: string;
      replies: string | null;
      community: string;
    }>(
      `select t.id, t.title, left(t.body, 900) as body, c.name as community,
              (select string_agg(x.body, E'\\n- ') from (select left(r.body, 400) as body from replies r
                 where r.topic_id = t.id and r.deleted_at is null
                   and not exists (select 1 from blocks b where b.blocker_id = $1 and b.blocked_id = r.author_id)
                 order by (r.id = t.solution_id) desc nulls last, r.reaction_count desc, r.id limit 3) x) as replies
         from topics t join communities c on c.id = t.community_id, to_tsquery('simple', fold($2)) q
        where t.deleted_at is null and c.deleted_at is null and case when $3::uuid is null then c.visibility = 'public' else c.id = $3 end and t.search @@ q
          and not exists (select 1 from blocks b where b.blocker_id = $1 and b.blocked_id = t.author_id)
          and not exists (select 1 from memberships m where m.community_id = c.id and m.user_id = $1 and m.status = 'banned')
          and ${IN_MY_LANGUAGE('t.lang', 't.author_id')}
        order by ts_rank(t.search, q) desc, t.id desc limit 6`,
      [user.id, words.map((w) => `${w}:*`).join(' | '), only],
    );
    const communities = only
      ? []
      : await db.q<{ slug: string; name: string; description: string; game: string | null }>(
          `select slug, name, description, game from (
         select c.slug, c.name, left(c.description, 200) as description, g.name as game, c.member_count,
                (select count(*) from unnest($2::text[]) w
                  where strpos(lower(concat_ws(' ', c.name, c.description, g.name, g.id)), w) > 0) as hits
           from communities c left join games g on g.id = c.game_id
          where c.deleted_at is null and c.visibility = 'public'
            and not exists (select 1 from memberships m where m.community_id = c.id and m.user_id = $1 and m.status = 'banned')
            and ${IN_MY_LANGUAGE('c.lang', 'c.owner_id')}) x
        where hits > 0 order by hits desc, member_count desc limit 6`,
          [user.id, words],
        );
    // Nada parecido no Lobby: responde na hora, sem gastar a cota.
    if (!topics.length && !communities.length) return c.json(none);
    const r = await generate(
      c,
      user,
      'ask',
      '{"answer": string | null, "topics": number[], "communities": number[], "course": string | null}',
      answer,
      {
        task: `answer the QUESTION in ${languageOf(user)}, in at most 120 words, using only the numbered TOPIC and COMMUNITY entries. "topics": numbers of the topics you used. "communities": numbers of the communities worth recommending for this question, or empty. If the entries do not answer it, "answer" must be null. "course": the GamePro training that best helps with the QUESTION, one of ${COURSES}; or null when none clearly fits. Never mention it in "answer". ${NO_NAMES}`,
        content: wrap(
          [
            `QUESTION: ${question}`,
            ...topics.map(
              (t, i) =>
                `TOPIC ${i + 1} (${t.community}): ${t.title}\n${t.body}${t.replies ? `\nReplies:\n- ${t.replies}` : ''}`,
            ),
            ...communities.map(
              (x, i) => `COMMUNITY ${i + 1}: ${x.name}${x.game ? ` (${x.game})` : ''}. ${x.description}`,
            ),
          ].join('\n\n'),
        ),
        maxTokens: 600,
      },
    );
    // Links saem do banco pelo número, nunca do texto do modelo.
    const pick = <T, R>(list: T[], at: number[], to: (x: T) => R) =>
      [...new Set(at)].flatMap((n) => {
        const x = list[n - 1];
        return x ? [to(x)] : [];
      });
    return c.json({
      answer: r.answer,
      topics: pick(topics, r.topics, (t) => ({ id: t.id, title: t.title, community: t.community })),
      communities: pick(communities, r.communities, (x) => ({ slug: x.slug, name: x.name })),
      // Curso de CS2 só para quem falou de CS2; o modelo escolhe da lista, nunca escreve nome nem link.
      course: r.course && (game === 'cs2' || 'any' in PASS_SUBJECTS[r.course]) ? r.course : course,
    });
  });

  // "Procuro um suporte de Valorant à noite" vira filtros da busca de jogadores. A IA não vê nenhum jogador.
  app.post('/api/ai/players', async (c) => {
    const user = await aiUser(c);
    const { want } = await body(c, input.aiPlayers);
    // Só entram no pedido os jogos citados e os da própria pessoa: o cadastro inteiro custaria caro a cada busca.
    const games = await c
      .get('db')
      .q<{ id: string; name: string; ranks: string[]; roles: string[]; regions: string[]; modes: string[] }>(
        `select g.id, g.name, g.ranks, g.roles, g.regions, g.modes from games g,
           lateral (select ' ' || regexp_replace(fold($2), '[^[:alnum:]]+', ' ', 'g') || ' ' as text) w,
           lateral (select exists (
             select 1 from unnest(string_to_array(g.aliases, ' ') || g.name || g.id) a,
               lateral (select trim(regexp_replace(fold(a), '[^[:alnum:]]+', ' ', 'g')) as word) x
              where x.word <> '' and w.text like '% ' || x.word || ' %') as hit) h
          where g.active and (h.hit or exists (select 1 from user_games u where u.game_id = g.id and u.user_id = $1))
          order by h.hit desc, g.sort_order limit 12`,
        [user.id, want],
      );
    const r = await generate(
      c,
      user,
      'players',
      '{"game": string | null, "rank": string | null, "role": string | null, "region": string | null, "mode": string | null, "language": string | null, "style": "casual" | "competitive" | null, "now": boolean, "mic": boolean}',
      wanted,
      {
        task: `turn the player's wish in <content> into search filters. Use only exact values from this catalog: ${JSON.stringify(games)}. "game" is the catalog id. "language" is one of ${LOCALES.join(', ')}, only if a language is asked for. "now" is true only if they want to play right now. "mic" is true only if they ask for microphone or voice. Anything not asked for must be null or false.`,
        content: wrap(want),
        maxTokens: 200,
      },
    );
    // Só passa o que existe de verdade no cadastro.
    const g = games.find((x) => x.id === r.game);
    const known = (v: string | null, list?: string[]) => (v && list?.includes(v) ? v : null);
    return c.json({
      game: g?.id ?? null,
      rank: known(r.rank, g?.ranks),
      role: known(r.role, g?.roles),
      region: known(r.region, g?.regions),
      mode: known(r.mode, g?.modes),
      language: known(r.language, [...LOCALES]),
      style: r.style,
      now: r.now,
      mic: r.mic,
    });
  });

  // Explica o progresso só com os números da própria pessoa e as regras do servidor.
  app.post('/api/ai/progress', async (c) => {
    const user = await aiUser(c);
    const db = c.get('db');
    const [m, all, how] = [await metrics(db, c.env, user.id), await achievements(db), await rules(db)];
    const p = await db.one<{ xp: number; level: number }>(
      'select xp, level from user_progress where user_id = $1',
      [user.id],
    );
    const level = p?.level ?? 1;
    const near = all
      .filter((a) => a.active && (m[a.metric] ?? 0) < a.goal)
      .map((a) => ({ about: a.metric.replace('_', ' '), have: m[a.metric] ?? 0, need: a.goal, xp: a.xp }))
      .sort((a, b) => b.have / b.need - a.have / a.need)
      .slice(0, 5);
    const r = await generate(
      c,
      user,
      'progress',
      '{"summary": string, "tips": string[]}',
      z.object({ summary: line(500), tips: lines(3, 240) }),
      {
        task: `explain the player's progress in ${languageOf(user)}, speaking to them. "summary": at most 2 sentences on where they are. "tips": 3 concrete next steps, each naming one achievement goal or one way to earn XP from the data, with its real numbers. Never invent features.`,
        content: wrap(
          JSON.stringify({
            level,
            xp: p?.xp ?? 0,
            xpMissingForNextLevel: xpForLevel(level + 1) - (p?.xp ?? 0),
            goals: near,
            waysToEarnXp: Object.fromEntries(
              Object.entries(how)
                .filter(([, x]) => x.xp && x.daily)
                .map(([k, x]) => [k.replaceAll('_', ' '), { xp: x.xp, maxPerDay: x.daily }]),
            ),
          }),
        ),
        maxTokens: 400,
      },
    );
    return c.json(r);
  });

  // Apoio à moderação: não muda a denúncia, não pune e não lê conversa privada.
  app.post('/api/ai/reports/:id', async (c) => {
    const user = await aiUser(c);
    const db = c.get('db');
    const r = await db.one<{
      community_id: string | null;
      target_type: string;
      reason: string;
      details: string;
      rules: string | null;
      content: string | null;
    }>(
      `select r.community_id, r.target_type, r.reason, r.details, c.rules,
         case r.target_type when 'topic' then (select title || E'\\n' || body from topics where id::text = r.target_id)
           when 'reply' then (select body from replies where id::text = r.target_id)
           when 'message' then (select body from messages where id::text = r.target_id) end as content
         from reports r left join communities c on c.id = r.community_id where r.id = $1 and r.status = 'open'`,
      [int(c.req.param('id'))],
    );
    if (!r) throw notFound();
    if (r.community_id) mustCan(await communityAccess(db, { id: r.community_id }, user), 'moderate');
    else mustStaff(user, 'moderator');
    if (r.target_type === 'message' && !r.community_id) throw forbidden('ai_private');
    if (!r.content) throw forbidden('ai_no_text');
    return c.json(
      await generate(
        c,
        user,
        'report',
        '{"verdict": "likely_violation" | "unclear" | "likely_ok", "why": string, "check": string[]}',
        triage,
        {
          task: `help a human moderator review a reported post; the human decides. Write in ${languageOf(user)}. Judge only the REPORTED text against the community rules and ordinary standards (harassment, hate, spam, cheating, sexual or illegal content). Gaming trash talk and strong opinions alone are not violations. The reporter may be wrong or acting in bad faith. "why": 2 sentences at most, pointing to what in the text supports it. "check": up to 3 things the moderator should verify. Use "unclear" when context is missing. ${NO_NAMES}`,
          content: wrap(
            `COMMUNITY RULES: ${r.rules?.slice(0, 2000) || '(none)'}\n\nREPORT REASON: ${r.reason}\nREPORTER COMMENT: ${r.details || '(none)'}\n\nREPORTED: ${r.content.slice(0, 6000)}`,
          ),
          maxTokens: 500,
        },
      ),
    );
  });

  app.get('/api/admin/ai', async (c) => {
    mustStaff(me(c), 'admin');
    const db = c.get('db');
    return c.json({
      enabled:
        (await db.one<{ ai_enabled: boolean }>('select ai_enabled from platform'))?.ai_enabled ?? false,
      cap: AI.dailyNeurons,
      perUser: AI.perUserDay,
      today: (await db.one<{ day: string }>(`select (now() at time zone 'utc')::date::text as day`))?.day,
      days: await db.q(
        `select d.day::text as day, d.neurons, d.requests, (select count(*) from ai_usage u where u.day = d.day) as people
           from ai_days d order by d.day desc limit 14`,
      ),
    });
  });
  app.put('/api/admin/ai', async (c) => {
    const user = await writer(c);
    mustStaff(user, 'admin');
    const { enabled } = await body(c, z.object({ enabled: z.boolean() }));
    await c.get('db').tx(async (db) => {
      await db.q('update platform set ai_enabled = $1', [enabled]);
      await audit(db, user, enabled ? 'ai.on' : 'ai.off', 'platform');
    });
    return c.json({ ok: true });
  });
}
