import { purgeAi } from './ai';
import { createApp } from './app';
import type { Env } from './env';
import { purgeImages } from './routes/images';

export { Clock, Room, UserHub } from './realtime';
const app = createApp();
export default {
  fetch: app.fetch,
  async scheduled(_event, env) {
    console.log(JSON.stringify({ level: 'info', at: 'purge_images', removed: await purgeImages(env) }));
    await purgeAi(env);
  },
} satisfies ExportedHandler<Env>;
