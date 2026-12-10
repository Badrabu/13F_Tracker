import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import fs from "node:fs";
import test from "node:test";
import Database from "better-sqlite3";
import { consumeLogin, deleteAccount, EMAIL_LIMIT, endSession, IP_LIMIT, LOGIN_TTL, normalizeEmail, planOf, requestLogin, sessionUser, SESSION_TTL, type D1Like, type D1Stmt } from "../server/accounts";
import { applyStripeEvent, createCheckout, createPortal, verifyStripeSignature, type StripeEvent } from "../server/billing";

/** A D1-shaped wrapper over SQLite so the real migration and SQL are what gets tested. */
function freshDb(): D1Like {
  const db = new Database(":memory:");
  db.pragma("foreign_keys = ON");
  db.exec(fs.readFileSync("migrations/0001_accounts.sql", "utf8"));
  return {
    prepare(sql: string) {
      const stmt = db.prepare(sql);
      const make = (vals: unknown[]): D1Stmt => ({
        bind: (...v) => make(v),
        first: async <T,>() => ((stmt.get(...vals) as T | undefined) ?? null),
        all: async <T,>() => ({ results: stmt.all(...vals) as T[] }),
        run: async () => ({ meta: { changes: stmt.run(...vals).changes } }),
      });
      return make([]);
    },
  };
}
const T0 = 1_800_000_000;
async function signIn(db: D1Like, email = "ana@example.com", now = T0) {
  const req = await requestLogin(db, email, "1.2.3.4", now);
  assert.equal(req.ok, true);
  return (await consumeLogin(db, (req as { token: string }).token, now + 5))!;
}

test("emails are normalised and junk is refused", () => {
  assert.equal(normalizeEmail("  Ana@Example.COM "), "ana@example.com");
  for (const bad of ["", "a@b", "no at.com", "a b@c.com", 5, null, "x".repeat(260) + "@a.com"]) assert.equal(normalizeEmail(bad), null);
});

test("a sign-in link works once, then becomes a session", async () => {
  const db = freshDb();
  const req = await requestLogin(db, "ana@example.com", "1.2.3.4", T0);
  assert.ok(req.ok);
  const token = (req as { token: string }).token;
  const raw = await db.prepare("SELECT token_hash FROM login_tokens").all<{ token_hash: string }>();
  assert.ok(!raw.results.some((r) => r.token_hash === token), "the raw token must never be stored");
  const s = await consumeLogin(db, token, T0 + 60);
  assert.ok(s && s.email === "ana@example.com");
  assert.equal(await consumeLogin(db, token, T0 + 61), null); // single use
  const me = await sessionUser(db, s!.sessionToken, T0 + 120);
  assert.deepEqual({ email: me?.email, plan: me?.plan }, { email: "ana@example.com", plan: "free" });
  assert.equal((await signIn(db, "ana@example.com", T0 + 200)).userId, s!.userId); // same person, same id
});

test("expired, malformed and unknown tokens are refused", async () => {
  const db = freshDb();
  const req = (await requestLogin(db, "ana@example.com", "1.1.1.1", T0)) as { token: string };
  assert.equal(await consumeLogin(db, req.token, T0 + LOGIN_TTL + 1), null);
  for (const bad of [undefined, 5, "", "short", "x".repeat(300), "A".repeat(43)]) assert.equal(await consumeLogin(db, bad, T0), null);
});

test("sign-in requests are rate limited per address and per IP", async () => {
  const db = freshDb();
  for (let i = 0; i < EMAIL_LIMIT; i++) assert.equal((await requestLogin(db, "ana@example.com", "9.9.9.9", T0 + i)).ok, true);
  assert.deepEqual(await requestLogin(db, "ana@example.com", "9.9.9.9", T0 + 10), { ok: false, reason: "rate" });
  assert.equal((await requestLogin(db, "ana@example.com", "9.9.9.9", T0 + 3700)).ok, true); // an hour later
  const db2 = freshDb();
  for (let i = 0; i < IP_LIMIT; i++) assert.equal((await requestLogin(db2, `u${i}@example.com`, "8.8.8.8", T0)).ok, true);
  assert.equal((await requestLogin(db2, "new@example.com", "8.8.8.8", T0)).ok, false);
  assert.equal((await requestLogin(db2, "new@example.com", "7.7.7.7", T0)).ok, true);
});

