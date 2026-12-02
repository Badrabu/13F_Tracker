# Filing Watch fix verification

## Scope

The existing five-view layout, original 15-name watchlist, significance rules and visitor preferences are preserved. `FLOWS.md` is the regression inventory; this record describes checks actually run, not a claim that every financial interpretation is independently verified.

## Data and backend checks

- TypeScript check and production build pass. Build retains a non-blocking large-JavaScript-chunk warning.
- 38 complete SEC documents across 12 default managers pass count validation, amendment handling, option separation, weight and history checks. 10,822 unique raw share changes are generated before user filters.
- PTR parser tests cover blank/scanned input, ranges, full-sale labels, and page-header cleanup. Current parsed dataset has 29 Pelosi household transactions; six Khanna reports remain review-needed.
- Public commentary imports 12 titles, dates and original links, without holdings inference.
- Invalid CIK hosts are rejected; custom imports are isolated; failed-import validation retains previous local data.
- Potential corporate/identifier changes suppress pattern claims. Option rows remain separate context.
- Full cloud-backed manual refresh completed 14/14 tasks with no source errors. Review-needed scanned reports are a coverage limitation, not a successfully parsed source.
- A subsequent congressional parser refresh and a queued new-name import completed. The new name showed Compared and a qualifying change; the QA name was then removed by restoring the original backup.

## Managed storage

- Existing `13F dashboard` project inspected; public schema was empty before the additive migration.
- Six existing SQLite workspaces copied without deleting local rows or overwriting pre-existing cloud records.
- Fourteen shared source datasets persisted. The largest uncompressed filing initially exceeded the statement timeout; lossless source compression resolved that failure.
- Cloud write/read, missing-local-source recovery, visitor isolation, denied direct-table access, and invalid-backend-token denial all pass.
- Browser save/reload and backup restore pass with managed storage active.
- Backend credentials are server-only and excluded from Git and the deployed public directory.
- Cloud data persistence is not a guarantee of sandbox backend uptime.

## Browser regression

- Changes: search, empty/reset, all move kinds, three sorts, pagination, saved-only and bookmark cycle.
- Evidence: source popup, option context, security mute and unmute.
- Watchlist: search, priority/pause/mute cycles, removal cancellation, remove/restore, invalid CIK rejection, real new-name automatic import.
- Cross-investor: search, all four modes, constituent evidence.
- Preferences: threshold validation, save/reload, new/exit switches, review toggle, reset, backup export, cancel/confirm restore, repeated same-file selection, invalid-backup rejection.
- Sources: visible coverage and original destinations. Removed custom imports no longer inflate displayed source totals.
- Real popup checks: SEC filing, House PDF and Burry article.
- Desktop 1440×1000, mobile 375×812 and short desktop 1280×500 inspected. Five views exercised; no horizontal page overflow found. Selected mobile navigation remains in view after resizing.
- No app runtime errors recorded in the regression browser.
- QA workspaces restored to the original settings/watchlist after testing.

## Remaining limitations

- Khanna's scanned transaction/amount checkbox tables require reviewed extraction. OCR was attempted and did not reliably recover amounts; no guessed trades were promoted.
- Corporate-action flags are heuristics, not verified adjustments. Option context is not an option-risk model.
- Newly added unsupported Congress/commentary sources remain source-only.
- No recurring monitor or notifications have been activated.
- Permanent app hosting still requires a deployment decision.
- The outer Perplexity authentication/human-check wrapper is outside app control.

## Hosted retest

The same Filing Watch app asset was updated, not replaced with a new app. In a fresh browser context, the deployment-provided signed preview loaded the new version and confirmed managed storage.

- Hosted threshold save/reload and confirmed backup restore passed; the pre-test workspace was restored.
- Hosted source popups opened the expected SEC filing, official House PDF and first-party Burry article.
- A sandboxed opaque-origin iframe loaded the app and passed backup download/restore.
- No runtime errors were recorded in the hosted app context.
- The canonical outer Perplexity URL still returned a “Just a moment…” human-check page in the unauthenticated test browser. This was not represented as repaired.

