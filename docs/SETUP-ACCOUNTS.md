# Turning on accounts and billing

Accounts are **off** until a D1 database is bound. With no database the site behaves exactly as before and
`/api/auth/me` reports `{ "accounts": false }`, which hides every sign-in control. Nothing here changes your
current deploy until you do these steps. Do them in Stripe **test mode** first.

## 1. Try it locally (5 minutes, no accounts needed anywhere)

```
npm run build
echo y | npx wrangler d1 migrations apply DB --local -c wrangler.accounts.jsonc
npx wrangler dev -c wrangler.accounts.jsonc \
  --var STRIPE_SECRET_KEY:sk_test_x --var STRIPE_WEBHOOK_SECRET:whsec_local \
  --var STRIPE_PRICE_MONTHLY:price_m --var STRIPE_PRICE_YEARLY:price_y
```
`DEV_LOGIN=1` in that config returns the sign-in link on the page instead of emailing it. It exists only in
`wrangler.accounts.jsonc`. Never add it to `wrangler.jsonc` or to production variables.

## 2. Create the database

```
npx wrangler d1 create filing-watch          # prints a database_id
```
Add to `wrangler.jsonc` (and repeat inside the `previews` block, which does not inherit bindings):
```jsonc
"d1_databases": [{ "binding": "DB", "database_name": "filing-watch", "database_id": "<paste id>", "migrations_dir": "migrations" }]
```
Then apply the schema: `npx wrangler d1 migrations apply DB --remote`.

## 3. Email (Resend)

1. Create a Resend account, verify your sending domain, create an API key.
2. `npx wrangler secret put RESEND_API_KEY`
3. Add the variable `MAIL_FROM` = `Filing Watch <login@yourdomain.com>` (the address must be on the verified domain).
4. `npx wrangler secret put AUTH_PEPPER` with any long random string (used when hashing IPs for rate limits).

## 4. Billing (Stripe, test mode first)

1. In Stripe create a product "Filing Watch Plus" with two recurring prices: $10 per month and $79 per year.
   Keep `shared/plans.ts` in step with those amounts.
2. Settings, Billing, Customer portal: turn it on and allow cancellation and plan changes.
3. Secrets and variables:
   ```
   npx wrangler secret put STRIPE_SECRET_KEY        # sk_test_...
   npx wrangler secret put STRIPE_WEBHOOK_SECRET    # whsec_... (step 4)
   # variables (not secret): STRIPE_PRICE_MONTHLY = price_..., STRIPE_PRICE_YEARLY = price_...
   ```
4. Developers, Webhooks, add endpoint `https://YOUR-DOMAIN/api/billing/webhook` with these events:
   `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`,
   `customer.subscription.deleted`. Copy its signing secret into `STRIPE_WEBHOOK_SECRET`.

## 5. Test checklist before going live

- [ ] Request a link, receive the email, click it, press "Sign in", see the account page.
- [ ] The same link a second time says it expired.
- [ ] Upgrade with Stripe test card `4242 4242 4242 4242`; the badge turns to Plus within a few seconds.
- [ ] Stripe dashboard shows the webhook deliveries as 200.
- [ ] Manage billing opens the portal; cancelling in the portal returns you to Free at the end of the period.
- [ ] Delete account removes you; signing in again creates a fresh account.
- [ ] Swap in live keys only after the above, and re-check one real payment with a refund.

## 6. Running it

- Observability is on; failures log `accounts route failed` with the path only (no emails or tokens).
- The webhook is the only thing that grants Plus. If a webhook is missed, Stripe retries for days, and a paid
  subscription keeps Plus for 3 days past its period end while that happens.
- Do not log or store raw sign-in tokens, session tokens, or Stripe secrets anywhere.
- Review `docs/legal/` with a lawyer before charging anyone.
