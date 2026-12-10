# Filing Watch: product and build plan

Goal: turn the tracker into a research tool retail investors will pay about $10 a month for.

## 1. Positioning

Free 13F sites are good (Dataroma, 13f.info, WhaleWisdom's free tier, HedgeFollow's free tier). Paid ones
exist (HoldingsIntel about $19/month, WhaleWisdom about $300/year). A $10 plan cannot win on raw coverage.
It wins on three things the free sites do poorly:

1. **Relevance**: "what do the funds I trust think about *my* portfolio?"
2. **Timing**: you hear when a fund files, not three days later.
3. **Clarity**: every quarter explained in plain English, with the filing behind every number.

What this is not: copy-trading, a signal service, or advice. Every screen says what 13F can and cannot show
(long US positions, quarter end, up to 45 days late).

## 2. Free and paid

| Free | Plus ($10/month or $79/year) |
|---|---|
| Current-quarter story, sector map, crowd, fund pages | Alerts when funds you follow file |
| Moves table and conviction map | My index saved across devices, several named indexes |
| One saved index and portfolio, in this browser | Portfolio import (CSV), "funds like mine", history beyond 2 quarters |
| | Weekly brief, CSV export, shareable cards without watermark |

Rule of thumb: free shows the market, Plus is about *you*.

## 3. What is built (design passes 1 to 5)

| Piece | Where | Status |
|---|---|---|
| Top-50 registry (53 funds, SEC-verified CIKs, editorial style labels) | `data/registry/top50.json`, `shared/registry.ts` | Done, tested |
| Filing calendar (45-day deadline, weekends and federal holidays roll forward) | `shared/filingCalendar.ts` | Done, tested against real filings |
| Smart daily refresh (daily from 7 days before to 7 days after the deadline while funds are missing, Mondays otherwise, idle on other days) | `script/should-refresh.ts`, `.github/workflows/refresh.yml` | Done, dry-run on real data |
| Smart-money index (blend chosen funds, equal or by book size) | `shared/smartIndex.ts`, `/api/holdings`, `#/index` | Done, tested |
| Portfolio comparison (overlap, tilts, missing, only-you, funds most like you) | same | Done, stays in the browser |
| Crowd tug-of-war, flow anatomy, conviction map, fund crests, playbook tags | `client/src/components/viz/` | Done |

### Phase 1 status (design pass 5)

| Piece | Where | Status |
|---|---|---|
| Accounts: emailed one-time links, sessions, delete account | `server/accounts.ts`, `migrations/0001_accounts.sql`, `worker/accountsRoute.ts`, `#/account` | Built and tested (SQL tests, mutation-checked, 19 live checks against a local Worker and D1). **Off until a D1 database is bound** (`docs/SETUP-ACCOUNTS.md`) |
| Billing: Stripe Checkout, customer portal, signed webhook | `server/billing.ts` | Built; signature and event logic tested. **Not yet run against real Stripe**: do the test-mode checklist first |
| Ticker map | `script/build-ticker-map.ts`, `shared/tickerMap.ts` | Built and unit-tested. **Not yet run against OpenFIGI** (6,669 CUSIPs to look up). Index search already uses it |
| Legal pages | `docs/legal/` | **Drafts only**, with TODOs. Needs a lawyer before charging |

Not built yet: alerts, the weekly brief, share cards, D1 ingestion.

## 4. The top-50 list and keeping it fresh

- **Membership**: the 53 funds in `data/registry/top50.json`. Identity (id, CIK, SEC name) comes from stored
  filings and is checked by `test/registry.test.ts`. Style is editorial; change it freely.
- **Adding a fund**: run the "Data refresh" workflow with `add_ciks`, then add the entry to the registry.
  The test fails if a registry fund has no stored filings or the CIK does not match.
- **Inclusion rule (write it down, review each quarter)**: current 13F filer, at least two quarters of
  history, one clear style, and a reason a retail investor would know the name.
- **Refresh rule**: `filingCalendar.ts` computes each deadline. Q3 2026 is due Nov 14 which is a Saturday,
  so the deadline is Monday Nov 16 (matches the filings on file). Window = deadline minus 7 days to plus 7.
  - Inside the window, with any fund still missing the quarter: run every day.
  - Inside the window, everyone in: Monday sweep only (catches amendments).
  - Outside: Monday sweep (amendments, new funds, Congress).
  - Manual runs always run. Cost: about a minute per idle day for the gate job.
- **Limits**: GitHub cron can run late, so a run is "scheduled", never "guaranteed". The gate reads the stored
  data, so a late or failed run just means the next day catches up.

## 5. Roadmap

Effort is for one developer, in working days, and is a guess to be corrected after phase 1.

### Phase 1: foundations (about 8 days)
Exit: a user can sign in, pay, and the app knows what plan they are on.
- **Ticker map** (2d): `script/build-ticker-map.ts` resolves CUSIP to ticker with OpenFIGI in batches during
  the weekly sweep, writes `data/ticker-map.json` (the app already reads it). Check OpenFIGI's terms and rate
  limits first. Until then users search by company name.
- **Accounts** (2d): passkeys or emailed magic links on Workers with a D1 `users` table. No passwords.
- **D1** (1d): schema below, migrations in `migrations/`.
- **Billing** (2d): Stripe Checkout and the customer portal; webhook updates `subscriptions`. Test mode first.
- **Legal and trust** (1d): terms, privacy policy, "not investment advice", data sources page, cancel anytime.