## v1.1 – Add investor via SEC search (2026-11-24)
- SEC search: "tiger global" → Tiger Global Management LLC (1167483) ranked first; "icahn" → Icahn Carl C (921669); "coatue" → Coatue Management LLC; "dalal street" → Dalal Street, LLC; SEC ID lookup; no-match message. First search 2–3 s, repeat instant (6 h cache).
- Browser (desktop 1366 + mobile 375): search → pick → optional display name → add; card appears, automatic import "3 complete documents; latest period 2026-09-30"; duplicate CIK blocked with message; "Other source" tab keeps manual Congress/Commentary entry. No console errors, no mobile overflow.
- Regression: verify-research, verify-fixes, verify-durable PASS; Changes 133 moves, New positions tab, Cross-investor, Sources, Preferences save/reload.
- Script: `node script/qa-add-investor.mjs` (needs server on :5000).

## v1.2 — Readouts, move labels, Options tab

- `npx tsx script/build-readouts.ts [--push]` rebuilds `runtime/readouts.json` from `runtime/congress.json` + `script/readout-notes.json` (agent-written reads) and stores it in Supabase as `public/readouts`. No schema change; it's one new row in the existing table.
- `node script/qa-item2.mjs` (server on :5000) checks move labels, the Options tab (high-volume toggle), congressional readouts, mobile overflow and console errors.
- Verified: 11 readouts (5 Pelosi, 6 Khanna scanned), 2 90-day summaries; 18 option changes by default and 138 with Citadel and Point72 included; Leopold Bloom Energy shows Shares→calls with a total exposure of 6,418,608 → 1,405,000; verify-research, verify-fixes and verify-durable PASS.

### v1.2 review fixes (prompts 1–2)
- Labels describe what's reported, not intent. "Trim" is used only for cuts under 30% where the position remains; larger cuts say "Reduction". "Shares exited; calls still reported" replaces "Shares→calls", and "Puts added (shares or calls also reported)" replaces "likely hedge". The exposure line is now titled "Reported long underlying (heuristic)".
- `npx tsx script/verify-labels.ts` covers: a Bloom-style exit with calls, a comparable call increase, reduction vs trim, puts with and without stock, RESTATEMENT, NEW HOLDINGS and the exposure math.
- Readouts separate facts (filing data plus computed flags) from a labeled Commentary block. Every card and summary carries the maintainer/agent disclosure, and scanned cards keep the "check the PDF" line.

## v1.3 — Quarter picker and Awaiting filing

- `server/research.ts`: keeps the latest 3 quarters per filer (`RETAINED_QUARTERS`), lists every comparable period, and compares only the selected period. Filers missing the selected quarter show **Awaiting filing** (with "compared through"), and filers whose older quarter fell outside the window show **Not retained**. Their other-quarter moves are never mixed in.
- Default period = the newest comparable quarter among the visitor's active 13F names.
- `/api/research?period=YYYY-MM-DD` is validated by regex; the cache key is visitor + period; invalid or unknown periods fall back to the default.
- UI: a "Compare" picker on Changes, Cross-investor and Options; an amber awaiting note; Watchlist/Sources tags; a new "Quarter-end snapshots, filed later" methodology card; "Values as of quarter-end" in the scope lines.
- `data/filing-index.json` is no longer tracked (gitignored).
- Tests: `npx tsx script/verify-periods.ts` (mixed-period fixture: default Q4, B awaiting through Q3, picker [Q4,Q3,Q2], Q3 compares all, Q2 → Not retained, 4-quarter filer trimmed to 3, active filter). Labels/research/fixes/durable all PASS.
- Browser: `node script/qa-item3.mjs` (desktop + mobile, no console errors); `SIM_AWAIT=1` injects an awaiting filer to check the note and tags.

## v1.4 — Dropped rows and value units

- `parseFiling` now stores `rowCounts {shares, options, other}` (every reported row lands in one bucket; `other` = principal-amount/PRN rows) and `valueScale`. The existing count-mismatch and invalid CUSIP/shares/value failures are unchanged.
- Value units follow the SEC rule by **filing date**: reports filed on or after 2023-01-03 are in whole dollars, and earlier ones are in thousands (SEC 13F FAQ 36/62). This includes Q4 2022 reports filed in Feb 2023, which are in dollars, so the cut-over isn't tied to the quarter. `research.ts` converts to dollars when building books; stored files keep SEC-reported values. Files written before this change derive the same counts from stored rows.
- UI: each filing on Sources and in the evidence dialog shows "N share rows compared · M option rows · K other rows excluded"; pre-2023 filings add "values filed in $ thousands, shown in dollars". The methodology "denominator" card documents units and PRN exclusion.
- Current 2026 snapshots: all `valueScale` 1, not rescaled; 10,822 moves unchanged.
- Tests: `npx tsx script/verify-units.ts` (row breakdown, validation failures, filing-date scale, pre-2023 thousands fixture, mixed Q3 2022 thousands vs Q4 2022 dollars, 2026 weights equal raw). All other verify scripts PASS. Browser: `node script/qa-item4.mjs` (desktop + mobile, no console errors).

