// `klyziopay trigger <event>`: makes a real test-mode event happen, using a ₹499.00 test payment and the
// test helpers (POST /v1/test_helpers/payments/{id}/simulate, POST /v1/test_helpers/refunds/{id}/simulate;
// KlyzioPay developer manual, api/test-helpers.md).
import { KlyzioPay } from '../client.js';
import { seg } from '../http.js';
import { type Payment, type Refund } from '../types.js';
import { type CliConfig, type CliDeps, apiClient, describeError } from './config.js';

export const TRIGGER_EVENTS = [
  'payment.created',
  'payment.succeeded',
  'payment.failed',
  'payment.cancelled',
  'refund.created',
  'refund.succeeded',
  'refund.failed',
] as const;
export type TriggerEvent = (typeof TRIGGER_EVENTS)[number];

export const isTriggerEvent = (value: string): value is TriggerEvent =>
  (TRIGGER_EVENTS as readonly string[]).includes(value);

const AMOUNT = 49_900;
const RETURN_URL = 'https://example.com/klyziopay-cli/return';

/** Returns the exit code. */
export async function trigger(event: TriggerEvent, config: CliConfig, deps: CliDeps): Promise<number> {
  const client = new KlyzioPay(config.apiKey, { baseUrl: config.apiUrl, fetch: deps.fetch });
  const http = apiClient(config, deps, 30_000, 2);
  const simulate = async <T>(path: string, outcome: string): Promise<T> =>
    (await http.request<T>({ method: 'POST', path, body: { outcome } })).data;

  try {
    const payment = await client.payments.create({
      amount: AMOUNT,
      currency: 'INR',
      return_url: RETURN_URL,
      description: `Test payment from klyziopay trigger ${event}`,
    });
    deps.out(`> Created test payment ${payment.id} (INR 499.00): payment.created`);

    if (event !== 'payment.created') {
      const outcome =
        event === 'payment.failed' ? 'failed' : event === 'payment.cancelled' ? 'cancelled' : 'succeeded';
      const moved = await simulate<Payment>(`/test_helpers/payments/${seg(payment.id)}/simulate`, outcome);
      deps.out(`> Payment ${moved.id} is now ${moved.status}: payment.${outcome}`);
    }

    if (event.startsWith('refund.')) {
      const refund = await client.payments.refund(payment.id);
      deps.out(`> Created a full refund ${refund.id}: refund.created`);
      if (event !== 'refund.created') {
        const outcome = event === 'refund.failed' ? 'failed' : 'succeeded';
        const moved = await simulate<Refund>(`/test_helpers/refunds/${seg(refund.id)}/simulate`, outcome);
        deps.out(`> Refund ${moved.id} is now ${moved.status}: refund.${outcome}`);
      }
    }
  } catch (e) {
    deps.err(`Trigger failed: ${describeError(e)}`);
    return 1;
  }
  deps.out(
    '> Trigger succeeded. The webhooks show in your `listen` terminal and under Developers › Webhooks.',
  );
  return 0;
}
