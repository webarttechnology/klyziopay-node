// The KlyzioPay CLI's commands and options. main.ts runs it; tests call runCli directly.
import { parseArgs } from 'node:util';
import { VERSION } from '../version.js';
import { type CliDeps, UsageError, normaliseForwardTo, parseEvents, resolveConfig } from './config.js';
import { listen } from './listen.js';
import { TRIGGER_EVENTS, isTriggerEvent, trigger } from './trigger.js';

export const HELP = `KlyzioPay CLI (@klyziopay/node ${VERSION}): test webhooks on your own computer, in test mode.

Usage:
  npx @klyziopay/node listen --forward-to localhost:3000/webhook [--events <list>]
  npx @klyziopay/node trigger <event>

Commands:
  listen     Send your test-mode webhooks to a local server and print each call with its answer
  trigger    Make a test event happen: ${TRIGGER_EVENTS.join(', ')}
  help       Show this help

Options:
  --forward-to <url>   Where to send webhooks (listen), e.g. localhost:3000/webhook
  --events <list>      Event types to send, comma-separated (listen). Default: all
  --api-key <key>      Test secret key kp_test_sk_…  Default: $KLYZIOPAY_SECRET_KEY
  --api-url <url>      KlyzioPay API address.        Default: $KLYZIOPAY_API_URL
  -h, --help           Show this help
  -v, --version        Show the version

Use the whsec_… secret that listen prints to verify the webhooks in your server while testing.`;

/** Runs one CLI command. Returns the exit code. */
export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  let parsed: ReturnType<typeof parse>;
  try {
    parsed = parse(argv);
  } catch (e) {
    deps.err(
      `${e instanceof Error ? e.message : String(e)}\nRun "npx @klyziopay/node help" for the options.`,
    );
    return 1;
  }
  const { values, positionals } = parsed;
  const [command, ...rest] = positionals;

  if (values.version) {
    deps.out(VERSION);
    return 0;
  }
  if (values.help || command === undefined || command === 'help') {
    deps.out(HELP);
    return 0;
  }

  try {
    if (command === 'listen') {
      if (rest.length > 0) throw new UsageError(`listen takes no arguments, got: ${rest.join(' ')}`);
      const forwardTo = normaliseForwardTo(values['forward-to']);
      const config = resolveConfig(values, deps.env);
      return await listen(config, { forwardTo, events: parseEvents(values.events) }, deps);
    }
    if (command === 'trigger') {
      const [event, ...extra] = rest;
      if (event === undefined) throw new UsageError(`Name an event: ${TRIGGER_EVENTS.join(', ')}`);
      if (extra.length > 0) throw new UsageError('trigger takes one event.');
      if (!isTriggerEvent(event)) {
        throw new UsageError(
          `trigger can't make "${event}" happen. Choose one of: ${TRIGGER_EVENTS.join(', ')}. ` +
            '(payment.pending comes only from a real checkout.)',
        );
      }
      return await trigger(event, resolveConfig(values, deps.env), deps);
    }
    throw new UsageError(`Unknown command "${command}". Commands: listen, trigger, help.`);
  } catch (e) {
    if (e instanceof UsageError) {
      deps.err(e.message);
      return 1;
    }
    throw e;
  }
}

function parse(argv: string[]) {
  return parseArgs({
    args: argv,
    allowPositionals: true,
    strict: true,
    options: {
      'forward-to': { type: 'string' },
      events: { type: 'string' },
      'api-key': { type: 'string' },
      'api-url': { type: 'string' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean', short: 'v' },
    },
  });
}
