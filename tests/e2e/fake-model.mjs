// Faz o papel da API da Anthropic nos testes: escolhe ações válidas a partir do que o pedido oferece.
import { createServer } from 'node:http';

export function startModel(port) {
  let n = 0;
  let calls = 0;
  const seen = { prompts: [], systems: [] };
  const server = createServer(async (req, res) => {
    let raw = '';
    for await (const part of req) raw += part;
    const { system, messages, output_config: out } = JSON.parse(raw);
    const prompt = messages[0].content;
    seen.prompts.push(prompt);
    seen.systems.push(system);
    const kinds = [...prompt.split('AÇÕES POSSÍVEIS AGORA')[1].matchAll(/^- (\w+):/gm)].map((m) => m[1]);
    const refs = (k) => [...prompt.matchAll(new RegExp(`^ *(${k}\\d+) `, 'gm'))].map((m) => m[1]);
    const any = (list) => list[n % Math.max(1, list.length)] ?? '';
    const where = {
      reply: 'T',
      message: 'C',
      react: 'M',
      friend: 'P',
      join: 'G',
      vote: 'T',
      favorite: 'T',
      apply: 'L',
      attend: 'E',
      topic: 'G',
    };
    const action = (type) => ({
      type,
      ref: where[type] ? any(refs(where[type])) : '',
      parent: '',
      title: `Assunto de teste ${++n}`,
      // De vez em quando, algo que não pode sair: link, "não sou bot" e "sou um bot".
      text:
        n % 11 === 0
          ? 'olha https://exemplo.com'
          : n % 13 === 0
            ? 'relaxa, eu não sou um bot'
            : n % 17 === 0
              ? 'pois é, sou um bot mesmo'
              : `Fala de teste ${n}`,
      game: '',
      emoji: '🔥',
      option: 1,
      options: n % 2 ? ['Sim', 'Não'] : [],
      people: refs('P').slice(0, 2),
    });
    const turn = calls++;
    // As duas ações extras e uma das nove de sempre, em rodízio: em poucos turnos, todas aparecem.
    const actions = [kinds.at(-1), kinds.at(-2), kinds[turn % 9]].map(action);
    const okSchema = out?.format?.type === 'json_schema';
    res.writeHead(okSchema ? 200 : 400, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify({
        content: [{ type: 'text', text: JSON.stringify({ actions }) }],
        usage: { input_tokens: 5000, output_tokens: 400 },
      }),
    );
  });
  return new Promise((r) =>
    server
      .unref()
      .listen(port, () => r({ seen, url: `http://localhost:${port}`, close: () => server.close() })),
  );
}