## v1.5 — Workspace identity and server-only secrets

- New `server/identity.ts` (`resolveVisitor`), used by every route:
  - Gate mode (default) trusts the Perplexity-injected `X-Visitor-Id`.
  - IDs over 200 characters or containing control characters get a 400 (previously silently truncated).
  - The header-less `local-qa` fallback now requires a loopback TCP peer **and** a local Host, so a spoofed `Host: localhost` is refused (previously accepted on the Host header alone).
  - `FILING_WATCH_IDENTITY=direct` refuses visitor headers and every remote request (401) for a server exposed without the gate.
- Error handler: only errors with an explicit status or `expose` return their message; anything unexpected returns "Internal Server Error".
- `verify-durable.ts`:
  - fails if `dist/public` contains `SUPABASE`, `FILING_WATCH_DB_TOKEN`, `supabase.co`, the project ref or any secret value;
  - fails if a secret value is inlined in `dist/index.cjs`;
  - negative-tested with a planted file.
- README: "Workspace identity (X-Visitor-Id)" section.
- Not changed: production token and the live migration hash.
- Tests: `verify-auth.ts` plus all other verify scripts PASS.
- Live curl checks:
  - header 200; bad header 400; 201-character header 400;
  - non-loopback peer with `Host: localhost` 400;
  - direct mode: header 401, remote 401, loopback 200.
- qa-item3/qa-item4 browser runs: no console errors.

## v1.6 — CI, no EDGAR schedule, Playwright dev dependency, README

- `.github/workflows/ci.yml` runs on pull_request, on push to main and manually. Job `offline` runs check, build and `npm run verify`; job `cloud` runs build and `npm run verify:cloud` with repository secrets. There is no `schedule:` trigger and nothing contacts EDGAR.
- `verify-fixes.ts` now loads Congress/commentary from Supabase when credentials are set. A fresh clone without them fails with a clear message.
- `playwright@^1.59.0` is a devDependency; it was previously resolved from outside the project. New npm scripts: `verify`, `verify:cloud`, `qa:browser`.
- README: new run/verify block and CI section; it says plainly that no scheduled refresh exists, separates the Perplexity reminders from the app, and warns that a republish resets the site to Public.
- Clean-clone dry run (`git clone` + `npm ci`) passes. Without `.env`, verify-fixes fails with the guidance message; with it, verify:cloud passes.

## v1.7 — Shareable links, factual heading, card dates

- Hash routes (`client/src/lib/routes.ts`), so each view can be bookmarked on static hosting: `#/changes`, `#/cross-investor`, `#/options`, `#/watchlist`, `#/sources`, `#/preferences`, `#/filers/:id`.
  - `#/filers/:id` opens Changes filtered to that investor. A Congress or commentary investor also switches the category. An unknown id falls back to all investors and shows a notice.
  - Changing views adds a history entry, so back and forward work. Changing the investor filter replaces the current entry.
  - In-page anchors such as `#main` are not treated as routes. The skip link now moves focus to `<main>` and leaves the route unchanged.
- The "THE SIGNAL, NOT THE SIZE" eyebrow is replaced with a factual one: `13F SHARE CHANGES · Q2 2026 → Q3 2026`, `HOUSE PERIODIC TRANSACTION REPORTS` or `PUBLIC COMMENTARY · LINKED ARTICLES`. Other views keep "YOUR RESEARCH DESK".
- 13F move cards and option cards show `Q2 2026 → Q3 2026 · As of quarter-end 2026-09-30 · Filed 2026-11-16`. House PTR cards already showed transaction and disclosure dates.
- Not changed: layout, the stacked sidebar at 700px and below, focus-visible, reduced motion. No new motion.
- Quarter in the URL (follow-up in the same PR): data views (Changes, Cross-investor, Options, Sources) carry `?q=2026-Q2` when an older quarter is picked, e.g. `#/filers/leopold?q=2026-Q2`.
  - No `q` means follow the latest quarter, so picking "(latest)" removes it and older bookmarks stay pinned to their quarter.
  - The quarter carries across data views. It's ignored on Watchlist and Preferences.
  - A quarter the app doesn't keep (e.g. `2024-Q1`) or malformed text (e.g. `q=latest`) shows the latest comparison with a notice, and `q` is dropped from the URL.
  - Quarter changes replace the current history entry, the same as filters.
