/**
 * Bun dev server for Muse.
 *
 * The HTML entrypoint is imported so Bun bundles the React app, extracts the
 * CSS and serves it with hot reloading on the loopback interface.
 */
// @ts-expect-error — Bun resolves HTML entrypoints at runtime.
import index from './index.html';

const port = Number(process.env.MUSE_PORT ?? 5273);

const server = Bun.serve({
  hostname: '127.0.0.1',
  port,
  development: true,
  routes: {
    '/': index,
  },
});

console.log(`Muse running at ${server.url}`);
