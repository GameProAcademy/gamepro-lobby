import { purgeAi } from './ai';
import { createApp } from './app';
import type { Env } from './env';
import { daily } from './health';
import { purgeImages } from './routes/images';

export { Board, Clock, Room, UserHub } from './realtime';
const app = createApp();
export default {
  fetch: app.fetch,
  scheduled: (_event, env) => daily(env, { images: () => purgeImages(env), ai: () => purgeAi(env) }),
} satisfies ExportedHandler<Env>;
