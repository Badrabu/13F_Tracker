# Filing Watch

A research dashboard with the original React/Express layout preserved. Visitor workspaces and imported sources now persist in the user's Supabase project, **13F dashboard**; the app is published at https://f13watch.pplx.app (set visibility to private in the Publish settings).

## Run and verify

```sh
npm ci
npm run check
npx tsx script/verify-research.ts
npx tsx script/verify-fixes.ts
npm run build
npx tsx script/verify-durable.ts   # needs dist/ for the secret scan
npx tsx script/verify-auth.ts
npm start
```

Deploy `dist/public` while the backend listens on port 5000. The preview host resolves `__PORT_5000__` and supplies `X-Visitor-Id`; visitor identity must not be accepted from arbitrary untrusted clients on a separately hosted server.

## Workspace identity (X-Visitor-Id)

Filing Watch has no accounts. Each workspace (watchlist, thresholds, bookmarks, mutes, custom imports) is keyed by the `X-Visitor-Id` request header, hashed with SHA-256 before it touches disk or Supabase. Rules live in `server/identity.ts`:

- **Safe only behind the Perplexity gate.** The preview/publish proxy injects `X-Visitor-Id` for the signed-in viewer. Keep the published site **Private** so only you reach the backend. On a Public site the header is the only thing separating workspaces, so treat workspace data as non-secret.
- **Gate mode (default).** The header is required for remote requests. IDs over 200 characters or containing control characters are refused (no silent truncation). A request without the header gets the shared `local-qa` workspace only if the TCP peer is loopback **and** the Host is `localhost`/`127.0.0.1`; a spoofed `Host: localhost` from another machine is refused.
- **Direct mode.** If this Express server is ever reachable without the gate (own VPS, open port, tunnel), start it with `FILING_WATCH_IDENTITY=direct`. Every request carrying a visitor header gets a 401, and so does any remote request; only loopback requests from the same machine are served. Real multi-user hosting would need proper authentication first.
- **Secrets stay server-only.** `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `FILING_WATCH_DB_TOKEN` are read from the environment at runtime by `server/durable.ts`. `script/verify-durable.ts` fails if `dist/public` contains those names, the Supabase host/project ref or any secret value, or if a value is inlined into `dist/index.cjs`. Unexpected server errors return a generic "Internal Server Error" and never upstream text.
- Tests: `npx tsx script/verify-auth.ts`.

## Storage and recovery

- Setup on a new machine: `npm ci`, copy `.env.example` to `.env` and fill it in, then `npm run dev`. Database schema: `supabase/migrations/` (replace the token-hash placeholder before applying to a new project).

- Server-only `.env`: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `FILING_WATCH_DB_TOKEN`. Never commit or expose the backend token in browser code.
- `public.filing_watch_records` uses RLS with no direct anonymous table access. A narrowly scoped security-definer RPC requires a random backend token, checked against its SHA-256 digest in a private schema.
- Workspace reads/writes are visitor-scoped. Cloud failures fail the operation rather than falsely reporting a local-only save as durable.
- Existing SQLite rows are retained. `script/bootstrap-durable.ts` copies only absent cloud records; it never overwrites cloud workspaces.
- Source snapshots are losslessly gzip-compressed for cloud storage to avoid large-JSON statement timeouts. Missing local source caches hydrate from Supabase.
- `script/verify-durable.ts` tests recovery with an isolated QA record, visitor separation, denied direct access, and invalid credentials.
- If the sandbox is lost, recover source code plus server configuration on a new host. The Supabase owner can rotate the private backend token digest through an administrative migration if necessary; rotating it requires updating every active backend.
- Portable JSON backup/restore covers watchlists, thresholds, bookmarks, and mutes. Source snapshots are stored separately in Supabase.

## Source refresh

- The Refresh sources button checks enabled names. It retains last-good source data on failed imports, reports errors and recovers interrupted status after a server restart.
- Adding a valid SEC CIK starts an import; additions queue behind an active refresh. Custom datasets are visitor-scoped.
- `npx tsx script/refresh.ts '<visitor-id>'` uses the running server's refresh lock and that visitor's current watchlist. It defaults to the QA workspace, not the owner's workspace.
- No recurring automation or notification delivery has been activated. Choose a schedule and notification destination before configuring one.

## Interpretation and coverage

The [SEC Form 13F FAQ](https://www.sec.gov/divisions/investment/13ffaq) documents the reporting framework. The app compares reported non-option SH rows, incorporates additive/replacement amendments, and retains options as context rather than combining them with stock share counts.

Potential split and CUSIP-change flags are heuristics, not verified corporate-action adjustments. Flagged changes are hidden by default and their pattern labels suppressed. A full exit means absence from the matched non-option CUSIP table, not closure of all exposure; weights are within the imported share book, not total AUM.

The [official House disclosure index](https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2026FD.xml) supplies up to six current-year PTRs per supported person. Pelosi's text-based reports are parsed separately from 13F changes; Khanna's scanned reports remain review-needed because OCR did not reliably recover amount checkbox columns.

The [Michael Burry public feed](https://michaeljburry.substack.com/feed) provides article titles, dates, and original links only. No paywall extraction or holdings inference is performed.

## Remaining limits

- No scheduled refresh or notifications.
- No independently verified corporate-action adjustment engine or full option-risk model.
- No reliable transaction-level import from the currently scanned Khanna reports.
- New Congress/commentary names remain source-only unless an adapter supports them.
- Preview backend uptime is not permanent hosting; cloud data persistence does not change that.
- An outer Perplexity authentication/human-check page is separate from the app and cannot be fixed by changing its UI.
