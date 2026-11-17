# Filing Watch acceptance and QA

## Scope
- Default: real SEC snapshot, Q3 2026 versus Q2 2026. Three-quarter history where comparable.
- All 15 agreed names, with explicit compared / source-only coverage.
- Feed: search, investor and category filters, move-type filters, saved-only, sort, pagination, detail sheet.
- Watchlist: add HTTPS source, reject invalid fields and duplicates, prioritize, pause/resume, mute/unmute, remove with in-page confirmation, restore.
- Thresholds: save and restore defaults, new/exit switches, numeric validation.
- Signals: bookmark/unbookmark, mute/unmute security; persist via backend across reloads.
- Cross-investor: same CUSIP, reporting period and non-option share exposure only; shared additions, reductions and opposing changes.
- Sources: original filings and amendments, parsing completeness, snapshot versus live status.
- Explicit exclusions: live ingestion, background schedule, notification delivery, congressional transaction parsing, option analysis, trade recommendations.

## Checks
- Data: parsed entry counts equal reported totals, amendment handling, duplicate-row aggregation, no unchanged shares flagged, match identifiers not issuer names.
- Use real controls for every flow above. Negative cases: invalid source URL, duplicate investor, impossible thresholds, empty search, all paused.
- Desktop 1440x1000 and 375x812, all views, detail sheet, add form, short window, horizontal overflow.
- Verify source popup destination, backend mutations and reload in hosted preview.
- Check console errors and test visitor isolation.
- Verify no false live status, investment performance, market prices or trading action claims.

## Completed local QA
- TypeScript and production build pass.
- Real-control tests pass: bookmark/save filter, security mute/unmute, threshold and switch persistence, reset fields, investor priority/pause/mute, remove/cancel/restore, add-name validation, duplicate and HTTP rejection, searches, move-type filters, all cross-investor modes, pagination and evidence modal.
- Watchlist and preference changes survive reloads; state survives the production server restart.
- Separate visitor headers receive isolated workspace records. Invalid server thresholds return 400; invalid browser thresholds are blocked.
- Representative original-evidence link opened the expected SEC URL in a popup.
- All five views inspected at desktop and 375px with no page overflow. Settled mobile evidence and add dialogs, scrolling evidence actions, and a short desktop window inspected.
- No runtime page errors observed during these checks.
- Hosted-preview checks are performed after deployment.

## Hosted signoff
- Deployed app: Filing Watch, asset `6b03cbaf-0cdc-4e09-b8c7-7e9377464075`.
- Deployed signed-preview route tested in a fresh browser context: backend reads, bookmark write/reload, evidence popup, threshold write/reload and reset all pass.
- Opaque sandbox iframe tested: backend reads, priority toggle and reverse toggle, iframe reload and SEC-source popup all pass.
- No app runtime errors observed in hosted testing. The outer Perplexity app page presented a Cloudflare check to the unauthenticated test browser; app testing used the deployment-provided signed preview route.
- Local exploratory tests additionally cover all-compared-names-paused empty state and resume cycle, priority/mute reversal, failed-load state and successful retry.
- Default thresholds and watchlist restored after tests. No recurring monitor or notifications configured.
