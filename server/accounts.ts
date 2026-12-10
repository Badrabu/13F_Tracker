/**
 * Accounts: magic-link sign-in, sessions and the plan a person is on.
 * Pure functions over a D1-compatible database, so they run in the Worker and in tests (SQLite).
 * Tokens are random, shown once (in the email link or the cookie) and stored only as SHA-256 hashes.
 */
export type D1Stmt = {
  bind(...values: unknown[]): D1Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<{ meta?: { changes?: number } }>;
};
export type D1Like = { prepare(sql: string): D1Stmt };

export const LOGIN_TTL = 15 * 60;
export const SESSION_TTL = 30 * 86_400;
export const GRACE = 3 * 86_400; // keep Plus a few days if a renewal webhook is late
export const EMAIL_LIMIT = 5; // sign-in links per address per hour
export const IP_LIMIT = 20; // sign-in links per IP per hour
const HOUR = 3600;
export const SESSION_COOKIE = "fw_session";

const enc = new TextEncoder();
export async function sha256Hex(text: string): Promise<string> {
  const d = await crypto.subtle.digest("SHA-256", enc.encode(text));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export function randomToken(bytes = 32): string {
  const a = crypto.getRandomValues(new Uint8Array(bytes));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function normalizeEmail(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const e = raw.trim().toLowerCase();
  if (e.length < 5 || e.length > 254) return null;
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}

export type LoginRequest = { ok: true; token: string } | { ok: false; reason: "rate" };

/** Create a sign-in token, unless this address or IP has asked too often in the last hour. */
export async function requestLogin(db: D1Like, email: string, ip: string, now: number, pepper = ""): Promise<LoginRequest> {
  const ipHash = await sha256Hex(`${pepper}|${ip || "unknown"}`);
  const since = now - HOUR;
  const byEmail = await db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE email = ? AND created_at > ?").bind(email, since).first<{ n: number }>();
  const byIp = await db.prepare("SELECT COUNT(*) AS n FROM login_tokens WHERE ip_hash = ? AND created_at > ?").bind(ipHash, since).first<{ n: number }>();
  if ((byEmail?.n ?? 0) >= EMAIL_LIMIT || (byIp?.n ?? 0) >= IP_LIMIT) return { ok: false, reason: "rate" };
  const token = randomToken();
  await db.prepare("INSERT INTO login_tokens (token_hash, email, ip_hash, created_at, expires_at) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha256Hex(token), email, ipHash, now, now + LOGIN_TTL).run();
  await db.prepare("DELETE FROM login_tokens WHERE expires_at < ?").bind(now - 86_400).run();
  return { ok: true, token };
}

export type Signin = { sessionToken: string; userId: string; email: string };

/** Turn a valid, unused, unexpired sign-in token into a session. A token works exactly once. */
export async function consumeLogin(db: D1Like, token: unknown, now: number): Promise<Signin | null> {
  if (typeof token !== "string" || token.length < 20 || token.length > 200) return null;
  const hash = await sha256Hex(token);
  const row = await db.prepare("SELECT email, expires_at, used_at FROM login_tokens WHERE token_hash = ?").bind(hash).first<{ email: string; expires_at: number; used_at: number | null }>();
  if (!row || row.used_at != null || row.expires_at < now) return null;
  const claim = await db.prepare("UPDATE login_tokens SET used_at = ? WHERE token_hash = ? AND used_at IS NULL").bind(now, hash).run();
  if ((claim.meta?.changes ?? 0) !== 1) return null; // someone else used it a moment ago
  await db.prepare("INSERT OR IGNORE INTO users (id, email, created_at) VALUES (?, ?, ?)").bind(randomToken(16), row.email, now).run();
  const user = await db.prepare("SELECT id, email FROM users WHERE email = ?").bind(row.email).first<{ id: string; email: string }>();
  if (!user) return null;
  const sessionToken = randomToken();
  await db.prepare("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)").bind(await sha256Hex(sessionToken), user.id, now, now + SESSION_TTL).run();
  await db.prepare("DELETE FROM sessions WHERE expires_at < ?").bind(now).run();
  return { sessionToken, userId: user.id, email: user.email };
}

export type Plan = "free" | "plus";
export type AccountUser = { id: string; email: string; plan: Plan; status: string | null; hasCustomer: boolean };

/** Plus while the subscription is paid, with a short grace if the renewal notice is late. */
export function planOf(sub: { status?: string | null; renews_at?: number | null } | null | undefined, now: number): Plan {
  if (!sub?.status) return "free";
  if (!["active", "trialing", "past_due"].includes(sub.status)) return "free";
  return !sub.renews_at || sub.renews_at + GRACE > now ? "plus" : "free";
}

export async function sessionUser(db: D1Like, sessionToken: string | null | undefined, now: number): Promise<AccountUser | null> {
  if (!sessionToken || sessionToken.length > 200) return null;
  const row = await db.prepare(
    `SELECT u.id AS id, u.email AS email, s.status AS status, s.stripe_customer AS customer, s.renews_at AS renews_at
       FROM sessions x JOIN users u ON u.id = x.user_id LEFT JOIN subscriptions s ON s.user_id = u.id
      WHERE x.token_hash = ? AND x.expires_at > ?`,
  ).bind(await sha256Hex(sessionToken), now).first<{ id: string; email: string; status: string | null; customer: string | null; renews_at: number | null }>();
  if (!row) return null;
  return { id: row.id, email: row.email, plan: planOf(row, now), status: row.status, hasCustomer: Boolean(row.customer) };
}

export async function endSession(db: D1Like, sessionToken: string | null | undefined): Promise<void> {
  if (!sessionToken) return;
  await db.prepare("DELETE FROM sessions WHERE token_hash = ?").bind(await sha256Hex(sessionToken)).run();
}

/** "Delete means delete": removes the person, their sessions and their subscription record. Stripe keeps its own records. */
export async function deleteAccount(db: D1Like, userId: string): Promise<void> {
  await db.prepare("DELETE FROM sessions WHERE user_id = ?").bind(userId).run();
  await db.prepare("DELETE FROM subscriptions WHERE user_id = ?").bind(userId).run();
  await db.prepare("DELETE FROM users WHERE id = ?").bind(userId).run();
}

export function readCookie(header: string | null | undefined, name: string): string | null {
  if (!header) return null;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
export const sessionCookie = (token: string, secure: boolean) => `${SESSION_COOKIE}=${token}; Path=/; Max-Age=${SESSION_TTL}; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;
export const clearSessionCookie = (secure: boolean) => `${SESSION_COOKIE}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure ? "; Secure" : ""}`;

/** Browsers send Origin on cross-site POSTs. Accept only our own origin (or no Origin, e.g. curl and tests). */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
