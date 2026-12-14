import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASE_URL, TEST_KEY, type FakeReply, fail, fakeFetch, ok } from '../test-support/helpers.js';
import { type CliDeps, normaliseForwardTo, parseEvents, resolveConfig, stamp } from './config.js';
import { type ListenDelivery, RESPONSE_BODY_LIMIT, forward } from './listen.js';
import { runCli } from './run.js';

const ENV = { KLYZIOPAY_SECRET_KEY: TEST_KEY, KLYZIOPAY_API_URL: BASE_URL };

const DELIVERY: ListenDelivery = {
  id: 'whd_8Jk3Lm5Nn7Pp9Qr1St2U',
  event_id: 'evt_3Fh6Jk9Lm2Np5Qr8St1Uv4Wx',
  event_type: 'payment.succeeded',
  attempt: 1,
  headers: {
    'content-type': 'application/json',
    'webhook-id': 'evt_3Fh6Jk9Lm2Np5Qr8St1Uv4Wx',
    'webhook-timestamp': '1765447201',
    'webhook-signature': 'v1,abc=',
  },
  body: '{"id":"evt_3Fh6Jk9Lm2Np5Qr8St1Uv4Wx",  "type":"payment.succeeded"}',
};

const ENDPOINT = { id: 'we_cli', kind: 'cli', url: 'http://localhost:3000/webhook', secret: 'whsec_test123' };

/** Deps with fake API and local-server fetches; the clock moves 10 ms per read. */
function makeDeps(api: FakeReply[], local: FakeReply[] = [], env: Record<string, string | undefined> = ENV) {
  const apiFetch = fakeFetch(api);
  const localFetch = fakeFetch(local);
  const out: string[] = [];
  const err: string[] = [];
  const sleeps: number[] = [];
  let t = new Date(2026, 11, 14, 10, 0, 1).getTime();
  const controller = new AbortController();
  const deps: CliDeps = {
    fetch: apiFetch.fn,
    forwardFetch: localFetch.fn,
    env,
    now: () => new Date((t += 10)),
    sleep: async (ms) => void sleeps.push(ms),
    out: (l) => void out.push(l),
    err: (l) => void err.push(l),
    signal: controller.signal,
  };
  return { deps, apiCalls: apiFetch.calls, localCalls: localFetch.calls, out, err, sleeps, controller };
}

describe('CLI settings', () => {
  it('reads the key and address from flags first, then the environment', () => {
    expect(resolveConfig({}, ENV)).toEqual({ apiKey: TEST_KEY, apiUrl: BASE_URL });
    expect(resolveConfig({ 'api-url': 'https://api.example.com/v1/' }, ENV).apiUrl).toBe(
      'https://api.example.com',
    );
  });

  it('refuses a missing key, a live key and a missing address', () => {
    expect(() => resolveConfig({}, {})).toThrow(/KLYZIOPAY_SECRET_KEY/);
    expect(() => resolveConfig({ 'api-key': 'kp_live_sk_abc' }, ENV)).toThrow(/test mode only/);
    expect(() => resolveConfig({ 'api-key': 'kp_test_pk_abc' }, ENV)).toThrow(/kp_test_sk_/);
    expect(() => resolveConfig({}, { KLYZIOPAY_SECRET_KEY: TEST_KEY })).toThrow(/KLYZIOPAY_API_URL/);
    expect(() => resolveConfig({ 'api-url': 'nope' }, ENV)).toThrow(/valid http/);
  });

  it('adds http:// to --forward-to and refuses other schemes', () => {
    expect(normaliseForwardTo('localhost:3000/webhook')).toBe('http://localhost:3000/webhook');
    expect(normaliseForwardTo('https://dev.example.com/hook')).toBe('https://dev.example.com/hook');
    expect(() => normaliseForwardTo('')).toThrow(/--forward-to/);
    expect(() => normaliseForwardTo('ftp://x.example')).toThrow(/http/);
  });

  it('splits --events, defaulting to all', () => {
    expect(parseEvents(undefined)).toEqual(['*']);
    expect(parseEvents(' payment.succeeded, refund.succeeded,,payment.succeeded')).toEqual([
      'payment.succeeded',
      'refund.succeeded',
    ]);
  });

  it('prints local time', () => {
    expect(stamp(new Date(2026, 0, 2, 3, 4, 5))).toBe('2026-01-02 03:04:05');
  });
});

