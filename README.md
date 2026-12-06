# Filing Watch

A research dashboard with the original React/Express layout preserved. Visitor workspaces and imported sources now persist in the user's Supabase project, **13F dashboard**. The private site is https://13f-tracker.badrdeen-mail.workers.dev/. Keep it **Private**. Assumptions and gaps are in [docs/DATA-NOTES.md](docs/DATA-NOTES.md).

## Run and verify

```sh
npm ci
npm run check          # TypeScript
npm run build          # dist/public + dist/index.cjs
npm run verify         # offline: labels, research, periods, units, auth
npm run verify:cloud   # needs .env: verify-fixes (hydrates Congress/commentary from Supabase) + verify-durable (incl. dist secret scan)
npm start
```

Browser QA (optional, needs a server on port 5000 and `npx playwright install chromium` once): `npm run qa:browser`. Playwright is a dev dependency only; it is not installed by `npm ci --omit=dev` in production.

## Continuous integration

`.github/workflows/ci.yml` runs on every pull request and on pushes to `main`:

- **offline**: `npm ci`, `npm run check`, `npm run build`, `npm run verify`.
- **cloud**: the same build plus `npm run verify:cloud`, using the repository secrets `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `FILING_WATCH_DB_TOKEN` (Settings › Secrets and variables › Actions). It fails if they are missing. `verify-durable` writes and reads an isolated QA record only.

The workflow has no schedule and never contacts SEC EDGAR.

Deploy `dist/public` while the backend listens on port 5000. The preview host resolves `__PORT_5000__` and supplies `X-Visitor-Id`; visitor identity must not be accepted from arbitrary untrusted clients on a separately hosted server.

## Cloudflare

`wrangler.jsonc` deploys `worker/index.ts`, not the Express server. Express and SQLite do not start inside a Worker. Build with `npm run build`, then deploy with `npx wrangler deploy`. Wrangler first runs `script/build-cloudflare.ts`, which precomputes the starter 13F filings into `dist/public/cf`. Each browser's watchlist, thresholds, bookmarks and mutes are stored in a Durable Object. Supabase is not used. A filer outside the starter set is not imported from EDGAR on this host, and Congress disclosures and commentary are not included — `#/filers/khanna` and `#/filers/pelosi` stay on the desk but show that PTRs are unavailable on this copy. Missing `/cf/*` assets must not be served as HTML under a JSON content type. `npm run dev:cf` serves the same Worker locally. Put Cloudflare Access in front if the watchlist should not be on the open internet; the filing figures themselves are public SEC data.

## Workspace identity (X-Visitor-Id)

Filing Watch has no accounts. Each workspace (watchlist, thresholds, bookmarks, mutes, custom imports) is keyed by the `X-Visitor-Id` request header, hashed with SHA-256 before it touches disk or Supabase. Rules live in `server/identity.ts`:

- **Safe only behind the Perplexity gate.** The preview/publish proxy injects `X-Visitor-Id` for the signed-in viewer. Keep the published site **Private** so only you reach the backend. On a Public site the header is the only thing separating workspaces, so treat workspace data as non-secret.
- **Gate mode (default).** The header is required for remote requests. IDs over 200 characters or containing control characters are refused (no silent truncation). A request without the header gets the shared `local-qa` workspace only if the TCP peer is loopback **and** the Host is `localhost`/`127.0.0.1`; a spoofed `Host: localhost` from another machine is refused.
- **Direct mode.** If this Express server is ever reachable without the gate (own VPS, open port, tunnel), start it with `FILING_WATCH_IDENTITY=direct`. Every request carrying a visitor header gets a 401, and so does any remote request; only loopback requests from the same machine are served. Real multi-user hosting would need proper authentication first.
- **Secrets stay server-only.** `SUPABASE_URL`, `SUPABASE_ANON_KEY` and `FILING_WATCH_DB_TOKEN` are read from the environment at runtime by `server/durable.ts`. `script/verify-durable.ts` fails if `dist/public` contains those names, the Supabase host/project ref or any secret value, or if a value is inlined into `dist/index.cjs`. Unexpected server errors return a generic "Internal Server Error" and never upstream text.
- Tests: `npx tsx script/verify-auth.ts`.
- **Cursor private or team hosting.** A signed Cursor viewer (verified, and not the simulated local viewer) keys their workspace as `cursor:` plus their id. The id is hashed before it is stored, the same way as `X-Visitor-Id`. A public Cursor copy has no signed-in viewer, so remote API calls still need the Perplexity header and are refused without it. Choose **Private** when confirming a Cursor publish, or team if that choice is offered. Built-in filings in `data/` load when Supabase is unset.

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

