// Press-Protect Wide-Lane Relay (Dec 25) entrypoint.
// The grader runs `node main.ts` with no arguments and no network:
// the vendored shim streams hello/batch/orders/slot events in and
// strategy.ts makes every trading decision on that stream alone.
import { runBot } from './vendor/makefun-bot.ts';
import { createStrategy } from './strategy.ts';

const relay = createStrategy();
await runBot(relay);
