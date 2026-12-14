/**
 * Types of every object the KlyzioPay API returns and every parameter it takes.
 * Field names are the API's own (snake_case). Empty-value rule: an object with nothing in it is
 * `null`, an array with nothing in it is `[]` (never `null`).
 */

export type Mode = 'test' | 'live';
export type Currency = 'INR' | 'USD' | 'EUR' | 'GBP';

// ---------------------------------------------------------------- payments

export type PaymentStatus = 'created' | 'pending' | 'succeeded' | 'failed' | 'cancelled';

export type PaymentFailureCode =
  | 'card_declined'
  | 'risk_declined'
  | 'authentication_timeout'
  | 'invalid_request'
  | 'processing_error'
  | 'configuration_error'
  | 'customer_cancelled'
  | 'abandoned';

export type PaymentMethodType = 'card' | 'upi' | 'netbanking' | 'pay_later' | 'other';

export interface Customer {
  name: string | null;
  email: string | null;
  /** Digits only (6–15), without the country code. */
  phone: string | null;
}

/** How the customer paid. Never holds card numbers. */
export interface PaymentMethod {
  type: PaymentMethodType;
  /** e.g. `VISA`, `MASTERCARD`. `null` when not a card or unknown. */
  card_brand: string | null;
  /** e.g. `CREDIT`, `DEBIT`. `null` when not a card or unknown. */
  card_type: string | null;
  /** ISO 3166 country of the card, when known. */
  country: string | null;
}

export interface Payment {
  /** `pay_` + 20 letters/digits. */
  id: string;
  mode: Mode;
  /** Minor units, e.g. `49900` = ₹499.00. */
  amount: number;
  currency: Currency;
  status: PaymentStatus;
  /** `null` unless `failed` / `cancelled`. */
  failure_code: PaymentFailureCode | null;
  /** Refunded or being refunded, minor units. `0` if none. */
  amount_refunded: number;
  /**
   * The part of `amount_refunded` still in progress at the payment network, minor units. `0` once every refund
   * is complete. Optional: older API versions don't send it.
   */
  amount_refund_pending?: number;
  description: string | null;
  /** Your own order id. */
  reference: string | null;
  customer: Customer | null;
  method: PaymentMethod | null;
  /** The payment page. `null` once the payment is final. */
  checkout_url: string | null;
  return_url: string;
  /** The recurring payment (mandate) this payment set up or charged. `null` otherwise. */
  mandate_id: string | null;
  /** ISO 8601, UTC. */
  created_at: string;
  /** ISO 8601, UTC. */
  updated_at: string;
}

export interface CustomerParams {
  name?: string | null;
  email?: string | null;
  phone?: string | null;
}

export interface PaymentCreateParams {
  /** Minor units, from `100` to `1000000000`. */
  amount: number;
  currency: Currency;
  /** Where the customer is sent afterwards. `https` (plain `http` only for `localhost`). */
  return_url: string;
  /** Up to 200 characters. */
  description?: string | null;
  /** Your order id, up to 100 characters. */
  reference?: string | null;
  /** Send `null` (or leave it out) when you have no customer details. Never `{}`. */
  customer?: CustomerParams | null;
}

/** `any`: payments with a refund; `in_progress`: a refund isn't complete yet; `partial` / `full`: complete refunds. */
export type PaymentRefundFilter = 'any' | 'in_progress' | 'partial' | 'full';