- Tests: `verify-routes.ts` (slugs, fallback, `/filers/:id`, encoding round-trip, malformed escapes, `?q=` parse/format/round-trip). Browser: `qa-item7.mjs` checks, on desktop 1440 and mobile 390:
  - direct loads of every view, the Leopold, Pelosi and unknown investor links;
  - nav updates the hash, and back/forward work;
  - the filter updates the hash;
  - the eyebrow and card dates;
  - quarter direct load, carry-over, picker to URL, unkept and malformed quarters;
  - the skip link;
  - no console errors.
  All other verify and qa scripts PASS.

## v1.8 — Shared filing cache and follows

- New files:
  - `server/follows.ts`: the shared copy for each CIK, the follower registry with hashed scopes, the 90-day cold sweep, import records and the follow cap.
  - `server/importQueue.ts`: the global queue, with at most 2 imports at once and deduplication by CIK.
  - `server/config.ts`: the limits, configurable through environment variables.
- `ingest.ts`:
  - non-built-in filers are written once, keyed by CIK;
  - a new follow reuses an existing shared copy with no SEC request;
  - SEC pacing is now a global reservation, so concurrent imports keep requests at least 600 ms apart;
  - refresh locks are per viewer, and Congress and commentary imports also go through the queue.
- `research.ts`: followed custom filers resolve to the shared copy, falling back to the older per-viewer copy. Coverage gains the Cold and Import failed statuses, plus `lastImport` and `importError`.
- `routes.ts`:
  - the cap check runs before saving;
  - the cloud copy is restored before the registry is updated;
  - restored custom filers reuse the shared copy, or re-import it if it went cold;
  - the follower list is synced when research loads, which registers follows saved before v1.8;
  - the cold sweep runs at start, daily and after follow changes.
- Client:
  - a refused save shows the server's reason (for example the cap) instead of a generic retry note;
  - each Sources card shows "Last imported from SEC {date} · {n} quarters retained", plus any failed latest attempt.
- Unchanged: the layout, the identity rules, the built-in data files, the Supabase schema, and the retention of 3 quarters.
- Tests:
  - `verify-follow.ts` (offline, with a fake SEC and a temporary runtime folder) checks:
    - one shared copy per CIK;
    - a second follow makes no SEC request;
    - viewers are isolated, and the registry holds hashed scopes only;
    - simultaneous follows share one import;
    - no more than 2 imports at once, and SEC requests at least 590 ms apart;
    - an unfollow keeps the shared copy while others follow;
    - a filer is not cold at 89 days, is cold at 91, and re-imports when followed again;
    - Import failed is shown;
    - older per-viewer copies still load;
    - the cap: 50 is allowed, 51 is refused, and edits or removals at the cap are allowed;
    - per-viewer refresh locks.
  - End to end, on a local server without Supabase and with a temporary runtime folder:
    - viewer A followed Dalal Street, LLC (CIK 1549575), a real SEC import that took about 2 s;
    - viewer B then reused the shared copy in 7 ms with no SEC request;
    - there is 1 shared file and 0 per-viewer copies, and the registry has 2 hashed followers;
    - viewer C sees neither;
    - the 51st follow got a 400 with the cap message, also checked in the browser at 1440 and 390 widths.
  - `npm run verify`, `npm run verify:cloud` and `npm run qa:browser` all pass.

## v1.9 — My Desk / The Floor, Find a filer, Follow button, follow export/import

- **New files:**
  - `shared/follows.ts`: pure follow logic. It covers the Follow button states, follow by CIK or id without duplicates, the Floor list, the 6 suggestions, the stale-13F check and the export/import merge. `cikFromUrl` moved here, and the server re-exports it.
  - `client/src/components/Follow.tsx`: `FollowButton`, `EmptyDesk`, `FollowListTools` and `FindFiler`.
