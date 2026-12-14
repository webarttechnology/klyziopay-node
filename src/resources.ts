import { compactBody, type HttpClient, seg } from './http.js';
import { ListPromise } from './pagination.js';
import {
  type Coupon,
  type CouponCreateParams,
  type CouponListParams,
  type CouponUpdateParams,
  type Price,
  type PriceCreateParams,
  type PriceUpdateParams,
  type Product,
  type ProductCreateParams,
  type ProductListParams,
  type ProductUpdateParams,
  type Subscription,
  type SubscriptionCreateParams,
  type SubscriptionInvoice,
  type SubscriptionListParams,
  type SubscriptionUpdateParams,
  type SubscriptionWithDetails,
  type DeletedWebhookEndpoint,
  type EventListParams,
  type KlyzioPayEvent,
  type Payment,
  type PaymentCreateParams,
  type PaymentListParams,
  type Refund,
  type RefundCreateParams,
  type RefundListParams,
  type RequestOptions,
  type WebhookDelivery,
  type WebhookDeliveryListParams,
  type WebhookEndpoint,
  type WebhookEndpointCreateParams,
  type WebhookEndpointRotateSecretParams,
  type WebhookEndpointUpdateParams,
  type WebhookEndpointWithSecret,
} from './types.js';

type ListQuery = { cursor?: string } & Record<string, string | number | boolean | null | undefined>;

/** Builds a `ListPromise` that keeps the caller's filters and moves only the cursor. */
function listOf<T>(http: HttpClient, path: string, params: object | undefined): ListPromise<T> {
  const { cursor, ...filters } = (params ?? {}) as ListQuery;
  return new ListPromise<T>((next) => http.list<T>(path, { ...filters, cursor: next }), cursor);
}

async function data<T>(promise: Promise<{ data: T }>): Promise<T> {
  return (await promise).data;
}

/** `/v1/payments` */
export class Payments {
  constructor(private readonly http: HttpClient) {}

  /** Creates a payment. Send the customer's browser to `checkout_url`. */
  create(params: PaymentCreateParams, options?: RequestOptions): Promise<Payment> {
    return data(this.http.request<Payment>({ method: 'POST', path: '/payments', body: params, options }));
  }

  /** The payment's current state. Use it to confirm a payment after the customer returns. */
  retrieve(id: string, options?: RequestOptions): Promise<Payment> {
    return data(this.http.request<Payment>({ method: 'GET', path: `/payments/${seg(id)}`, options }));
  }

  /** Payments in the key's mode, newest first. Await it for one page, or iterate it for all. */
  list(params?: PaymentListParams): ListPromise<Payment> {
    return listOf<Payment>(this.http, '/payments', params);
  }

  /**
   * Refunds all (no params) or part of a succeeded payment: `POST /v1/payments/{id}/refunds`.
   * Leaving out `params` (or every field) sends no body, which refunds everything still refundable.
   */
  refund(paymentId: string, params?: RefundCreateParams | null, options?: RequestOptions): Promise<Refund> {
    return data(
      this.http.request<Refund>({
        method: 'POST',
        path: `/payments/${seg(paymentId)}/refunds`,
        body: compactBody(params),
        options,
      }),
    );
  }
}

/** `/v1/refunds` */
export class Refunds {
  constructor(private readonly http: HttpClient) {}

  retrieve(id: string, options?: RequestOptions): Promise<Refund> {
    return data(this.http.request<Refund>({ method: 'GET', path: `/refunds/${seg(id)}`, options }));
  }

  /** Refunds in the key's mode, newest first. */
  list(params?: RefundListParams): ListPromise<Refund> {
    return listOf<Refund>(this.http, '/refunds', params);
  }
}

/** `/v1/webhook_endpoints` */
export class WebhookEndpoints {
  constructor(private readonly http: HttpClient) {}

  /** Creates an endpoint. The response holds the signing `secret`, shown only this once. */
  create(params: WebhookEndpointCreateParams, options?: RequestOptions): Promise<WebhookEndpointWithSecret> {
    return data(
      this.http.request<WebhookEndpointWithSecret>({
        method: 'POST',
        path: '/webhook_endpoints',
        body: params,
        options,
      }),
    );
  }

  retrieve(id: string, options?: RequestOptions): Promise<WebhookEndpoint> {
    return data(this.http.request<WebhookEndpoint>({ method: 'GET', path: `/webhook_endpoints/${seg(id)}`, options }));
  }

  /** All endpoints of the key's mode (at most 16, so always one page). */
  list(): ListPromise<WebhookEndpoint> {
    return listOf<WebhookEndpoint>(this.http, '/webhook_endpoints', undefined);
  }