## Shared filing cache and follows (v1.8)

- Filings are stored once per filer and shared by every viewer.
  - The 12 built-in funds are stored in `data/<id>.json`.
  - Any other 13F filer is stored as `runtime/shared/filings/cik-<cik>.json`, which is backed up to Supabase as `public` / `filing:cik-<cik>`.
  - A viewer's watchlist holds only the link (the investor's CIK), never filing data.
- Following means adding a fund to the watchlist, or restoring one that was removed. Removing it unfollows it. A paused fund still counts as followed.
- The follower registry (`runtime/shared/followers.json`, backed up to Supabase as `public` / `followers`) lists, for each CIK, the hashed scopes of the viewers who follow it. Raw visitor ids are never stored.
- When nobody has followed a filer for 90 days, it goes cold. Its filings are replaced by a small marker, and its registry entry stays. Following it again re-imports it from EDGAR. The cleanup runs at server start, once a day and after follow changes, and it never contacts SEC. The built-in funds never go cold.
- Each viewer can follow at most 50 filers, and the starter names count toward that. A change that would go past the cap is refused with a clear message.
- Limits are set by environment variables:
  - `FILING_WATCH_RETAINED_QUARTERS`: quarters kept per filer, default 3, maximum 8.
  - `FILING_WATCH_FOLLOW_CAP`: default 50.
  - `FILING_WATCH_COLD_AFTER_DAYS`: default 90.
  - `FILING_WATCH_RUNTIME`: the runtime folder; the tests point this at a temporary folder.
- Older copies saved separately for each viewer (before v1.8) still load, and they are never deleted. The next refresh writes the shared copy.
- No Supabase schema change was needed: the new records use the existing `filing_watch_records` table through the existing RPC.
- The Sources page shows each filer's last SEC import, how many quarters are kept, and the statuses Cold and Import failed.

## My Desk, The Floor and Find a filer (v1.9)

- **My Desk** (the default) feeds Changes, Cross-investor and Options from the names you follow. **The Floor** shows the 15 starter names as everyone sees them, ignoring your pauses, mutes and removals; your thresholds and muted securities still apply.
  - The toggle sits in the page heading, and `?scope=floor` keeps The Floor in a link, for example `#/changes?scope=floor&q=2026-Q3`.
  - A filer link for a starter name you don't follow opens on The Floor with a Follow button.
- **Follow button states:** Follow, Following (click to unfollow, with confirmation), Loading (saving, or the SEC import is queued or running) and Failed · Retry (retries the import).
  - The button appears on filer pages, Find a filer results and empty-desk suggestions.
  - Watchlist cards show the same Loading and Failed states in their status tag. Their star is still the priority marker, so the Follow button uses + and ✓ instead.
- **Find a filer** (in the header) matches the starter names and your own names locally, and searches SEC EDGAR by fund, manager or CIK through the existing `/api/sec-search`, with the same rate gate.
  - Each result shows the CIK, the latest 13F filing date and "already following".
  - It warns when the latest 13F is more than six months old.
  - Built-in CIKs and earlier removed entries are restored rather than duplicated.
- **Empty desk:** "Nothing on your desk yet. Follow a fund or a member of Congress to see their moves." with 6 suggested follows (Buffett, Druckenmiller, Leopold, Ackman, Pelosi, Khanna) and a link to The Floor.
- **Follow list export/import** (Watchlist page): a small `filing-watch-follows-v1` JSON file holding links and display choices only.
  - Import only adds or restores follows. It never unfollows anything, and it leaves your thresholds, bookmarks and mutes unchanged. The server still enforces the 50-follow cap.
  - This is separate from the full workspace backup in Preferences.
- The follow logic lives in `shared/follows.ts` and is tested by `script/verify-desk.ts`.
- The browser check `npm run qa:desk` (`script/qa-item9.mjs`) needs a local-mode server (`SUPABASE_*` empty), so its test follows never reach the production follower list. It refuses to run otherwise.