### Phase 2: personalisation (about 6 days)
Exit: a returning user sees their saved index and portfolio on any device.
- Sync the index picks and portfolio to the account (opt in; default stays in the browser).
- Several named indexes. Preset indexes by style, plus "funds I follow".
- Broker CSV import (Fidelity, Schwab, Robinhood formats) mapped to CUSIP through the ticker map.
- "My stocks" page: for each holding, which funds hold it, added, trimmed or exited.
- Index drift: how the index changed since last quarter.
- Group share classes of one issuer (Alphabet Class A and C are separate CUSIPs today, so they show as two stocks).

### Phase 3: alerts (about 7 days)
Exit: a user following a fund gets an email within 2 hours of that fund's filing landing.
- Detect: after each refresh, diff stored filings against the last run and write `events` rows (fund filed,
  new position, exit, big change in a stock you hold).
- Rules: per user, per fund, per stock, per index. Quiet hours. Daily digest option.
- Delivery: email first (Resend or Cloudflare Email), web push second. One-click unsubscribe.
- Make events idempotent (keyed by accession number) so a re-run never sends twice.

### Phase 4: the weekly brief (about 5 days)
Exit: every Monday a brief is generated, validated and published, and no unvalidated number ever ships.
- Input is structured facts only (top moves, crowd, sector flows, your index changes), never raw text.
- Output is JSON: a headline and 5 to 8 bullets, each with the `moveId` or accession it cites.
- A validator re-computes every number from the data. Any mismatch rejects the brief and falls back to the
  template text already used on Home.
- Eval set of about 30 golden quarters. Cache by data hash so it costs cents per week.

### Phase 5: share cards (about 4 days)
Exit: one-tap "Berkshire cut Apple 14%" images that unfurl well and carry the site name.
- Worker route `/card/:kind/:id.png` rendering SVG to PNG (satori or workers-og), cached at the edge.
- Cards for a fund move, a stock's crowd, your index. Signed URLs so cards cannot be spoofed.
- Free cards carry the watermark; Plus removes it. Add a referral code to the link.

### Phase 6: coverage and scale (about 10 days)
Exit: 150 or more funds without a bigger repo or a slower site.
- Move storage to D1 and raw XML to R2, ingestion by Queue with retries and a dead-letter queue.
- Replace the 20 MB research payload with per-quarter, per-fund files or API pagination.
- Keep the git repo as an archive only. Raise the registry to 100 then 150 funds with the inclusion rule.

### Extras worth adding (ranked by value for effort)
1. **Funds like mine**: done in this patch. A strong hook for the free tier.
2. **Consensus score per stock**: funds buying minus selling, weighted by conviction. Cheap from current data.
3. **Activist and insider overlay**: Schedule 13D/G and Form 4 are free on EDGAR and add "who else is buying".
4. **Backtest "if you followed the index"**: needs price data and honest filing-lag handling. Phase 6 or later.
5. **Congress overlay in the index**: you already ingest Pelosi and Khanna disclosures.
6. **Installable PWA with push**, a public API for power users, an embeddable widget for bloggers.

## 6. D1 schema (phase 1)

```sql
CREATE TABLE users (id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE subscriptions (user_id TEXT PRIMARY KEY REFERENCES users(id), stripe_customer TEXT, plan TEXT NOT NULL, status TEXT NOT NULL, renews_at INTEGER);
CREATE TABLE indexes (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), name TEXT NOT NULL, mode TEXT NOT NULL, fund_ids TEXT NOT NULL, updated_at INTEGER NOT NULL);
CREATE TABLE portfolio_lines (user_id TEXT NOT NULL REFERENCES users(id), cusip TEXT NOT NULL, weight REAL NOT NULL, PRIMARY KEY (user_id, cusip));
CREATE TABLE follows (user_id TEXT NOT NULL REFERENCES users(id), fund_id TEXT NOT NULL, PRIMARY KEY (user_id, fund_id));
CREATE TABLE events (id TEXT PRIMARY KEY, kind TEXT NOT NULL, fund_id TEXT, cusip TEXT, accession TEXT, payload TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE UNIQUE INDEX events_once ON events(kind, fund_id, cusip, accession);
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id), event_id TEXT NOT NULL REFERENCES events(id), channel TEXT NOT NULL, sent_at INTEGER, UNIQUE (user_id, event_id, channel));
CREATE TABLE briefs (period TEXT PRIMARY KEY, json TEXT NOT NULL, data_hash TEXT NOT NULL, created_at INTEGER NOT NULL);
```

## 7. Metrics that tell us if it is working

- Activation: share of visitors who pick funds and add at least 3 portfolio stocks.
- Retention: share of followers who open an alert email within a week.
- Conversion: free to Plus. A reasonable early target is 2 to 4 percent of weekly actives.
- Trust: zero shipped numbers that fail the validator; time from a filing to its alert.

## 8. Risks and how they are handled

- **Advice and liability**: no recommendations, no "copy this fund" language, disclaimers on every screen.
- **Data accuracy**: keep the existing reconciliation checks; never show a number without its filing link.
- **Privacy**: portfolios stay in the browser unless the user opts in to sync; delete means delete.
- **SEC fair access**: one global rate gate (a singleton Durable Object), a real User-Agent, no scraping bursts.
- **Free competition**: do not compete on coverage; compete on the three points in section 1.
- **Names and photos**: use generated crests and factual style tags, not headshots, unless licensed.
- **GitHub cron reliability**: the gate is idempotent and reads stored data, so a missed day self-heals.
- **AI**: structured input, validated output, deterministic fallback, no free text from the model on screen.