  /** Changes only the fields you send. `status: 'enabled'` turns a disabled endpoint back on. */
  update(id: string, params: WebhookEndpointUpdateParams, options?: RequestOptions): Promise<WebhookEndpoint> {
    return data(
      this.http.request<WebhookEndpoint>({
        method: 'PATCH',
        path: `/webhook_endpoints/${seg(id)}`,
        body: params,
        options,
      }),
    );
  }

  /** Deletes an endpoint. Its pending deliveries are dropped; events stay. */
  del(id: string, options?: RequestOptions): Promise<DeletedWebhookEndpoint> {
    return data(
      this.http.request<DeletedWebhookEndpoint>({ method: 'DELETE', path: `/webhook_endpoints/${seg(id)}`, options }),
    );
  }

  /** Issues a new secret (returned once). The old one keeps signing for the overlap (default 24 h). */
  rotateSecret(
    id: string,
    params?: WebhookEndpointRotateSecretParams | null,
    options?: RequestOptions,
  ): Promise<WebhookEndpointWithSecret> {
    return data(
      this.http.request<WebhookEndpointWithSecret>({
        method: 'POST',
        path: `/webhook_endpoints/${seg(id)}/rotate_secret`,
        body: compactBody(params),
        options,
      }),
    );
  }

  /** Queues a `webhook_endpoint.test` event to this endpoint only. Returns the (pending) delivery. */
  sendTest(id: string, options?: RequestOptions): Promise<WebhookDelivery> {
    return data(
      this.http.request<WebhookDelivery>({ method: 'POST', path: `/webhook_endpoints/${seg(id)}/test`, options }),
    );
  }

  /** The endpoint's deliveries, newest first (kept 30 days). */
  listDeliveries(id: string, params?: WebhookDeliveryListParams): ListPromise<WebhookDelivery> {
    return listOf<WebhookDelivery>(
      this.http,
      `/webhook_endpoints/${seg(id)}/deliveries`,
      params,
    );
  }
}

/** `/v1/webhook_deliveries` */
export class WebhookDeliveries {
  constructor(private readonly http: HttpClient) {}

  /** Sends a `failed` or `pending` delivery again now. */
  retry(id: string, options?: RequestOptions): Promise<WebhookDelivery> {
    return data(
      this.http.request<WebhookDelivery>({ method: 'POST', path: `/webhook_deliveries/${seg(id)}/retry`, options }),
    );
  }
}

/** `/v1/events` */
export class Events {
  constructor(private readonly http: HttpClient) {}

  retrieve(id: string, options?: RequestOptions): Promise<KlyzioPayEvent> {
    return data(this.http.request<KlyzioPayEvent>({ method: 'GET', path: `/events/${seg(id)}`, options }));
  }

  /** Events of the key's mode, newest first (kept 30 days). Use it to catch up after downtime. */
  list(params?: EventListParams): ListPromise<KlyzioPayEvent> {
    return listOf<KlyzioPayEvent>(this.http, '/events', params);
  }
}

/** `/v1/products`: what you sell on a subscription. Nothing is deleted: archive with `active: false`. */
export class Products {
  constructor(private readonly http: HttpClient) {}

  /** Creates a product, with its first price when `price` is sent. */
  create(params: ProductCreateParams, options?: RequestOptions): Promise<Product> {
    return data(this.http.request<Product>({ method: 'POST', path: '/products', body: params, options }));
  }

  /** The product with all its prices. */
  retrieve(id: string, options?: RequestOptions): Promise<Product> {
    return data(this.http.request<Product>({ method: 'GET', path: `/products/${seg(id)}`, options }));
  }

  /** Name, description, or archive (`active: false`) / restore. */
  update(id: string, params: ProductUpdateParams, options?: RequestOptions): Promise<Product> {
    return data(
      this.http.request<Product>({ method: 'PATCH', path: `/products/${seg(id)}`, body: params, options }),
    );
  }

  /** Products of the key's mode, newest first. */
  list(params?: ProductListParams): ListPromise<Product> {
    return listOf<Product>(this.http, '/products', params);
  }
}

/** `/v1/prices`: a product's price and billing schedule. Amount and schedule never change. */
export class Prices {
  constructor(private readonly http: HttpClient) {}

  /** Adds a price to an active product: `POST /v1/products/{id}/prices`. */
  create(productId: string, params: PriceCreateParams, options?: RequestOptions): Promise<Price> {
    return data(
      this.http.request<Price>({
        method: 'POST',
        path: `/products/${seg(productId)}/prices`,
        body: params,
        options,
      }),
    );
  }

