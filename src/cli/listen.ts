// `klyziopay listen`: fetches this account's test-mode webhooks from the API and POSTs them to a local server.
// API routes: POST /v1/webhook_listen, GET /v1/webhook_listen/deliveries?wait=25,
// POST /v1/webhook_listen/deliveries/{id}/result (KlyzioPay developer manual, api/webhooks.md,
// "Webhooks on your machine (klyziopay listen)").
import {
  AuthenticationError,
  ConflictError,
  NotFoundError,
  PermissionError,
  ValidationError,
} from '../errors.js';
import { seg } from '../http.js';
import { type WebhookEndpointWithSecret } from '../types.js';
import { type CliConfig, type CliDeps, apiClient, describeError, stamp } from './config.js';

/** One webhook to forward, as the API hands it out. */
export interface ListenDelivery {
  id: string;
  event_id: string;
  event_type: string;
  attempt: number;
  /** Send unchanged: they carry KlyzioPay's signature. */
  headers: Record<string, string>;
  /** Send byte for byte: re-serialising the JSON breaks the signature. */
  body: string;
}

export interface ListenOptions {
  forwardTo: string;
  events: string[];
}

/** Seconds the API holds a poll open when there is nothing to send (the API allows 0–25). */
export const POLL_WAIT_SECONDS = 25;
/** How long the local server gets to answer, like KlyzioPay's own webhook sender. */
export const FORWARD_TIMEOUT_MS = 15_000;
/** The API keeps the first 2 KB of the answer. */
export const RESPONSE_BODY_LIMIT = 2048;
const MAX_BACKOFF_MS = 30_000;

/** Errors that retrying can't fix: wrong key, live key, CLI endpoint turned off, bad input. */
const isFatal = (e: unknown): boolean =>
  e instanceof AuthenticationError ||
  e instanceof PermissionError ||
  e instanceof ConflictError ||
  e instanceof ValidationError ||
  e instanceof NotFoundError;

/** Runs until `deps.signal` is aborted (or forever, until Ctrl+C). Returns the exit code. */
export async function listen(config: CliConfig, options: ListenOptions, deps: CliDeps): Promise<number> {
  // Polls are long (25 s), so the timeout is longer; failed polls are retried by the loop, not the client.
  const http = apiClient(config, deps, (POLL_WAIT_SECONDS + 15) * 1000, 0);
  const calls = apiClient(config, deps, 30_000, 2);

  let endpoint: WebhookEndpointWithSecret;
  try {
    endpoint = (
      await calls.request<WebhookEndpointWithSecret>({
        method: 'POST',
        path: '/webhook_listen',
        body: { forward_to: options.forwardTo, enabled_events: options.events },
      })
    ).data;
  } catch (e) {
    deps.err(`Couldn't start listening: ${describeError(e)}`);
    return 1;
  }

  const which = options.events.includes('*')
    ? 'test-mode events'
    : `test-mode events (${options.events.join(', ')})`;
  deps.out(`> Ready! Forwarding ${which} to ${options.forwardTo}`);
  deps.out(`> Your webhook signing secret is ${endpoint.secret} (^C to quit)`);

  let failures = 0;
  while (!deps.signal?.aborted) {
    let batch: ListenDelivery[];
    try {
      const result = await http.request<ListenDelivery[]>({
        method: 'GET',
        path: '/webhook_listen/deliveries',
        query: { wait: POLL_WAIT_SECONDS },
      });
      batch = Array.isArray(result.data) ? result.data : [];
      if (failures > 0) deps.out('> Connected to KlyzioPay again.');
      failures = 0;
    } catch (e) {
      if (isFatal(e)) {
        deps.err(`Stopped: ${describeError(e)}`);
        return 1;
      }
      failures++;
      if (failures === 1) deps.err(`! Lost the connection to KlyzioPay (${describeError(e)}). Retrying…`);
      await deps.sleep(Math.min(MAX_BACKOFF_MS, 1000 * 2 ** Math.min(failures - 1, 5)));
      continue;
    }
    for (const delivery of batch) {
      await forward(delivery, options.forwardTo, deps, async (result) => {
        await calls.request({
          method: 'POST',
          path: `/webhook_listen/deliveries/${seg(delivery.id)}/result`,
          body: result,
        });
      });
    }
  }
  return 0;
}

export interface ForwardResult {
  status: number | null;
  error: string | null;
  response_body: string | null;
  duration_ms: number;
}

/** POSTs one webhook to the local server, prints both lines and reports the answer to the API. */
export async function forward(
  delivery: ListenDelivery,
  forwardTo: string,
  deps: CliDeps,
  report: (result: ForwardResult) => Promise<void>,
): Promise<ForwardResult> {
  const retry = delivery.attempt > 1 ? ` (attempt ${delivery.attempt})` : '';
  deps.out(`${stamp(deps.now())}   --> ${delivery.event_type} [${delivery.event_id}]${retry}`);

  const started = deps.now().getTime();
  let status: number | null = null;
  let error: string | null = null;
  let body: string | null = null;
  try {
    const response = await deps.forwardFetch(forwardTo, {
      method: 'POST',
      headers: delivery.headers,
      body: delivery.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(FORWARD_TIMEOUT_MS),
    });
    status = response.status;
    body = await readLimited(response, RESPONSE_BODY_LIMIT);
  } catch (e) {
    const name = e instanceof Error ? e.name : '';
    if (status === null)
      error = name === 'TimeoutError' || name === 'AbortError' ? 'timeout' : 'connection_failed';
  }
  const result: ForwardResult = {
    status,
    error,
    response_body: body,
    duration_ms: Math.max(0, deps.now().getTime() - started),
  };

  const when = stamp(deps.now());
  if (status !== null) {
    deps.out(`${when}  <--  [${status}] POST ${forwardTo} [${delivery.event_id}] ${result.duration_ms} ms`);
  } else {
    const hint =
      error === 'timeout' ? `no answer within ${FORWARD_TIMEOUT_MS / 1000} s` : 'is your server running?';
    deps.out(`${when}  <--  [ERR] POST ${forwardTo} [${delivery.event_id}] ${error}: ${hint}`);
  }

  try {
    await report(result);
  } catch (e) {
    deps.err(`! Couldn't record the answer for ${delivery.event_id} in KlyzioPay: ${describeError(e)}`);
  }
  return result;
}

/** At most `limit` bytes of the body as text (NUL removed); `null` when empty. Stops reading after that. */
async function readLimited(response: Response, limit: number): Promise<string | null> {
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (size < limit) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      size += value.byteLength;
    }
  } catch {
    // A body that breaks off or times out: keep what arrived.
  } finally {
    reader.cancel().catch(() => undefined);
  }
  const bytes = new Uint8Array(Math.min(size, limit));
  let offset = 0;
  for (const chunk of chunks) {
    const part = chunk.subarray(0, bytes.length - offset);
    bytes.set(part, offset);
    offset += part.length;
    if (offset >= bytes.length) break;
  }
  const text = new TextDecoder().decode(bytes).replaceAll('\u0000', '');
  return text === '' ? null : text;
}
