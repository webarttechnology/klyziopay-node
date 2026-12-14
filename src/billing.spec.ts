import { describe, expect, it } from 'vitest';
import { ValidationError } from './errors.js';
import { fail, makeClient, ok, page } from './test-support/helpers.js';

const IDEMPOTENCY_KEY = /^sdk_[0-9a-f-]{36}$/;
const PROD = 'prod_AbCdEfGhIjKlMnOpQrSt';
const PRICE = 'price_AbCdEfGhIjKlMnOpQrSt';
const CPN = 'cpn_AbCdEfGhIjKlMnOpQrSt';
const SUB = 'sub_AbCdEfGhIjKlMnOpQrSt';
const SINV = 'sinv_AbCdEfGhIjKlMnOpQrSt';

describe('billing: products, prices, coupons, subscriptions', () => {
  it('maps every method to its route and body', async () => {
    const { client, calls } = makeClient(Array.from({ length: 16 }, () => ok({ id: 'x' })));
    await client.products.create({
      name: 'Pro plan',
      price: { currency: 'INR', unit_amount: 99_900, interval: 'month' },
    });
    await client.products.retrieve(PROD);
    await client.products.update(PROD, { active: false });
    await client.prices.create(PROD, { currency: 'INR', unit_amount: 999_000, interval: 'year' });
    await client.prices.update(PRICE, { nickname: null });
    await client.coupons.create({ name: 'Launch', code: 'launch10', percent_off_bp: 1000, duration: 'once' });
    await client.coupons.retrieve(CPN);
    await client.coupons.update(CPN, { active: false });
    await client.subscriptions.create({
      price_id: PRICE,
      customer: { name: 'Asha Customer', email: 'asha@customer.example' },
      tax: { place_of_supply: 'Maharashtra', gst_rate: '18' },
    });
    await client.subscriptions.retrieve(SUB);
    await client.subscriptions.update(SUB, { cancel_at_period_end: true });
    await client.subscriptions.cancel(SUB);
    await client.subscriptions.testRenew(SUB);
    await client.subscriptionInvoices.send(SINV);
    await client.subscriptionInvoices.void(SINV);

    const seen = calls.map((c) => `${c.method} ${new URL(c.url).pathname} ${c.body ?? '-'}`);
    expect(seen).toEqual([
      'POST /v1/products {"name":"Pro plan","price":{"currency":"INR","unit_amount":99900,"interval":"month"}}',
      `GET /v1/products/${PROD} -`,
      `PATCH /v1/products/${PROD} {"active":false}`,
      `POST /v1/products/${PROD}/prices {"currency":"INR","unit_amount":999000,"interval":"year"}`,
      `PATCH /v1/prices/${PRICE} {"nickname":null}`,
      'POST /v1/coupons {"name":"Launch","code":"launch10","percent_off_bp":1000,"duration":"once"}',
      `GET /v1/coupons/${CPN} -`,
      `PATCH /v1/coupons/${CPN} {"active":false}`,
      `POST /v1/subscriptions {"price_id":"${PRICE}","customer":{"name":"Asha Customer","email":"asha@customer.example"},"tax":{"place_of_supply":"Maharashtra","gst_rate":"18"}}`,
      `GET /v1/subscriptions/${SUB} -`,
      `PATCH /v1/subscriptions/${SUB} {"cancel_at_period_end":true}`,
      `POST /v1/subscriptions/${SUB}/cancel -`,
      `POST /v1/subscriptions/${SUB}/test-renew -`,
      `POST /v1/subscription-invoices/${SINV}/send -`,
      `POST /v1/subscription-invoices/${SINV}/void -`,
    ]);
  });

  it('sends an idempotency key on creates, and the caller key when given', async () => {
    const { client, calls } = makeClient([ok({ id: SUB }), ok({ id: SUB })]);
    const params = {
      price_id: PRICE,
      customer: { name: 'Asha Customer', email: 'asha@customer.example' },
      tax: { place_of_supply: 'Maharashtra', gst_rate: '18' },
    };
    await client.subscriptions.create(params);
    await client.subscriptions.create(params, { idempotencyKey: 'signup_42' });
    expect(calls[0]?.headers['idempotency-key']).toMatch(IDEMPOTENCY_KEY);
    expect(calls[1]?.headers['idempotency-key']).toBe('signup_42');
  });

  it('lists with filters and pages', async () => {
    const { client, calls } = makeClient([
      page([{ id: SUB }], true, 'cur_2'),
      page([{ id: 'sub_2' }], false, null),
      page([], false, null),
      page([], false, null),
    ]);
    const all = await client.subscriptions
      .list({ status: 'past_due', limit: 1 })
      .autoPagingToArray({ limit: 10 });
    expect(all.map((s) => s.id)).toEqual([SUB, 'sub_2']);
    await client.products.list({ active: true });
    await client.coupons.list({ status: 'expired' });
    const seen = calls.map((c) => {
      const u = new URL(c.url);
      return `${u.pathname}?${u.searchParams.toString()}`;
    });
    expect(seen).toEqual([
      '/v1/subscriptions?status=past_due&limit=1',
      '/v1/subscriptions?status=past_due&limit=1&cursor=cur_2',
      '/v1/products?active=true',
      '/v1/coupons?status=expired',
    ]);
  });

  it('raises ValidationError with the field issues', async () => {
    const { client } = makeClient([
      fail(400, 'VALIDATION_ERROR', { fields: [{ field: 'quantity', issue: 'must be 1 for a flat price' }] }),
    ]);
    const error = await client.subscriptions
      .create({
        price_id: PRICE,
        quantity: 3,
        customer: { name: 'Asha', email: 'asha@customer.example' },
        tax: { place_of_supply: 'Maharashtra', gst_rate: '18' },
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ValidationError);
    expect((error as ValidationError).fields).toEqual([
      { field: 'quantity', issue: 'must be 1 for a flat price' },
    ]);
  });
});
