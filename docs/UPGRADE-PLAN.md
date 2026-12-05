# Upgrade plan

Filing Watch already had hash routes, a shared chart frame, SIC sectors, a holdings delta, Dossier, Name Check, and offline verify scripts. This pass fills the gaps those pieces left on the page and in the tests. It does not change follow semantics, identity, or who can open the site.

## What was already true

- Flow is computed in `shared/delta.ts`. Amendments are applied in `prepareBooks`: a restatement replaces that period, and new holdings are appended. Ackman Q1 versus Q2 stays skipped.
- Express and the Worker both read the same pure helpers. The Worker serves JSON from `script/build-cloudflare.ts`.
- Chart colors already passed `verify-contrast` and `verify-charts`. They were left as they are.
- Raw filing XML is not in git (`data/raw/` is ignored and empty here). Row counts are stored on each document. Cover-page value totals are not.

## What this change adds

- One issuer display name, used by Moves, the tape, Dossier, Name Check, and the sector constituents.
- Sector totals formatted from unrounded dollars, with the four-part flow split and prior-quarter coverage.
- A desktop Moves table, phone header and Most moved layout, glossary tooltips, a data-health line, and `#/compare`.
- `verify-templates` and `verify-filings` on `npm run verify`.

## Performance

The app is still one client bundle. Route-level `React.lazy` and chart `IntersectionObserver` were not added. Lighthouse was not run in this environment, so there is no before/after number to beat. The first-load budget (baseline + 10%) is unverified.

## History

Every starter fund has 3 original quarters on file (Q1–Q3 2026). An 8-column heat map needs 9 quarters. `script/backfill-history.ts` is dry-run only. `--apply` exits 2 and was not run.