  /** Nickname, or archive (`active: false`) / restore. */
  update(id: string, params: PriceUpdateParams, options?: RequestOptions): Promise<Price> {
    return data(
      this.http.request<Price>({ method: 'PATCH', path: `/prices/${seg(id)}`, body: params, options }),
    );
  }
}

/** `/v1/coupons`: a discount on a subscription. The discount itself never changes. */
export class Coupons {
  constructor(private readonly http: HttpClient) {}

  create(params: CouponCreateParams, options?: RequestOptions): Promise<Coupon> {
    return data(this.http.request<Coupon>({ method: 'POST', path: '/coupons', body: params, options }));
  }

  retrieve(id: string, options?: RequestOptions): Promise<Coupon> {
    return data(this.http.request<Coupon>({ method: 'GET', path: `/coupons/${seg(id)}`, options }));
  }

  /** Name, or archive (`active: false`) / restore. */
  update(id: string, params: CouponUpdateParams, options?: RequestOptions): Promise<Coupon> {
    return data(
      this.http.request<Coupon>({ method: 'PATCH', path: `/coupons/${seg(id)}`, body: params, options }),
    );
  }

  /** Coupons of the key's mode, newest first. */
  list(params?: CouponListParams): ListPromise<Coupon> {
    return listOf<Coupon>(this.http, '/coupons', params);
  }
}

/**
 * `/v1/subscriptions`: bills a price every period. Each period's invoice is emailed to the customer with a
 * payment link; once paid, its GST tax invoice is issued.
 */
export class Subscriptions {
  constructor(private readonly http: HttpClient) {}

  /** Starts a subscription and sends its first invoice. */
  create(params: SubscriptionCreateParams, options?: RequestOptions): Promise<SubscriptionWithDetails> {
    return data(
      this.http.request<SubscriptionWithDetails>({
        method: 'POST',
        path: '/subscriptions',
        body: params,
        options,
      }),
    );
  }

  /** The subscription with its invoices and history. */
  retrieve(id: string, options?: RequestOptions): Promise<SubscriptionWithDetails> {
    return data(
      this.http.request<SubscriptionWithDetails>({
        method: 'GET',
        path: `/subscriptions/${seg(id)}`,
        options,
      }),
    );
  }

  /** `cancel_at_period_end: true` ends it when the current period ends; `false` keeps it renewing. */
  update(
    id: string,
    params: SubscriptionUpdateParams,
    options?: RequestOptions,
  ): Promise<SubscriptionWithDetails> {
    return data(
      this.http.request<SubscriptionWithDetails>({
        method: 'PATCH',
        path: `/subscriptions/${seg(id)}`,
        body: params,
        options,
      }),
    );
  }

  /** Ends it now. Open invoices are voided. */
  cancel(id: string, options?: RequestOptions): Promise<SubscriptionWithDetails> {
    return data(
      this.http.request<SubscriptionWithDetails>({
        method: 'POST',
        path: `/subscriptions/${seg(id)}/cancel`,
        options,
      }),
    );
  }

  /** Test keys only: bills the next period now, so you can test renewals without waiting. */
  testRenew(id: string, options?: RequestOptions): Promise<SubscriptionWithDetails> {
    return data(
      this.http.request<SubscriptionWithDetails>({
        method: 'POST',
        path: `/subscriptions/${seg(id)}/test-renew`,
        options,
      }),
    );
  }

  /** Subscriptions of the key's mode, newest first (without invoices and history). */
  list(params?: SubscriptionListParams): ListPromise<Subscription> {
    return listOf<Subscription>(this.http, '/subscriptions', params);
  }
}

/** `/v1/subscription-invoices`: one bill of a subscription period. */
export class SubscriptionInvoices {
  constructor(private readonly http: HttpClient) {}

  /** Emails an open invoice again (with a new payment link if the old one expired). */
  send(id: string, options?: RequestOptions): Promise<SubscriptionInvoice> {
    return data(
      this.http.request<SubscriptionInvoice>({
        method: 'POST',
        path: `/subscription-invoices/${seg(id)}/send`,
        options,
      }),
    );
  }

  /** An open invoice can no longer be paid. */
  void(id: string, options?: RequestOptions): Promise<SubscriptionInvoice> {
    return data(
      this.http.request<SubscriptionInvoice>({
        method: 'POST',
        path: `/subscription-invoices/${seg(id)}/void`,
        options,
      }),
    );
  }
}
