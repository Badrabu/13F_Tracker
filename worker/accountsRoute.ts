// Account and billing routes. Everything here is optional: with no D1 binding the app behaves as before
// and /api/auth/me reports { accounts: false } so the UI hides sign-in.
import { clearSessionCookie, consumeLogin, deleteAccount, endSession, normalizeEmail, readCookie, requestLogin, sameOrigin, sessionCookie, sessionUser, SESSION_COOKIE, type D1Like } from "../server/accounts";
import { applyStripeEvent, billingConfigured, createCheckout, createPortal, verifyStripeSignature, type BillingEnv, type StripeEvent } from "../server/billing";
import { mailConfigured, sendSignInEmail, type MailEnv } from "../server/mail";

export type AccountEnv = BillingEnv & MailEnv & { DB?: D1Like; DEV_LOGIN?: string; AUTH_PEPPER?: string };

const reply = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...extra } });
const readJson = async (request: Request): Promise<Record<string, unknown>> => {
  try { const v = await request.json(); return v && typeof v === "object" ? (v as Record<string, unknown>) : {}; } catch { return {}; }
};

export async function handleAccounts(request: Request, env: AccountEnv, url: URL): Promise<Response | null> {
  const p = url.pathname;
  if (!p.startsWith("/api/auth/") && !p.startsWith("/api/billing/")) return null;
  const db = env.DB;
  const now = Math.floor(Date.now() / 1000);
  const secure = url.protocol === "https:";
  const post = request.method === "POST";
  const session = readCookie(request.headers.get("cookie"), SESSION_COOKIE);

  try {
    if (p === "/api/auth/me" && request.method === "GET") {
      if (!db) return reply({ accounts: false, billing: false, user: null });
      return reply({ accounts: true, billing: billingConfigured(env), user: await sessionUser(db, session, now) }, 200, { vary: "Cookie" });
    }
    if (!db) return reply({ error: "Accounts are not set up on this deployment." }, 501);

    // Stripe calls this server to server: no cookie, no Origin, authenticated by signature.
    if (p === "/api/billing/webhook" && post) {
      if (!billingConfigured(env)) return reply({ error: "Billing is not configured." }, 501);
      const raw = await request.text();
      if (!(await verifyStripeSignature(raw, request.headers.get("stripe-signature"), env.STRIPE_WEBHOOK_SECRET as string, now))) return reply({ error: "Bad signature." }, 400);
      let event: StripeEvent;
      try { event = JSON.parse(raw) as StripeEvent; } catch { return reply({ error: "Bad payload." }, 400); }
      await applyStripeEvent(db, event, now);
      return reply({ received: true });
    }

    if (post && !sameOrigin(request)) return reply({ error: "Cross-site request refused." }, 403);

    if (p === "/api/auth/request" && post) {
      const email = normalizeEmail((await readJson(request)).email);
      if (!email) return reply({ error: "Enter a valid email address." }, 400);
      const dev = env.DEV_LOGIN === "1";
      if (!dev && !mailConfigured(env)) return reply({ error: "Email sign-in is not configured on this deployment." }, 501);
      const out = await requestLogin(db, email, request.headers.get("cf-connecting-ip") || "", now, env.AUTH_PEPPER || "");
      if (!out.ok) return reply({ error: "Too many sign-in requests. Try again in an hour." }, 429);
      const link = `${url.origin}/#/signin?token=${out.token}`;
      if (dev) return reply({ ok: true, devLink: link }); // local testing only: never set DEV_LOGIN in production
      if (!(await sendSignInEmail(env, email, link))) return reply({ error: "We could not send the email. Try again shortly." }, 502);
      return reply({ ok: true });
    }
    if (p === "/api/auth/verify" && post) {
      const out = await consumeLogin(db, (await readJson(request)).token, now);
      if (!out) return reply({ error: "That sign-in link has expired or was already used. Request a new one." }, 400);
      return reply({ ok: true, user: await sessionUser(db, out.sessionToken, now) }, 200, { "set-cookie": sessionCookie(out.sessionToken, secure) });
    }
    if (p === "/api/auth/logout" && post) {
      await endSession(db, session);
      return reply({ ok: true }, 200, { "set-cookie": clearSessionCookie(secure) });
    }

    const user = await sessionUser(db, session, now);
    if (!user) return reply({ error: "Sign in first." }, 401);

    if (p === "/api/auth/delete" && post) {
      if ((await readJson(request)).confirm !== true) return reply({ error: "Confirmation required." }, 400);
      await deleteAccount(db, user.id);
      return reply({ ok: true }, 200, { "set-cookie": clearSessionCookie(secure) });
    }
    const customerOf = async () => (await db.prepare("SELECT stripe_customer AS c FROM subscriptions WHERE user_id = ?").bind(user.id).first<{ c: string | null }>())?.c ?? null;
    if (p === "/api/billing/checkout" && post) {
      if (!billingConfigured(env)) return reply({ error: "Billing is not configured." }, 501);
      if (user.plan === "plus") return reply({ error: "You already have Plus. Use Manage billing to change it." }, 409);
      const interval = (await readJson(request)).interval === "year" ? "year" : "month";
      return reply({ url: await createCheckout(env, { userId: user.id, email: user.email, interval, origin: url.origin, customer: await customerOf() }) });
    }
    if (p === "/api/billing/portal" && post) {
      if (!billingConfigured(env)) return reply({ error: "Billing is not configured." }, 501);
      const customer = await customerOf();
      if (!customer) return reply({ error: "No billing account yet." }, 404);
      return reply({ url: await createPortal(env, { customer, origin: url.origin }) });
    }
    return reply({ error: "Not found." }, 404);
  } catch (err) {
    console.error("accounts route failed", p, err instanceof Error ? err.message : err);
    return reply({ error: "Something went wrong. Try again." }, 500);
  }
}