describe('runCli', () => {
  it('shows help without a command and the version with -v', async () => {
    const help = makeDeps([]);
    expect(await runCli([], help.deps)).toBe(0);
    expect(help.out[0]).toMatch(/listen --forward-to/);
    const version = makeDeps([]);
    expect(await runCli(['-v'], version.deps)).toBe(0);
    const pkg = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')) as {
      version: string;
    };
    expect(version.out).toEqual([pkg.version]);
  });

  it('explains unknown commands, options and events without calling the API', async () => {
    for (const argv of [
      ['launch'],
      ['listen', '--nope'],
      ['trigger', 'payment.pending'],
      ['trigger'],
      ['listen'],
    ]) {
      const { deps, err, apiCalls } = makeDeps([]);
      expect(await runCli(argv, deps)).toBe(1);
      expect(err.length).toBe(1);
      expect(apiCalls).toEqual([]);
    }
  });

  it('refuses a live key before calling the API', async () => {
    const { deps, err, apiCalls } = makeDeps([], [], { ...ENV, KLYZIOPAY_SECRET_KEY: 'kp_live_sk_abc' });
    expect(await runCli(['trigger', 'payment.succeeded'], deps)).toBe(1);
    expect(err[0]).toMatch(/test mode only/);
    expect(apiCalls).toEqual([]);
  });
});