- **`App.tsx`:**
  - My Desk / The Floor state is kept in the URL through `?scope=floor`.
  - The feed filters, the Congress feed, the commentary feed, the Options view and the awaiting-filing notes all use the selected scope.
  - Unfollowing a starter name from its filer page keeps the page open on The Floor.
  - After a follow, the app refetches research and refresh status.
- **`routes.ts`:** `SCOPE_VIEWS` and `scope` were added to `parseRoute` and `routeHash`.
- **Unchanged:** the layout and the light navy theme, the server routes, the Supabase schema, the identity rules and the retention of 3 quarters. No dark theme and no renames; those belong to v1.10 and v1.11.
- **Tests:**
  - `verify-desk.ts` checks:
    - all 4 button states, including paused, cold and Congress names;
    - following a built-in CIK restores it and following again re-uses the earlier entry, with no duplicates;
    - The Floor ignores the viewer's pauses, mutes and removals;
    - there are 6 suggestions, and at least one is a member of Congress;
    - export holds links and display choices only;
    - importing on a fresh device follows all 16 names (14 restored, 1 added, plus 1 already followed) and keeps the priority flags;
    - a second import changes nothing, and an import never unfollows;
    - the same custom CIK under a different id maps to the existing entry;
    - bad files are skipped with a reason.
  - `verify-routes.ts` now covers `?scope=floor`.
  - `qa-item9.mjs` (local-mode server, Chromium) checks:
    - at 1280 px:
      - the desk is the default, and the floor toggle writes `#/changes?scope=floor` and shows the note;
      - on the Leopold filer page, Following → unfollow → Follow, the page stays on The Floor with its moves, and re-following works;
      - Find a filer shows the local starter match ("already following") and drops the SEC duplicate of a built-in;
      - stale and non-13F results are labelled;
      - following Dalal Street goes Loading → Following through a real SEC import, and Escape closes the results;
      - the exported follow list has 16 names;
    - at 375 px:
      - the empty desk shows 6 suggestions, and following Pelosi clears it;
      - importing the exported list follows 15 more names (16 in total);
      - a bad file shows a clear error;
      - Find a filer spans the width;
    - at 768 px: no horizontal overflow on the desk, floor, Cross-investor, Options or Watchlist views;
    - no console errors at any width.
  - `npm run check`, `verify`, `verify:cloud` and `qa:browser` (v1.2–v1.7 regressions) pass.

## v1.10 — Names and labels

- `npm run check`, `npm run verify` (now includes verify-names), `npm run verify:cloud`: PASS.
- `npm run qa:browser`: PASS. The QA scripts now select nav buttons by `data-testid=nav-<key>` instead of the button text. Breadcrumbs read The Moves / Crowd Check / The Options Book / The Fine Print. Back and forward history and the skip link still work. No console errors, no horizontal overflow at desktop or mobile.
- `npm run qa:desk` (local mode): PASS. Follow, The Floor, Find a filer, export and import work as in v1.9.
- Screenshots at 375, 768 and 1280 (`script/shots-names.mjs`): no overflow. Short tags show on cards and in the evidence dialog. Shares and weight lines and the SEC filing link show on cards. Congress Disclosures heading and subtitle appear when that category is selected. The note banner and footer wording are as specified.
- Unchanged: label rules in server/research.ts (verify-labels), Needs review flags, the v1.3/v1.4 methodology text.

## v1.11 — Ledger Light theme

- `npm run check`, `npm run verify` (now includes verify-contrast), `npm run verify:cloud`: PASS.
- Contrast: lowest text pair is green on its tint at 5.13:1. Lowest indicator is gold on pale gold at 3.46:1.
- `npm run qa:browser` and `npm run qa:desk` (local mode): PASS, no console errors, no horizontal overflow.
- Screenshots at 375, 768 and 1280 for The Moves, The Options Book, The Fine Print, Congress Disclosures and Crowd Check: gold selected states, green and red tags with arrows, steel-blue links, no overflow.

## v1.12 — Dossier and Name Check

