// Shared parts of the KlyzioPay CLI (`npx @klyziopay/node listen | trigger`): settings, I/O and error text.
import { normaliseBaseUrl } from '../client.js';
import { KlyzioPayError } from '../errors.js';
import { type FetchFn, HttpClient } from '../http.js';

/** Everything the CLI touches outside itself, so tests can replace it. */
export interface CliDeps {
  /** `fetch` for calls to the KlyzioPay API. */
  fetch: FetchFn;
  /** `fetch` for forwarding webhooks to the developer's server. */
  forwardFetch: FetchFn;
  env: Record<string, string | undefined>;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
  /** One line to stdout. */
  out: (line: string) => void;
  /** One line to stderr. */
  err: (line: string) => void;
  /** `listen` stops before its next poll once this is aborted. */
  signal?: AbortSignal;
}

export interface CliConfig {
  apiKey: string;
  /** API origin, without `/v1`. */
  apiUrl: string;
}

/** A problem with what the user typed: printed as is, exit code 1. */
export class UsageError extends Error {}

const TEST_KEY = /^kp_test_sk_[A-Za-z0-9]+$/;

/** The API key and address, from the flags or else from KLYZIOPAY_SECRET_KEY / KLYZIOPAY_API_URL. */
export function resolveConfig(
  flags: { 'api-key'?: string | undefined; 'api-url'?: string | undefined },
  env: Record<string, string | undefined>,
): CliConfig {
  const apiKey = (flags['api-key'] ?? env['KLYZIOPAY_SECRET_KEY'] ?? '').trim();
  if (apiKey === '') {
    throw new UsageError('No API key. Pass --api-key kp_test_sk_… or set KLYZIOPAY_SECRET_KEY.');
  }
  if (apiKey.startsWith('kp_live_')) {
    throw new UsageError(
      'The CLI works in test mode only. Use a test secret key (kp_test_sk_…), never a live key.',
    );
  }
  if (!TEST_KEY.test(apiKey)) {
    throw new UsageError('The API key must be a test secret key starting with kp_test_sk_.');
  }
  const rawUrl = (flags['api-url'] ?? env['KLYZIOPAY_API_URL'] ?? '').trim();
  if (rawUrl === '') {
    throw new UsageError('No API address. Pass --api-url https://… or set KLYZIOPAY_API_URL.');
  }
  try {
    return { apiKey, apiUrl: normaliseBaseUrl(rawUrl) };
  } catch {
    throw new UsageError(`The API address isn't a valid http(s) URL: ${rawUrl}`);
  }
}

/** `localhost:3000/webhook` → `http://localhost:3000/webhook`. Only http and https. */
export function normaliseForwardTo(value: string | undefined): string {
  const raw = (value ?? '').trim();
  if (raw === '') throw new UsageError('Pass --forward-to, e.g. --forward-to localhost:3000/webhook');
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new UsageError(`--forward-to isn't a valid URL: ${raw}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new UsageError('--forward-to must be an http:// or https:// address.');
  }
  return url.toString();
}

/** `payment.succeeded, refund.succeeded` → `['payment.succeeded', 'refund.succeeded']`; nothing → `['*']`. */
export function parseEvents(value: string | undefined): string[] {
  const list = (value ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
  return list.length === 0 ? ['*'] : [...new Set(list)];
}

export function apiClient(
  config: CliConfig,
  deps: CliDeps,
  timeoutMs: number,
  maxRetries: number,
): HttpClient {
  return new HttpClient({
    apiKey: config.apiKey,
    baseUrl: config.apiUrl,
    timeoutMs,
    maxRetries,
    fetch: deps.fetch,
    sleep: deps.sleep,
  });
}

/** One line about an error: the friendly message, the technical detail and the code. */
export function describeError(error: unknown): string {
  if (error instanceof KlyzioPayError) {
    return `${error.message}${error.detail ? ` ${error.detail}` : ''} [${error.code}]`;
  }
  return error instanceof Error ? error.message : String(error);
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** Local time as `2026-12-14 10:00:01`. */
export function stamp(date: Date): string {
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ` +
    `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
  );
}
