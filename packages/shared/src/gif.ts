import { z } from 'zod';

/** Só arquivos dos endereços de mídia que o KLIPY documenta: mensagem nenhuma faz o navegador abrir outro site. */
const file = (ext: string) =>
  z
    .string()
    .max(300)
    .regex(new RegExp(`^https://static[0-9]?\\.klipy\\.com/[\\w/-]+\\.${ext}$`));

export const gif = z.object({
  slug: z.string().regex(/^[\w-]{1,160}$/),
  title: z.string().trim().max(200).default(''),
  /** Animado. */
  url: file('webp'),
  /** Quadro parado, para pausar e para quem prefere menos movimento. */
  still: file('jpg'),
  width: z.number().int().min(1).max(4000),
  height: z.number().int().min(1).max(4000),
});
export type Gif = z.output<typeof gif>;