describe('listen', () => {
  it('starts, forwards each webhook unchanged and reports the answer', async () => {
    const t = makeDeps(
      [
        ok(ENDPOINT),
        ok([DELIVERY]),
        ok({ id: DELIVERY.id, status: 'succeeded' }),
        () => {
          t.controller.abort();
          return ok([]);
        },
      ],
      [new Response('{"received":true}', { status: 200 })],
    );
    const code = await runCli(
      ['listen', '--forward-to', 'localhost:3000/webhook', '--events', 'payment.succeeded'],
      t.deps,
    );
    expect(code).toBe(0);

    const [start, poll, result] = t.apiCalls;
    expect(start?.method).toBe('POST');
    expect(start?.url).toBe(`${BASE_URL}/v1/webhook_listen`);
    expect(start?.headers['authorization']).toBe(`Bearer ${TEST_KEY}`);
    expect(JSON.parse(start?.body ?? '')).toEqual({
      forward_to: 'http://localhost:3000/webhook',
      enabled_events: ['payment.succeeded'],
    });
    expect(poll?.url).toBe(`${BASE_URL}/v1/webhook_listen/deliveries?wait=25`);

    const [local] = t.localCalls;
    expect(local?.url).toBe('http://localhost:3000/webhook');
    expect(local?.body).toBe(DELIVERY.body);
    expect(local?.headers['webhook-signature']).toBe('v1,abc=');
    expect(local?.headers['authorization']).toBeUndefined();

    expect(result?.url).toBe(`${BASE_URL}/v1/webhook_listen/deliveries/${DELIVERY.id}/result`);
    expect(JSON.parse(result?.body ?? '')).toEqual({
      status: 200,
      error: null,
      response_body: '{"received":true}',
      duration_ms: 10,
    });

    expect(t.out[0]).toBe(
      '> Ready! Forwarding test-mode events (payment.succeeded) to http://localhost:3000/webhook',
    );
    expect(t.out[1]).toContain('whsec_test123');
    expect(t.out[2]).toMatch(/^2026-12-14 10:00:01 {3}--> payment\.succeeded \[evt_3Fh6/);
    expect(t.out[3]).toMatch(/ <-- {2}\[200\] POST http:\/\/localhost:3000\/webhook \[evt_3Fh6\w+\] 10 ms$/);
    expect(t.err).toEqual([]);
  });

  it('stops with the API message when the key is refused or the CLI endpoint was turned off', async () => {
    const refused = makeDeps([fail(403, 'TEST_MODE_ONLY')]);
    expect(await runCli(['listen', '--forward-to', 'localhost:3000'], refused.deps)).toBe(1);
    expect(refused.err[0]).toMatch(/^Couldn't start listening: .*\[TEST_MODE_ONLY\]/);

    const off = makeDeps([ok(ENDPOINT), fail(409, 'CONFLICT', { detail: 'was disabled in the dashboard.' })]);
    expect(await runCli(['listen', '--forward-to', 'localhost:3000'], off.deps)).toBe(1);
    expect(off.err[0]).toMatch(/^Stopped: .*disabled in the dashboard\. \[CONFLICT\]/);
  });

  it('keeps going with growing pauses when the API is unreachable', async () => {
    const t = makeDeps([
      ok(ENDPOINT),
      new TypeError('fetch failed'),
      fail(503, 'SERVICE_UNAVAILABLE'),
      () => {
        t.controller.abort();
        return ok([]);
      },
    ]);
    expect(await runCli(['listen', '--forward-to', 'localhost:3000'], t.deps)).toBe(0);
    expect(t.sleeps).toEqual([1000, 2000]);
    expect(t.err).toHaveLength(1);
    expect(t.err[0]).toMatch(/Lost the connection/);
    expect(t.out).toContain('> Connected to KlyzioPay again.');
  });
});

describe('forward', () => {
  const report = () => {
    const sent: unknown[] = [];
    return { sent, fn: async (r: unknown) => void sent.push(r) };
  };

  it('reports connection_failed when the local server is down', async () => {
    const t = makeDeps([], [new TypeError('fetch failed')]);
    const r = report();
    const result = await forward({ ...DELIVERY, attempt: 2 }, 'http://localhost:3000/', t.deps, r.fn);
    expect(result).toEqual({
      status: null,
      error: 'connection_failed',
      response_body: null,
      duration_ms: 10,
    });
    expect(r.sent).toEqual([result]);
    expect(t.out[0]).toMatch(/\(attempt 2\)$/);
    expect(t.out[1]).toMatch(/\[ERR\] .*connection_failed: is your server running\?$/);
  });

  it('reports timeout when the local server is too slow', async () => {
    const timeout = new DOMException('The operation was aborted due to timeout', 'TimeoutError');
    const t = makeDeps([], [timeout]);
    const result = await forward(DELIVERY, 'http://localhost:3000/', t.deps, report().fn);
    expect(result.error).toBe('timeout');
  });

  it('keeps an error answer and only the first 2 KB of its body', async () => {
    const t = makeDeps([], [new Response('x'.repeat(5000) + '\u0000', { status: 500 })]);
    const result = await forward(DELIVERY, 'http://localhost:3000/', t.deps, report().fn);
    expect(result.status).toBe(500);
    expect(result.error).toBeNull();
    expect(result.response_body).toHaveLength(RESPONSE_BODY_LIMIT);
  });

  it('sends an empty body as null and survives a failed report', async () => {
    const t = makeDeps([], [new Response(null, { status: 204 })]);
    const result = await forward(DELIVERY, 'http://localhost:3000/', t.deps, async () => {
      throw new Error('API down');
    });
    expect(result.response_body).toBeNull();
    expect(t.err[0]).toMatch(/Couldn't record the answer .*API down/);
  });
});

describe('trigger', () => {
  const PAYMENT = { id: 'pay_1', status: 'created' };

  it('payment.created only creates a test payment', async () => {
    const t = makeDeps([ok(PAYMENT, 201)]);
    expect(await runCli(['trigger', 'payment.created'], t.deps)).toBe(0);
    expect(t.apiCalls).toHaveLength(1);
    expect(JSON.parse(t.apiCalls[0]?.body ?? '')).toMatchObject({ amount: 49900, currency: 'INR' });
  });

  it('payment.failed simulates the failed outcome', async () => {
    const t = makeDeps([ok(PAYMENT, 201), ok({ ...PAYMENT, status: 'failed' })]);
    expect(await runCli(['trigger', 'payment.failed'], t.deps)).toBe(0);
    expect(t.apiCalls[1]?.url).toBe(`${BASE_URL}/v1/test_helpers/payments/pay_1/simulate`);
    expect(JSON.parse(t.apiCalls[1]?.body ?? '')).toEqual({ outcome: 'failed' });
  });

  it('refund.succeeded pays, refunds in full and simulates the refund outcome', async () => {
    const t = makeDeps([
      ok(PAYMENT, 201),
      ok({ ...PAYMENT, status: 'succeeded' }),
      ok({ id: 're_1', status: 'pending' }, 201),
      ok({ id: 're_1', status: 'succeeded' }),
    ]);
    expect(await runCli(['trigger', 'refund.succeeded'], t.deps)).toBe(0);
    expect(t.apiCalls.map((c) => `${c.method} ${c.url.slice(BASE_URL.length)}`)).toEqual([
      'POST /v1/payments',
      'POST /v1/test_helpers/payments/pay_1/simulate',
      'POST /v1/payments/pay_1/refunds',
      'POST /v1/test_helpers/refunds/re_1/simulate',
    ]);
    expect(t.apiCalls[2]?.body).toBeUndefined();
    expect(JSON.parse(t.apiCalls[3]?.body ?? '')).toEqual({ outcome: 'succeeded' });
    expect(t.out.at(-1)).toMatch(/Trigger succeeded/);
  });

  it('prints the API error and exits 1', async () => {
    const t = makeDeps([fail(422, 'VALIDATION_ERROR', { detail: 'Test payments are not set up.' })]);
    expect(await runCli(['trigger', 'payment.succeeded'], t.deps)).toBe(1);
    expect(t.err[0]).toMatch(/^Trigger failed: .*Test payments are not set up\. \[VALIDATION_ERROR\]/);
  });
});