export interface PaymentListParams {
  status?: PaymentStatus;
  /** Only payments with refunds (see `PaymentRefundFilter`). */
  refund?: PaymentRefundFilter;
  /** Matches the exact payment id, or part of your `reference` or the customer's email. */
  q?: string;
  /** 1–100, default 25. */
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- refunds

export type RefundStatus = 'pending' | 'succeeded' | 'failed';

export interface Refund {
  /** `rf_` + 20 letters/digits. */
  id: string;
  payment_id: string;
  mode: Mode;
  /** Minor units. */
  amount: number;
  currency: Currency;
  status: RefundStatus;
  reason: string | null;
  /**
   * When the refund was adjusted: your balance didn't cover it, so it was paid to the customer first and taken
   * from your next payment. `null` = not adjusted. Optional: older API versions don't send it.
   */
  adjusted_at?: string | null;
  created_at: string;
  updated_at: string;
}

export interface RefundCreateParams {
  /** Minor units. `null` or left out = everything still refundable. */
  amount?: number | null;
  /** Your note, up to 200 characters. */
  reason?: string | null;
}

export interface RefundListParams {
  status?: RefundStatus;
  payment_id?: string;
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- events

export type PaymentEventType =
  | 'payment.created'
  | 'payment.pending'
  | 'payment.succeeded'
  | 'payment.failed'
  | 'payment.cancelled';

export type RefundEventType = 'refund.created' | 'refund.succeeded' | 'refund.failed';

export type SubscriptionEventType =
  | 'subscription.created'
  | 'subscription.updated'
  | 'subscription.renewed'
  | 'subscription.past_due'
  | 'subscription.reactivated'
  | 'subscription.cancelled';

export type SubscriptionInvoiceEventType =
  | 'subscription_invoice.created'
  | 'subscription_invoice.paid'
  | 'subscription_invoice.voided';

/** Event types an endpoint can subscribe to. */
export type EnabledEventType =
  | PaymentEventType
  | RefundEventType
  | SubscriptionEventType
  | SubscriptionInvoiceEventType;

export type EventType = EnabledEventType | 'webhook_endpoint.test';

interface EventBase<TType extends EventType, TObject> {
  /** `evt_` + 24 letters/digits. The same across retries and endpoints: use it to skip duplicates. */
  id: string;
  type: TType;
  mode: Mode;
  /** When the change happened (not when it was sent). ISO 8601, UTC. */
  created_at: string;
  /** The object as it was at the moment of the event. */
  data: { object: TObject };
}

export type PaymentEvent = { [T in PaymentEventType]: EventBase<T, Payment> }[PaymentEventType];
export type RefundEvent = { [T in RefundEventType]: EventBase<T, Refund> }[RefundEventType];
/** `data.object` is the subscription without `invoices` and `events` (as in `subscriptions.list`). */
export type SubscriptionWebhookEvent = {
  [T in SubscriptionEventType]: EventBase<T, Subscription>;
}[SubscriptionEventType];
export type SubscriptionInvoiceWebhookEvent = {
  [T in SubscriptionInvoiceEventType]: EventBase<T, SubscriptionInvoice>;
}[SubscriptionInvoiceEventType];
export type WebhookEndpointTestEvent = EventBase<'webhook_endpoint.test', { message: string }>;

/**
 * An event, as sent to your webhook endpoint and returned by `events`. Narrow it on `type`:
 * `if (event.type === 'payment.succeeded') event.data.object // Payment`.
 * New event types may be added later (sent to `"*"` endpoints only), so keep a default branch.
 */
export type KlyzioPayEvent =
  | PaymentEvent
  | RefundEvent
  | SubscriptionWebhookEvent
  | SubscriptionInvoiceWebhookEvent
  | WebhookEndpointTestEvent;

export interface EventListParams {
  /** One event type, or a prefix with `*`, e.g. `payment.*`. */
  type?: string;
  /** ISO 8601. Only events after this time. */
  created_after?: string;
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- webhook endpoints and deliveries

export type WebhookEndpointStatus = 'enabled' | 'disabled';

export interface WebhookEndpoint {
  /** `we_` + 20 letters/digits. */
  id: string;
  mode: Mode;
  url: string;
  description: string | null;
  /** Event types, or `['*']` for all. Never empty. */
  enabled_events: string[];
  status: WebhookEndpointStatus;
  /** `manual` (you turned it off) or `gone` (your server answered 410). `null` when enabled. */
  disabled_reason: 'manual' | 'gone' | null;
  /** While a secret rotation overlap is running: when the old secret stops being used. */
  secret_rotation_expires_at: string | null;
  /** `url` (KlyzioPay sends to `url`) or `cli` (the endpoint of `npx @klyziopay/node listen`, test mode). */
  kind?: 'url' | 'cli';
  /** `cli` endpoints: when a `listen` last asked for events. `null` for `url` endpoints. */
  last_seen_at?: string | null;
  created_at: string;
  updated_at: string;
}

/** Returned only by create and rotate: the signing secret (`whsec_…`). It can't be shown again. */
export interface WebhookEndpointWithSecret extends WebhookEndpoint {
  secret: string;
}

export interface WebhookEndpointCreateParams {
  url: string;
  /** One or more event types (not `webhook_endpoint.test`), or `['*']`. */
  enabled_events: (EnabledEventType | '*')[];
  description?: string | null;
}

/** Send only the fields to change. At least one is required. */
export interface WebhookEndpointUpdateParams {
  url?: string;
  enabled_events?: (EnabledEventType | '*')[];
  /** `null` clears it. */
  description?: string | null;
  status?: WebhookEndpointStatus;
}

export interface WebhookEndpointRotateSecretParams {
  /** 0–72, default 24. `0` stops using the old secret at once. */
  expire_previous_in_hours?: number;
}

export interface DeletedWebhookEndpoint {
  id: string;
  deleted: true;
}

export type WebhookDeliveryStatus = 'pending' | 'succeeded' | 'failed';

export interface WebhookDelivery {
  /** `whd_` + 20 letters/digits. */
  id: string;
  endpoint_id: string;
  event_id: string;
  event_type: string;
  status: WebhookDeliveryStatus;
  attempts: number;
  next_attempt_at: string | null;
  last_attempt_at: string | null;
  last_response_status: number | null;
  /** e.g. `timeout`, `connection_failed`, `http_500`, `address_not_allowed`. */
  last_error: string | null;
  /** First 2 KB of your server's last answer. `null` when there was none. */
  last_response_body?: string | null;
  /** How long your server took to answer the last attempt, in milliseconds. */
  last_response_ms?: number | null;
  created_at: string;
  updated_at: string;
}

export interface WebhookDeliveryListParams {
  status?: WebhookDeliveryStatus;
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- billing (products, prices, coupons)

export type BillingInterval = 'week' | 'month' | 'year';
/** `flat` = one price per period; `per_seat` = `unit_amount` × the subscription's `quantity`. */
export type Pricing = 'flat' | 'per_seat';

export interface Price {
  /** `price_` + 20 letters/digits. */
  id: string;
  product_id: string;
  mode: Mode;
  currency: Currency;
  /** Minor units, per seat for `per_seat`. Never changes. */
  unit_amount: number;
  interval: BillingInterval;
  /** Bill every N intervals, e.g. `interval: 'month', interval_count: 3` = quarterly. */
  interval_count: number;
  pricing: Pricing;
  nickname: string | null;
  /** `false` = archived: no new subscriptions; existing ones keep billing. */
  active: boolean;
  created_at: string;
  updated_at: string;
}

export interface Product {
  /** `prod_` + 20 letters/digits. */
  id: string;
  mode: Mode;
  name: string;
  description: string | null;
  active: boolean;
  /** Every price, newest first, archived ones too. `[]` if none. */
  prices: Price[];
  created_at: string;
  updated_at: string;
}

export interface PriceCreateParams {
  currency: Currency;
  /** Minor units. */
  unit_amount: number;
  interval: BillingInterval;
  /** Default 1. At most 156 weeks, 36 months or 3 years. */
  interval_count?: number;
  /** Default `flat`. */
  pricing?: Pricing;
  nickname?: string | null;
}

export interface ProductCreateParams {
  name: string;
  description?: string | null;
  /** The first price, created with the product. `null` / left out = add prices later. */
  price?: PriceCreateParams | null;
}

/** Send at least one field. `active: false` archives, `true` restores. */
export interface ProductUpdateParams {
  name?: string;
  description?: string | null;
  active?: boolean;
}

/** Send at least one field. Amount and schedule never change: archive and add a new price instead. */
export interface PriceUpdateParams {
  nickname?: string | null;
  active?: boolean;
}

export interface ProductListParams {
  active?: boolean;
  limit?: number;
  cursor?: string;
}

export type CouponDuration = 'once' | 'repeating' | 'forever';
export type CouponStatus = 'active' | 'expired' | 'used_up' | 'archived';

export interface Coupon {
  /** `cpn_` + 20 letters/digits. */
  id: string;
  mode: Mode;
  name: string;
  /** Upper case. `null` = no code (applied by id only). */
  code: string | null;
  /** Basis points: 1000 = 10 %. Set when the coupon is a percentage. */
  percent_off_bp: number | null;
  /** Minor units of `currency`. Set when the coupon is a fixed amount. */
  amount_off: number | null;
  currency: Currency | null;
  duration: CouponDuration;
  /** For `repeating` only. */
  duration_in_cycles: number | null;
  /** ISO 8601: the last moment it can be used (end of that day, India time). `null` = no end. */
  redeem_by: string | null;
  max_redemptions: number | null;
  times_redeemed: number;
  active: boolean;
  status: CouponStatus;
  created_at: string;
  updated_at: string;
}

/** Send `percent_off_bp` **or** `amount_off` + `currency`. */
export interface CouponCreateParams {
  name: string;
  /** 3–30 letters, digits, `-` or `_`; saved in upper case. */
  code?: string | null;
  percent_off_bp?: number | null;
  amount_off?: number | null;
  currency?: Currency | null;
  duration: CouponDuration;
  /** Required for `repeating`, 1–36. */
  duration_in_cycles?: number | null;
  /** `YYYY-MM-DD`, the last day (India time) it can be used. */
  redeem_by?: string | null;
  max_redemptions?: number | null;
}

export interface CouponUpdateParams {
  name?: string;
  active?: boolean;
}

export interface CouponListParams {
  status?: CouponStatus;
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- subscriptions

export type SubscriptionStatus = 'active' | 'past_due' | 'cancelled';
export type SubscriptionInvoiceStatus = 'open' | 'paid' | 'void';

export interface SubscriptionCustomer {
  name: string;
  /** Every invoice is emailed here with its payment link. */
  email: string;
  phone: string | null;
}

/** What goes on each GST tax invoice once a bill is paid. Prices include GST. */
export interface SubscriptionTax {
  /** An Indian State or union territory (e.g. `Maharashtra`), or `outside_india`. */
  place_of_supply: string;
  /** Country of destination, with `outside_india`. */
  country: string | null;
  /** Percent as text: `"18"`, `"5"`, `"0"`. */
  gst_rate: string;
  hsn_sac: string | null;
  buyer_gstin: string | null;
  buyer_address: string | null;
}

export interface SubscriptionInvoiceLine {
  description: string;
  quantity: number;
  /** Minor units; negative for a discount line. */
  unit_amount: number;
  amount: number;
}

export interface SubscriptionInvoice {
  /** `sinv_` + 20 letters/digits. */
  id: string;
  subscription_id: string;
  mode: Mode;
  /** 1 = the first billing period. */
  cycle: number;
  period_start: string;
  period_end: string;
  currency: Currency;
  lines: SubscriptionInvoiceLine[];
  subtotal: number;
  discount: number;
  total: number;
  status: SubscriptionInvoiceStatus;
  due_at: string;
  /** Open and past `due_at`. */
  overdue: boolean;
  /** The customer's payment page while open; `null` otherwise. */
  pay_url: string | null;
  payment_link_id: string | null;
  payment_id: string | null;
  paid_at: string | null;
  voided_at: string | null;
  /** The GST tax invoice issued once paid. */
  tax_invoice_id: string | null;
  tax_invoice_number: string | null;
  emailed_at: string | null;
  created_at: string;
}

export interface SubscriptionEvent {
  /** e.g. `created`, `invoice_created`, `invoice_paid`, `renewed`, `cancelled`. */
  type: string;
  invoice_id: string | null;
  data: Record<string, unknown> | null;
  created_at: string;
}

export interface Subscription {
  /** `sub_` + 20 letters/digits. */
  id: string;
  mode: Mode;
  status: SubscriptionStatus;
  customer: SubscriptionCustomer;
  product: { id: string; name: string };
  price: {
    id: string;
    currency: Currency;
    unit_amount: number;
    interval: BillingInterval;
    interval_count: number;
    pricing: Pricing;
    nickname: string | null;
  };
  quantity: number;
  coupon: { id: string; name: string; code: string | null } | null;
  /** How bills are collected: an emailed invoice with a payment link. */
  collection_method: 'send_invoice';
  days_until_due: number;
  tax: SubscriptionTax;
  cycle: number;
  current_period_start: string;
  current_period_end: string;
  /** `null` when it ends at period end or has ended. */
  next_invoice_at: string | null;
  cancel_at_period_end: boolean;
  cancelled_at: string | null;
  created_at: string;
  updated_at: string;
}

/** What create, retrieve and every action return: the subscription with its invoices and history. */
export interface SubscriptionWithDetails extends Subscription {
  /** Newest first. */
  invoices: SubscriptionInvoice[];
  /** Newest first (the newest 100). */
  events: SubscriptionEvent[];
}

export interface SubscriptionCreateParams {
  price_id: string;
  /** Seats for a `per_seat` price; must be 1 (default) for `flat`. */
  quantity?: number;
  customer: { name: string; email: string; phone?: string | null };
  coupon_id?: string | null;
  /** 1–60, default 7. */
  days_until_due?: number;
  tax: {
    place_of_supply: string;
    country?: string | null;
    gst_rate: string;
    hsn_sac?: string | null;
    buyer_gstin?: string | null;
    buyer_address?: string | null;
  };
}

export interface SubscriptionUpdateParams {
  /** `true` = ends when the current period ends; `false` = keeps renewing. */
  cancel_at_period_end: boolean;
}

export interface SubscriptionListParams {
  status?: SubscriptionStatus;
  limit?: number;
  cursor?: string;
}

// ---------------------------------------------------------------- requests and lists

/** Per-request options, the last argument of every method. */
export interface RequestOptions {
  /**
   * `Idempotency-Key` for POST/PATCH (8–100 letters, digits, `-` or `_`). When left out the SDK
   * generates one (`sdk_<uuid>`). The same key is reused for the SDK's own retries.
   */
  idempotencyKey?: string;
  /** Overrides the client's `timeoutMs` for this call. */
  timeoutMs?: number;
  /** Overrides the client's `maxRetries` for this call. */
  maxRetries?: number;
}

/** One page of a list. */
export interface Page<T> {
  data: T[];
  hasMore: boolean;
  /** Pass as `cursor` to get the next page. `null` on the last page. */
  nextCursor: string | null;
}