test("sessions expire, can be ended, and accounts can be deleted", async () => {
  const db = freshDb();
  const s = await signIn(db);
  assert.equal(await sessionUser(db, s.sessionToken, T0 + SESSION_TTL + 10), null);
  assert.ok(await sessionUser(db, s.sessionToken, T0 + 100));
  await endSession(db, s.sessionToken);
  assert.equal(await sessionUser(db, s.sessionToken, T0 + 100), null);
  const s2 = await signIn(db, "ana@example.com", T0 + 500);
  await deleteAccount(db, s2.userId);
  assert.equal(await sessionUser(db, s2.sessionToken, T0 + 600), null);
  assert.equal(await db.prepare("SELECT id FROM users").first(), null);
});

test("plan is Plus only while the subscription is paid, with a short grace", () => {
  assert.equal(planOf(null, T0), "free");
  assert.equal(planOf({ status: "active", renews_at: T0 + 1000 }, T0), "plus");
  assert.equal(planOf({ status: "trialing", renews_at: null }, T0), "plus");
  assert.equal(planOf({ status: "active", renews_at: T0 - 86_400 }, T0), "plus"); // renewal notice a day late
  assert.equal(planOf({ status: "active", renews_at: T0 - 5 * 86_400 }, T0), "free");
  for (const s of ["canceled", "incomplete", "unpaid", "incomplete_expired"]) assert.equal(planOf({ status: s, renews_at: T0 + 1e6 }, T0), "free");
});

test("Stripe signatures: valid, tampered, wrong secret and stale are told apart", async () => {
  const body = '{"id":"evt_1"}', secret = "whsec_test", t = T0;
  const sig = createHmac("sha256", secret).update(`${t}.${body}`).digest("hex");
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 10), true);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=deadbeef,v1=${sig}`, secret, t + 10), true); // any v1 may match
  assert.equal(await verifyStripeSignature(body + " ", `t=${t},v1=${sig}`, secret, t + 10), false);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sig}`, "other", t + 10), false);
  assert.equal(await verifyStripeSignature(body, `t=${t},v1=${sig}`, secret, t + 301), false);
  for (const h of [null, "", "garbage", `t=abc,v1=${sig}`, `v1=${sig}`]) assert.equal(await verifyStripeSignature(body, h, secret, t), false);
});

const ev = (id: string, type: string, created: number, object: Record<string, any>): StripeEvent => ({ id, type, created, data: { object } });

test("webhooks drive the plan: subscribe, renew, cancel; duplicates and stale events do nothing", async () => {
  const db = freshDb();
  const s = await signIn(db);
  const sub = (status: string, end: number) => ({ id: "sub_1", customer: "cus_1", status, metadata: { user_id: s.userId }, items: { data: [{ price: { id: "price_m" }, current_period_end: end }] } });
  assert.equal(await applyStripeEvent(db, ev("e1", "checkout.session.completed", T0 + 10, { mode: "subscription", client_reference_id: s.userId, customer: "cus_1", subscription: "sub_1" }), T0 + 11), "applied");
  assert.equal((await sessionUser(db, s.sessionToken, T0 + 12))?.plan, "free"); // checkout alone does not grant Plus
  assert.equal(await applyStripeEvent(db, ev("e2", "customer.subscription.created", T0 + 20, sub("active", T0 + 30 * 86_400)), T0 + 21), "applied");
  const me = await sessionUser(db, s.sessionToken, T0 + 22);
  assert.deepEqual({ plan: me?.plan, hasCustomer: me?.hasCustomer }, { plan: "plus", hasCustomer: true });
  assert.equal(await applyStripeEvent(db, ev("e2", "customer.subscription.created", T0 + 20, sub("active", T0 + 30 * 86_400)), T0 + 23), "duplicate");
  assert.equal(await applyStripeEvent(db, ev("e3", "customer.subscription.deleted", T0 + 100, sub("canceled", T0 + 30 * 86_400)), T0 + 101), "applied");
  assert.equal((await sessionUser(db, s.sessionToken, T0 + 102))?.plan, "free");
  // a late retry of an older "active" update must not resurrect the subscription
  assert.equal(await applyStripeEvent(db, ev("e4", "customer.subscription.updated", T0 + 50, sub("active", T0 + 30 * 86_400)), T0 + 103), "applied");
  assert.equal((await sessionUser(db, s.sessionToken, T0 + 104))?.plan, "free");
  assert.equal(await applyStripeEvent(db, ev("e5", "invoice.paid", T0 + 110, {}), T0 + 111), "ignored");
});