## Source refresh

- The Refresh sources button checks enabled names. It retains last-good source data on failed imports, reports errors and recovers interrupted status after a server restart.
- Adding (following) a valid SEC CIK saves it on the watchlist. On the Cloudflare site the filings are not fetched in the browser. See Adding funds. Each viewer has their own refresh lock, so different viewers can refresh at the same time.
- All imports, for every viewer, go through one queue in `server/importQueue.ts`. At most 2 run at once, and a second request for the same CIK joins the import already running. SEC requests are paced globally at least 600 ms apart, with the same User-Agent as before.
- `npx tsx script/refresh.ts '<visitor-id>'` uses the running server's refresh lock and that visitor's current watchlist. It defaults to the QA workspace, not the owner's workspace.
- **Data refresh is scheduled in GitHub Actions**, not inside the Worker. `.github/workflows/refresh.yml` runs Monday at 16:00 UTC and daily at 16:00 UTC from the 14th through the 28th of February, May, August and November. A scheduled run refreshes 3 quarters. It opens a pull request on `data/refresh-<UTC date>-<hhmm>-<run id>`. Merging that pull request publishes through the existing Cloudflare Workers build. `script/refresh.ts` remains the local button helper and does not run on GitHub.

## Adding funds

Follow a fund in the app. Watchlist shows Pending funds and the button says Queued. It does not spin. Copy the CIKs, or download the requests file, and run Actions → Data refresh with those CIKs (`add_ciks`, or a `data/requests/*.json` file). The workflow fetches the last 4 quarters from SEC, checks the value unit and the cover total, and opens a data pull request. After you merge it, the fund shows as Following. A fund that cannot be loaded shows Failed and the reason. The Floor stays the starter funds. Details are in `docs/DATA-NOTES.md`.
- Separately from the app, the owner has Perplexity reminders: a Monday check that looks for new 13F/House PTR filings and notifies only when something is new, and a quarterly review after the 13F deadline. Neither changes app data.

## Interpretation and coverage

