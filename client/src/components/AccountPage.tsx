import { useEffect, useState } from "react";
import { PLUS_FEATURES, PRICES } from "@shared/plans";
import { accountApi, useAccount } from "../lib/account";

const hashQuery = () => new URLSearchParams(window.location.hash.split("?")[1] || "");

export function AccountPage({ view }: { view: "Account" | "Sign in" }) {
  const { me, loading, refresh } = useAccount();
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [devLink, setDevLink] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState("");
  const token = view === "Sign in" ? hashQuery().get("token") : null;
  const upgraded = hashQuery().get("upgraded") === "1";

  // After Stripe sends people back, the webhook may take a few seconds to land.
  useEffect(() => {
    if (!upgraded || me?.user?.plan === "plus") return;
    let n = 0;
    const t = window.setInterval(() => { refresh(); if (++n >= 6) window.clearInterval(t); }, 2500);
    return () => window.clearInterval(t);
  }, [upgraded, me?.user?.plan]);

  if (loading) return <p className="page-fine" role="status">Loading…</p>;
  if (!me?.accounts) return <section className="page-card"><p>Accounts are not switched on for this site yet.</p></section>;

  const run = async (fn: () => Promise<{ ok: boolean; data: Record<string, any> }>, onOk: (d: Record<string, any>) => void) => {
    setBusy(true); setNote(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) onOk(r.data); else setNote({ kind: "error", text: r.data.error || "Something went wrong. Try again." });
  };

  if (view === "Sign in" && token) {
    return (
      <section className="page-card acct" data-testid="signin-confirm">
        <h2>Finish signing in</h2>
        <p className="page-fine">This extra step keeps email scanners from using your one-time link.</p>
        <button type="button" className="acct-btn primary" disabled={busy} onClick={() => run(() => accountApi.verify(token), () => { refresh(); window.location.hash = "#/account"; })}>{busy ? "Signing in…" : "Sign in"}</button>
        {note && <p className={`acct-note ${note.kind}`} role="alert">{note.text}</p>}
      </section>
    );
  }

  if (!me.user) {
    return (
      <section className="page-card acct" data-testid="signin-form">
        <h2>Sign in or create an account</h2>
        <p className="page-fine">No password. We email you a link that works once for 15 minutes.</p>
        {sent ? (
          <div role="status">
            <p><strong>Check your email.</strong> If an address was entered correctly, a link is on its way.</p>
            {devLink && <p className="page-fine">Local test mode: <a href={devLink} data-testid="dev-link">open the sign-in link</a></p>}
          </div>
        ) : (
          <div className="acct-row">
            <input className="ix-input" type="email" autoComplete="email" placeholder="you@example.com" aria-label="Email address" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === "Enter" && email && run(() => accountApi.requestLink(email), (d) => { setSent(true); setDevLink(d.devLink || null); })} />
            <button type="button" className="acct-btn primary" disabled={busy || !email} onClick={() => run(() => accountApi.requestLink(email), (d) => { setSent(true); setDevLink(d.devLink || null); })}>{busy ? "Sending…" : "Email me a link"}</button>
          </div>
        )}
        {note && <p className={`acct-note ${note.kind}`} role="alert">{note.text}</p>}
        <p className="page-fine">By continuing you agree to the terms and privacy policy. This is research, not investment advice.</p>
      </section>
    );
  }

  const u = me.user;
  return (
    <div className="page-stack" data-testid="account-page">
      <section className="page-card acct">
        <div className="page-card-head"><h2>Your account</h2><span className={`plan-badge ${u.plan}`}>{u.plan === "plus" ? "Plus" : "Free"}</span></div>
        <p>{u.email}</p>
        {upgraded && u.plan !== "plus" && <p className="acct-note ok" role="status">Thanks. Your plan can take a few seconds to update.</p>}
        {upgraded && u.plan === "plus" && <p className="acct-note ok" role="status">You are on Plus. Thank you.</p>}
        <div className="acct-row">
          <button type="button" className="acct-btn" disabled={busy} onClick={() => run(accountApi.logout, () => { refresh(); window.location.hash = "#/home"; })}>Sign out</button>
          {u.hasCustomer && me.billing && <button type="button" className="acct-btn" disabled={busy} onClick={() => run(accountApi.portal, (d) => { window.location.href = d.url; })}>Manage billing</button>}
        </div>
        {note && <p className={`acct-note ${note.kind}`} role="alert">{note.text}</p>}
      </section>

      <section className="page-card acct">
        <div className="page-card-head"><h2>Plus</h2><span>{PRICES.month.amount} a month or {PRICES.year.amount} a year</span></div>
        <ul className="acct-features">
          {PLUS_FEATURES.map((f) => <li key={f.text}><span className={`feat ${f.status}`}>{f.status === "live" ? "Live" : "Soon"}</span>{f.text}</li>)}
        </ul>
        {me.billing && u.plan !== "plus" && (
          <div className="acct-row">
            <button type="button" className="acct-btn primary" disabled={busy} onClick={() => run(() => accountApi.checkout("month"), (d) => { window.location.href = d.url; })}>Plus, {PRICES.month.amount}/month</button>
            <button type="button" className="acct-btn primary" disabled={busy} onClick={() => run(() => accountApi.checkout("year"), (d) => { window.location.href = d.url; })}>Plus, {PRICES.year.amount}/year <small>{PRICES.year.note}</small></button>
          </div>
        )}
        {!me.billing && <p className="page-fine">Paid plans are not open yet.</p>}
        {u.plan === "plus" && <p className="page-fine">Cancel any time from Manage billing. You keep Plus until the end of the period you paid for.</p>}
      </section>

      <section className="page-card acct">
        <h2>Delete your account</h2>
        <p className="page-fine">Removes your sign-in and subscription record from this site. Your portfolio and index choices that live in this browser are separate; clear them from the browser. Stripe keeps its own payment records.</p>
        <div className="acct-row">
          <input className="ix-input" placeholder='Type DELETE to confirm' aria-label="Type DELETE to confirm" value={confirmDelete} onChange={(e) => setConfirmDelete(e.target.value)} />
          <button type="button" className="acct-btn danger" disabled={busy || confirmDelete !== "DELETE"} onClick={() => run(accountApi.remove, () => { refresh(); window.location.hash = "#/home"; })}>Delete account</button>
        </div>
      </section>
    </div>
  );
}