test("an event for an unknown user is ignored, and old-style period ends are read", async () => {
  const db = freshDb();
  assert.equal(await applyStripeEvent(db, ev("x1", "customer.subscription.created", T0, { id: "s", customer: "cus_x", status: "active", metadata: { user_id: "nobody" } }), T0), "ignored");
  const s = await signIn(db);
  await applyStripeEvent(db, ev("x2", "customer.subscription.created", T0 + 5, { id: "s", customer: "cus_2", status: "active", metadata: { user_id: s.userId }, current_period_end: T0 + 999_999 }), T0 + 6);
  const row = await db.prepare("SELECT renews_at FROM subscriptions WHERE user_id = ?").bind(s.userId).first<{ renews_at: number }>();
  assert.equal(row?.renews_at, T0 + 999_999);
  // later events find the user through the customer id when metadata is missing
  await applyStripeEvent(db, ev("x3", "customer.subscription.updated", T0 + 9, { id: "s", customer: "cus_2", status: "past_due", items: { data: [{ current_period_end: T0 + 1 }] } }), T0 + 10);
  assert.equal((await db.prepare("SELECT status FROM subscriptions").first<{ status: string }>())?.status, "past_due");
});

test("checkout and portal sessions are built from the configured prices and never leak Stripe errors", async () => {
  const env = { STRIPE_SECRET_KEY: "sk_test_x", STRIPE_PRICE_MONTHLY: "price_m", STRIPE_PRICE_YEARLY: "price_y" };
  let seen: { url: string; body: URLSearchParams; auth: string | null } | null = null;
  const ok = (async (url: string, init: RequestInit) => { seen = { url, body: new URLSearchParams(String(init.body)), auth: (init.headers as Record<string, string>).authorization }; return new Response(JSON.stringify({ url: "https://checkout.stripe.test/s" }), { status: 200 }); }) as unknown as typeof fetch;
  const url = await createCheckout(env, { userId: "u1", email: "ana@example.com", interval: "year", origin: "https://app.test" }, ok);
  assert.equal(url, "https://checkout.stripe.test/s");
  assert.equal(seen!.auth, "Bearer sk_test_x");
  assert.equal(seen!.body.get("line_items[0][price]"), "price_y");
  assert.equal(seen!.body.get("client_reference_id"), "u1");
  assert.equal(seen!.body.get("subscription_data[metadata][user_id]"), "u1");
  assert.equal(seen!.body.get("customer_email"), "ana@example.com");
  await createCheckout(env, { userId: "u1", email: "ana@example.com", interval: "month", origin: "https://app.test", customer: "cus_9" }, ok);
  assert.equal(seen!.body.get("customer"), "cus_9");
  assert.equal(seen!.body.get("customer_email"), null);
  await createPortal(env, { customer: "cus_9", origin: "https://app.test" }, ok);
  assert.ok(seen!.url.endsWith("/billing_portal/sessions"));
  const bad = (async () => new Response('{"error":{"message":"secret detail"}}', { status: 402 })) as unknown as typeof fetch;
  await assert.rejects(createCheckout(env, { userId: "u1", email: "a@b.co", interval: "month", origin: "x" }, bad), (e: Error) => !/secret detail/.test(e.message));
});