- `npm run check`, `npm run verify` (now includes verify-dossier and verify-namecheck), `npm run verify:cloud`: PASS.
- verify-dossier: top 10 sorted by value, weight = value over the share book, previous weight, option-only CUSIPs excluded, retained quarters newest first, period selection, unknown filer → none, custom filer visible only to the viewer who added it.
- verify-namecheck: Microsoft 594918104 statuses (Griffin added, Ackman cut, Cohen added, Loeb new, Wood held under thresholds, Tepper no shares), chips agree with The Moves, history per retained quarter, options separate, exact-CUSIP matching with Alphabet's classes listed as related both ways, unknown CUSIP is empty, CUSIP format check.
- `npm run qa:pages` (desktop 1440 and mobile 375): Leopold Dossier (5 holdings, Sharonai 82.73% was 2.27%), evidence window → Name Check, top holding → Name Check and back/forward, Microsoft Name Check chips and 6 sparklines, The Floor toggle keeps the page, chip → Dossier, links in from move cards, Crowd Check and Watchlist, missing pages show a message. No overflow, no console errors.
- `npm run qa:browser` and `npm run qa:desk` (local mode): PASS, no console errors.
- Screenshots at 375, 768 and 1280 (`script/shots-pages.mjs`): no horizontal overflow; fund chips are 2 per row on mobile; evidence rows stack on tablet and mobile.

## v1.13 — Hot Tape

- `npm run check`, `npm run verify` (now includes verify-tape and 29 contrast pairs), `npm run verify:cloud`: PASS.
- verify-tape: Q3 2026 desk order is Microsoft (4 funds, 3↑ 1↓), Nvidia (3, 3↑), Space Exploration Techn Corp (3, 3↑), Amazon Com Inc (3, 1↑ 2↓), Asml Hldg Nv (3, 1↑ 2↓), Advanced Micro Devices Inc (3, 3↓), Taiwan Semiconductor Manufac (3, 3↓) and Meta Platforms Inc (2, 2↑). Amazon is ahead of ASML only because of the A–Z tie-break. Each fund is counted once; options, Congress trades, paused, removed and muted funds and muted CUSIPs are excluded; the 2-fund minimum and the 8-name cap hold; changes under your thresholds don't count.
- `npm run qa:pages` (`script/qa-item13.mjs`, at 1440, 768 and 375): chip order and labels, strip above the feed, 44px chips, sideways scroll on mobile, chip → Name Check and back/forward, The Floor title, hidden on filer pages, the Congress source and other views, earlier-quarter title. No overflow, no console errors.
- Existing behaviour, unchanged: going from a Congress filer page back to `#/changes` keeps the Congress source filter, so the strip stays hidden until the filter is changed. The earlier-quarter check loads the page fresh for this reason.
- `npm run qa:browser` and `npm run qa:desk` (local mode): PASS.
- Screenshots at 375, 768 and 1280 (`script/shots-tape.mjs`): no horizontal overflow.
## v1.14: Phone navigation

`node script/qa-item14.mjs` tests the five labels and all destinations at 375px, minimum touch-target height, current indicators, Escape and focus return, Congress reload, quarter persistence, back/forward, bottom clearance, and the 700/701px breakpoint. It also checks for overflow and duplicate primary navigation at 768px and 1280px. The test is included in `npm run qa:pages`; set `QA_SHOTS=docs/v1.14` to capture screenshots.
## v1.15: Desktop filing evidence

`script/qa-item15.mjs` exercises the four move-evidence entry points, the filer-filtered feed, keyboard opening/closing and focus return, switching entries, list position, source links, navigation, quarter changes, and responsive parity at 375, 768, 1199, 1200, 1280 and 1440px. The test compares history, dates, source URLs, share counts, caveats and tags across the breakpoint. It runs in `qa:pages`; `QA_SHOTS=docs/v1.15` saves review screenshots.

With `QA_LOCAL_PORT` pointing to an isolated local-mode server, the test also checks a large reduction, a full share exit with calls still reported, and save/unsave/mute. It refuses to run these write checks against managed storage.
## v1.16: Dossiers directory

`script/qa-item16.mjs` tests desktop sidebar and mobile More navigation, alphabetical 13F-only results, firm/manager/CIK searches, empty states, quarter and history restoration, the evidence panel/dialog, and overflow at 375/768/1280px. It checks that browsing sends no individual Dossier requests, writes or SEC requests. Isolated browser fixtures cover paused, muted, removed, private custom, loading and failed filers; existing server verification checks private Dossier access across visitors. Use `QA_SHOTS=docs/v1.16` to capture review screenshots.
