/**
 * Stripe billing without the SDK: Checkout for sign-up, the customer portal for changes and cancellation,
 * and a webhook that keeps `subscriptions` in step. The webhook is the single source of truth for who is Plus.
 */
import type { D1Like } from "./accounts";

export type BillingEnv = { STRIPE_SECRET_KEY?: string; STRIPE_WEBHOOK_SECRET?: string; STRIPE_PRICE_MONTHLY?: string; STRIPE_PRICE_YEARLY?: string };
export const billingConfigured = (e: BillingEnv) => Boolean(e.STRIPE_SECRET_KEY && e.STRIPE_WEBHOOK_SECRET && e.STRIPE_PRICE_MONTHLY && e.STRIPE_PRICE_YEARLY);

const enc = new TextEncoder();
const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** Stripe-Signature is `t=<unix>,v1=<hmac>`; the HMAC is SHA-256 over `<t>.<raw body>`. Reject stale timestamps. */
export async function verifyStripeSignature(payload: string, header: string | null, secret: string, now: number, tolerance = 300): Promise<boolean> {
  if (!header || !secret) return false;
  const parts = header.split(",").map((p) => p.trim().split("="));
  const t = parts.find(([k]) => k === "t")?.[1];
  const sigs = parts.filter(([k]) => k === "v1").map(([, v]) => v ?? "");
  if (!t || !/^\d+$/.test(t) || !sigs.length || Math.abs(now - Number(t)) > tolerance) return false;
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const expected = hex(await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${payload}`)));
  return sigs.some((s) => safeEqual(s, expected));
}

export type StripeEvent = { id: string; type: string; created: number; data: { object: Record<string, any> } };
type Applied = "applied" | "duplicate" | "ignored";

/** Newer Stripe API versions report the period end on the subscription item, older ones on the subscription. */
const periodEnd = (s: Record<string, any>): number | null => {
  const v = s.current_period_end ?? s.items?.data?.[0]?.current_period_end;
  return typeof v === "number" ? v : null;
};

async function upsertSubscription(db: D1Like, row: { userId: string; customer: string | null; subscription: string | null; status: string; priceId: string | null; renewsAt: number | null; eventAt: number }, now: number) {
  // Only a newer event may overwrite an older one, so a late retry cannot undo a cancellation.
  await db.prepare(
    `INSERT INTO subscriptions (user_id, stripe_customer, stripe_subscription, status, price_id, renews_at, event_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       stripe_customer = COALESCE(excluded.stripe_customer, subscriptions.stripe_customer),
       stripe_subscription = COALESCE(excluded.stripe_subscription, subscriptions.stripe_subscription),
       status = excluded.status, price_id = COALESCE(excluded.price_id, subscriptions.price_id),
       renews_at = COALESCE(excluded.renews_at, subscriptions.renews_at),
       event_at = excluded.event_at, updated_at = excluded.updated_at
     WHERE excluded.event_at >= subscriptions.event_at`,
  ).bind(row.userId, row.customer, row.subscription, row.status, row.priceId, row.renewsAt, row.eventAt, now).run();
}

export async function applyStripeEvent(db: D1Like, event: StripeEvent, now: number): Promise<Applied> {
  const seen = await db.prepare("SELECT id FROM stripe_events WHERE id = ?").bind(event.id).first();
  if (seen) return "duplicate";
  const obj = event.data.object;
  let result: Applied = "ignored";

  if (event.type === "checkout.session.completed" && obj.mode === "subscription" && obj.client_reference_id && obj.customer) {
    const user = await db.prepare("SELECT id FROM users WHERE id = ?").bind(String(obj.client_reference_id)).first();
    if (user) {
      await upsertSubscription(db, { userId: String(obj.client_reference_id), customer: String(obj.customer), subscription: obj.subscription ? String(obj.subscription) : null, status: "incomplete", priceId: null, renewsAt: null, eventAt: event.created }, now);
      result = "applied";
    }
  } else if (/^customer\.subscription\.(created|updated|deleted)$/.test(event.type) && obj.customer) {
    const customer = String(obj.customer);
    let userId: string | null = obj.metadata?.user_id ? String(obj.metadata.user_id) : null;
    if (!userId) userId = (await db.prepare("SELECT user_id FROM subscriptions WHERE stripe_customer = ?").bind(customer).first<{ user_id: string }>())?.user_id ?? null;
    if (userId && (await db.prepare("SELECT id FROM users WHERE id = ?").bind(userId).first())) {
      await upsertSubscription(db, { userId, customer, subscription: obj.id ? String(obj.id) : null, status: event.type.endsWith(".deleted") ? "canceled" : String(obj.status ?? "incomplete"), priceId: obj.items?.data?.[0]?.price?.id ?? null, renewsAt: periodEnd(obj), eventAt: event.created }, now);
      result = "applied";
    }
  }
  await db.prepare("INSERT OR IGNORE INTO stripe_events (id, type, received_at) VALUES (?, ?, ?)").bind(event.id, event.type, now).run();
  return result;
}

type Fetch = typeof fetch;
async function stripePost(env: BillingEnv, path: string, form: Record<string, string>, fetchImpl: Fetch): Promise<Record<string, any>> {
  const res = await fetchImpl(`https://api.stripe.com/v1/${path}`, {
    method: "POST",
    headers: { authorization: `Bearer ${env.STRIPE_SECRET_KEY}`, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(form).toString(),
  });
  if (!res.ok) throw new Error(`Stripe ${path} failed with ${res.status}`); // never echo Stripe's body to the browser
  return (await res.json()) as Record<string, any>;
}

export async function createCheckout(env: BillingEnv, opts: { userId: string; email: string; interval: "month" | "year"; origin: string; customer?: string | null }, fetchImpl: Fetch = fetch): Promise<string> {
  const form: Record<string, string> = {
    mode: "subscription",
    "line_items[0][price]": (opts.interval === "year" ? env.STRIPE_PRICE_YEARLY : env.STRIPE_PRICE_MONTHLY) as string,
    "line_items[0][quantity]": "1",
    success_url: `${opts.origin}/#/account?upgraded=1`,
    cancel_url: `${opts.origin}/#/account`,
    client_reference_id: opts.userId,
    allow_promotion_codes: "true",
    "subscription_data[metadata][user_id]": opts.userId,
  };
  if (opts.customer) form.customer = opts.customer; else form.customer_email = opts.email;
  const out = await stripePost(env, "checkout/sessions", form, fetchImpl);
  if (typeof out.url !== "string") throw new Error("Stripe returned no checkout URL");
  return out.url;
}

export async function createPortal(env: BillingEnv, opts: { customer: string; origin: string }, fetchImpl: Fetch = fetch): Promise<string> {
  const out = await stripePost(env, "billing_portal/sessions", { customer: opts.customer, return_url: `${opts.origin}/#/account` }, fetchImpl);
  if (typeof out.url !== "string") throw new Error("Stripe returned no portal URL");
  return out.url;
}