The [SEC Form 13F FAQ](https://www.sec.gov/divisions/investment/13ffaq) documents the reporting framework. The app compares reported non-option SH rows, incorporates additive/replacement amendments, and retains options as context rather than combining them with stock share counts.

Potential split and CUSIP-change flags are heuristics, not verified corporate-action adjustments. Flagged changes are hidden by default and their pattern labels suppressed. A full exit means absence from the matched non-option CUSIP table, not closure of all exposure; weights are within the imported share book, not total AUM.

The [official House disclosure index](https://disclosures-clerk.house.gov/public_disc/financial-pdfs/2026FD.xml) supplies up to six current-year PTRs per supported person. Pelosi's text-based reports are parsed separately from 13F changes; Khanna's scanned reports remain review-needed because OCR did not reliably recover amount checkbox columns.

The [Michael Burry public feed](https://michaeljburry.substack.com/feed) provides article titles, dates, and original links only. No paywall extraction or holdings inference is performed.

## Remaining limits

- No scheduled refresh or in-app notifications (see Source refresh).
- No independently verified corporate-action adjustment engine or full option-risk model.
- No reliable transaction-level import from the currently scanned Khanna reports.
- New Congress/commentary names remain source-only unless an adapter supports them.
- Preview backend uptime is not permanent hosting; cloud data persistence does not change that.
- An outer Perplexity authentication/human-check page is separate from the app and cannot be fixed by changing its UI.

## v1.19 — Names, totals, and the Moves table

Issuer display names, sector-map totals, the Most moved strip, and the desktop Moves table. The strip wraps in two columns on a phone. Dossier and Name Check keep the scope you were in. Compare is `#/compare?a=&b=`. Details, tests, and what was left out are in [docs/UPGRADE-REPORT.md](docs/UPGRADE-REPORT.md). Data assumptions are in [docs/DATA-NOTES.md](docs/DATA-NOTES.md).

## v1.10 — Names and labels

Wording and display only. The calculations, view keys, URLs and test IDs are unchanged.

- Views: Changes → **The Moves**, Cross-investor → **Crowd Check**, Options → **The Options Book** (nav label **Options Book**), Sources → **The Fine Print**. Watchlist and Preferences keep their names. The strip on The Moves is **Most moved**, not a separate page.
- Tagline: "Follow the money. Read the filings." Congressional filings are shown as **Congress Disclosures** (Periodic Transaction Reports, filed by members).
- Short move tags (`shared/labels.ts`): NEW POSITION, ADDED +X%, TRIMMED −X% (cut under 30%), CUT −X%, EXITED, SHARES OUT / CALLS STILL ON, SHARES OUT / CALLS UP. Option tags: CALLS ADDED / UP / REDUCED / CLOSED (with SHARES OUT or SHARES KEPT where applicable), PUTS ADDED / UP / REDUCED / CLOSED. The full computed label stays as the hover title, and its detail (for example "still 2.1% / #5") appears on the card.
- Move cards show shares prior → current, share-book weight prior → current, and a direct SEC filing link.
- The quarter picker is labeled "Quarter". Awaiting tags name the quarter: "Awaiting Q3 2026 filing".
- A one-line note on every view, also repeated in The Fine Print: "13F is a quarter-end snapshot of long positions, not a trade feed. Funds file up to 45 days after quarter end." Footer: "Public SEC and congressional disclosure data. Not investment advice. Not affiliated with the SEC."
- Test: `script/verify-names.ts` (part of `npm run verify`).

## v1.11 — Ledger Light theme

Colors only. Layout, fonts, wording and calculations are unchanged. There is no dark mode.

- All colors live in one token block in `client/src/index.css`. The 25 one-off hex colors that were outside it now use tokens.
- Navy ink #14213D. Steel-blue links and buttons #2556C4. Money green #0A7448 for increases and signal red #B42B3C for decreases, always shown with an arrow and a word. Gold #A97A0E marks what is selected (active nav item, tab underline, My Desk / The Floor), with navy text on #FBF3DC.
- Section labels in gold text #7D5A00. The snapshot note is a neutral slate strip. Figures use tabular numbers. A hairline sits above the footer.
- Test: `script/verify-contrast.ts` (part of `npm run verify`). It reads the tokens from the CSS and checks 22 text pairs at 4.5:1 or better, 4 indicators at 3:1 or better, button text on blue and red including hover, and that no hex colors exist outside the token block.

## v1.12 — Dossier and Name Check

Two read-only pages built from the 13F holdings already stored. No new SEC requests, no new storage, no Supabase changes.

- **Dossier** (`#/dossiers/:id`, `GET /api/dossier/:id`): one 13F filer. Reporting entity, manager, CIK, latest filing, the quarter shown, and links to EDGAR and the filing. Top 10 holdings by reported value, with this quarter's weight, a gold marker for last quarter's weight, shares and value. Options are excluded from the share book and summarized in the rail, with a link to The Options Book. This quarter's moves that meet your thresholds open the usual evidence window. Every retained quarter (up to 3) is listed with its filing date, positions, value and option rows. Unknown or unfollowed filers return 404.
- **Name Check** (`#/names/:cusip`, `GET /api/name/:cusip`): one exact CUSIP across your funds (My Desk) or The Floor. One chip per fund: NEW POSITION, ADDED, CUT, EXITED, HELD, NO SHARES or NOT COMPARED. Tags match The Moves. Changes under your thresholds show as HELD with the actual change ("−7.8% shares, below your thresholds"), and NEW and EXITED always show. The evidence rows show shares, weight, value and a sparkline of reported quarter-end shares (not prices) for each retained quarter, plus a filing link. Calls and puts are listed separately. Other classes of the same issuer (same first 6 CUSIP characters) are linked but never merged. A CUSIP must be 9 letters and digits, or the request returns 400.
- **Links in:** the filer name on move and option cards, Watchlist cards, the evidence window (Name Check and Dossier), and the Crowd Check group titles. All existing buttons and test ids are unchanged.
- Both pages follow the quarter picker (`?q=2026-Q2`), and Name Check also follows `?scope=floor`. Opening another page adds a history entry, so back and forward work.
- Server: `server/pages.ts` reuses `loadSets`, `prepareBooks` and `selectPeriod` from `server/research.ts`, so moves and coverage are identical to v1.11. Rules shared with the client live in `shared/pages.ts`.
- Tests: `script/verify-dossier.ts` and `script/verify-namecheck.ts` (part of `npm run verify`), page routes in `verify-routes.ts`, and browser QA in `npm run qa:pages` (`script/qa-item12.mjs`).

## v1.13 — Hot Tape

A strip at the top of The Moves listing the 8 securities moved by the most funds this quarter. Built from the moves already shown, so there are no new SEC requests, no new storage and no Supabase changes.

- Where it shows: The Moves with All investors selected, on My Desk ("Most moved on My Desk") or The Floor ("Most moved on The Floor"). It is hidden on filer pages, the Congress source and other views. The strip is called Most moved. There is no separate page.
- What counts: 13F share moves only (options and Congress trades are excluded) that meet your thresholds, from funds that are not paused, removed or muted, on CUSIPs that are not muted. Each fund counts once per CUSIP, and a security needs at least 2 funds.
- Order: number of funds, then number adding or opening, then company name A–Z. Each chip shows the fund count, the number added or new (↑, green) and the number cut or exited (↓, red), and opens that name's Name Check.
- It follows the quarter picker (`?q=2026-Q2`) and the title names both quarters. Chips are at least 44px tall. They sit in 4 columns on desktop and wrap to 2 columns on a phone, with no sideways scroll.
- Code: rules in `shared/tape.ts`, the component in `client/src/components/HotTape.tsx`. Tests: `script/verify-tape.ts` (part of `npm run verify`) and `script/qa-item13.mjs` (part of `npm run qa:pages`).
## v1.14: Phone navigation

On screens up to 700px wide, a fixed bar links to Moves, Crowd, Options and Watchlist. More opens Congress Disclosures, The Fine Print and Preferences. The Congress shortcut (`#/congress`) opens the all-investor disclosure feed, not a 13F share feed. Supported pages retain the selected quarter and desk/floor scope. The sidebar stays in use above 700px. This navigation needs no new stored data or API.
## v1.15: Desktop filing evidence

At 1200px and wider, opening a move in The Moves, Crowd Check, a Dossier or Name Check shows its evidence in a non-modal right panel. Select another move to compare it without closing the list. Escape or Close returns focus to the originating control when it is still present. Narrower screens keep the evidence dialog; resizing with a move open changes its presentation, not its evidence.

The two layouts use the same share counts, labels, option context, sources and actions. No changes to the backend, durable storage, filing calculations or feeds.
## v1.16: Dossiers directory

Open **Dossiers** in the sidebar or **More → Dossiers** on phones. `#/dossiers` lists followed 13F filers; `#/dossiers?scope=floor` lists starter 13F filers. Search within the list by fund/manager name, firm or CIK. Private custom filers are not included on The Floor. Open an available filing history without following the filer; a separate Follow control uses the existing confirmation and import paths. Filers without stored filings have an explicit availability message rather than a broken link.

The selected quarter carries into the Dossier. Returning with Back restores the list entry's scope, query, focus and scroll position. Listing and searching use data already loaded for the current visitor, not a Dossier request per fund. No new service, storage or migration.

## v1.17 — Dark desk

The follow model, names, Hot Tape, Dossier, Name Check and phone tabs are unchanged. This adds the desk appearance that was still open.

- **Dark by default.** Near-black `#0B0E11`, panels `#12171C`, hairlines `#1F2933`. Money green `#18C37E`, signal red `#FF4D5E`, gold `#E5B84B`, steel blue `#5B8DEF`. Ledger Light stays the light theme, with the same token names.
- **Toggle.** Light / Dark in the top bar. The choice is saved on this browser. With no saved choice, every device opens the dark desk, even one set to light mode. `prefers-reduced-motion` is unchanged.
- **Type.** Inter for the interface. JetBrains Mono for figures, CUSIPs and the filing chip. Both are bundled; the page no longer loads a font from another site.
- **Focus.** Keyboard focus rings use gold.
- **Filing chip.** The top bar says `As of {quarter end}`. It adds `Filed {date}` when every compared filing for that quarter shares one date, and `Latest filing {date}` when the dates differ.
- **Congress Disclosures** is in the desktop sidebar, the same feed as More → Congress Disclosures on a phone. The name stays Congress Disclosures.
- Filled buttons on the dark desk use near-black text on the bright accent so the label still clears 4.5:1. `script/verify-contrast.ts` checks both themes.

## v1.18 — Holdings delta and estimated trading flow

`shared/delta.ts` compares two quarter-end share books CUSIP by CUSIP. For each security it records shares, reported value and implied 13F price (value ÷ shares) before and after, the reported value change, a kind (New position, Full exit, Addition, Reduction, Unchanged) and an **estimated trading flow**:

| Kind | Flow |
| --- | --- |
| New position | + value this quarter |
| Full exit | − value last quarter |
| Continuing position | (shares now − shares before) × (value now ÷ shares now) |
| Unchanged share count | 0, even if the reported value moved |

Flow is not price movement and not a trade record; the reported value change includes price movement. Option rows stay out of the share book. Values use the same dollar scaling as The Moves, so pre-2023 thousands are converted. Review reasons (possible split, possible identifier change) are copied from The Moves rule, with no corporate-action adjustment. A pair The Moves refuses (Pershing Square Q2 vs Q1) is stored as skipped with no rows.

`server/delta.ts` keeps one delta file per filer, never per viewer: `data/deltas/<id>.json` for the starter funds (gitignored, rebuilt from `data/<id>.json`) and `runtime/shared/deltas/cik-<cik>.json` for custom filers. Each file has a fingerprint of the filings it came from. An import or amendment rebuilds it, a stale fingerprint is rebuilt on read, and the cold sweep deletes it along with the filings. No SEC or OpenFIGI requests. `script/verify-delta.ts` is part of `npm run verify`.

## v1.18 — SIC-derived sectors

Sectors are SIC-derived from SEC filer metadata, not GICS. `data/sector-taxonomy.json` defines each Filing Watch sector only by SEC Standard Industrial Classification codes and ranges; when several match, the narrowest range wins. Rules for one 13F share row, in order:

1. **Funds & ETPs** when the 13F class or issuer name has a fund token from the taxonomy (ETF, ETN, ETP, iShares, SPDR and other listed sponsors). The trust's or adviser's own SIC is never used.
2. **Override** from `data/sector-overrides.json`. Each needs an SEC source note. Empty for now.
3. **Issuer SIC** from `data/sector-cache.json` (starter funds) or `runtime/shared/sector-cache.json` (custom filers), per CUSIP and then per CUSIP-6 issuer. SIC 8880 (ADR catch-all) is Unclassified ("ADR, no business SIC").
4. Anything else is **Unclassified**. Nothing is guessed from the issuer name.

The SIC lookup uses SEC data only. The CUSIP is found in the SEC fails-to-deliver files to get a symbol. The symbol leads to a CIK in SEC `company_tickers.json`, and the CIK leads to `sic` in `data.sec.gov/submissions`. The path is rejected when the SEC company title doesn't match the CUSIP's issuer. The symbol is only a bridge and is never stored or shown. OpenFIGI is not used, so no ticker strings are cached. Lookups run with the EDGAR User-Agent and the global 600ms pacing. For the starter funds that's `npm run sectors:lookup`, a one-off local run. For custom filers it runs in the background after an import, on by default in production; `FILING_WATCH_SECTOR_LOOKUP=1` or `0` overrides that. Page requests and CI never look anything up. `script/verify-sectors.ts` uses fixtures only.

`sectorCoverage` reports classified share-book value over total share-book value, with Unclassified in the total. Sector views show that percentage and switch to a low-coverage state below 60%.

## v1.18 — Shared chart system

`client/src/components/charts/` is the one chart kit used by Sector map, Name Check and Dossier. Helpers shared with the tests are in `shared/charts.ts`.

- `ChartFrame` holds a visible title and unit, a legend, loading, empty and not-compared states, and a **Show the numbers as a table** disclosure. The table is built from the same rows as the chart.
- `DivergingBars` shows signed flow around a zero axis. It's HTML, so long labels wrap and each row is a button or a focusable item with a tooltip that names the quarter pair.
- `ColumnSeries` and `LineSeries` use Recharts, the only chart library. Animation is off under `prefers-reduced-motion`. Line series also differ by dash pattern, so color isn't the only cue.
- `HeatGrid` shows a sector × quarter grid of signed flow and becomes stacked cards on phones.

Colors are CSS tokens only: `--flow-pos` (blue, net buying) and `--flow-neg` (orange, net selling) in Ledger Light and the dark desk. Values always carry a sign and an arrow. `script/verify-charts.ts` checks token use, AA contrast for the pair and every heat tint in both themes, that the pair is blue/orange rather than red/green, that table fallbacks match the series, and the chart states.

## v1.18 — Sector map

`#/rotation` is the Sector map: estimated trading flow by SIC-derived sector for the funds in view. My Desk is the 13F filers you follow, excluding paused and muted ones. The Floor is the starter 13F set only. `GET /api/rotation` aggregates those filers and no one else. The browser receives the sector totals, never a raw share book.

The primary number is trading flow from the holdings delta. Reported value change is shown beside it and labeled "includes price movement." Unclassified is a sector of its own and stays inside every total. The coverage line is the share of share-book value with a sector. Below 60% the page shows a low-coverage state instead of the chart, until you ask for the partial map.

On a desktop the entry sits in the left rail next to Crowd Check. On a phone it is under More, and the primary tabs stay at four. Choosing a sector lists the CUSIPs whose share counts changed, and each one opens Name Check. A fund name in that list opens its Dossier. A quarter with no compared filing says so, naming the fund. `script/verify-rotation.ts` checks the sums against the holdings delta.

## v1.18 — Name Check charts

Name Check (`#/names/:cusip`) keeps one page per CUSIP. Each holder row now shows implied-13F-price flow next to shares, weight, and reported value, and says "Not compared" when that filer has no pair for the quarter. A diverging chart sums that flow across the funds in view for every retained quarter pair, with the reported value change labeled "includes price movement." A line chart shows each fund's reported quarter-end share count, with the same numbers in a table. "Who changed this name" lists the funds whose share count changed, quarter by quarter. The sector line is the SIC-derived sector, or Unclassified, with the SIC when one was found. No ticker is shown. Options stay in their own section. `script/verify-namecheck.ts` checks the flow against the holdings delta.

## v1.18 — Dossier charts

The Dossier (`#/dossiers/:id`) stays one page per filer. When a quarter is compared it adds:

- Buys vs sells from estimated trading flow, for this pair and every retained pair that isn't skipped.
- A full "This quarter's changes" list of every new, added, trimmed, or exited share-book CUSIP, with a toggle between "Meet my thresholds" and "All share-book changes." Unchanged holdings sit in a "Held, unchanged shares" disclosure. Default sort is largest |flow|.
- Share-book concentration: top 1, 5 and 10 weights, plus HHI (sum of squared weight fractions). Options excluded.
- One-way share-book turnover at implied 13F prices: `0.5 × Σ|flow| / average of the two books`, with gross buys and sells. Books with more than 500 share positions get a note that high turnover can mean activity, not a single view.
- A sector mix for this filer only, with coverage and a link to the Sector map.

A skipped pair (Pershing Square Q2 vs Q1) keeps the reason and does not invent turnover or a buys-vs-sells chart. `script/verify-dossier.ts` covers concentration, turnover from flow, and that skip.

## v1.18 — Reconciliation

`script/verify-reconcile.ts` checks that Dossier, Sector map and Name Check totals match the holdings delta and the share books: valueBefore / valueAfter, net flow, turnover from flow (not value change), Floor sector-map flow including Unclassified, Name Check CUSIP flow, and a price-up / unchanged-shares fixture that stays at flow 0 everywhere. It also scans the new pages for banned marketing wording and confirms verify scripts do not fetch EDGAR or OpenFIGI.

### Remaining gaps

- **Sector coverage on the starter set is high.** `data/sector-cache.json` ships with the T2 branch (6663 CUSIPs checked via SEC FTD → company_tickers → submissions; 4879 with an SIC). On The Floor, classified share-book value is about **99%** for Q3 2026, **98.6%** for Q2, and **98.3%** for Q1 (Funds & ETPs count as classified; Unclassified is ~1–2%). Rerun `npm run sectors:lookup` locally when starter filings add new CUSIPs.
- **No ticker map ships.** OpenFIGI was not used. Name Check and every other page stay CUSIP-only; there is no ticker badge and no `#/tickers/:ticker` alias.
- **`npm run verify:cloud` needs Supabase credentials** in this environment to hydrate Congress / commentary. The chart and sector work does not change that. `npm run check`, `npm run build`, and `npm run verify` pass offline.
