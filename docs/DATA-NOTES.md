# Data notes

Figures on Filing Watch come from stored SEC 13F filings. A missing number is shown as "Not available". Nothing here is a price feed, a recommendation, or a live trade.

## What a 13F is

A 13F is a quarter-end list of long US-listed equity positions. Funds file up to 45 days after the quarter ends. It does not show shorts, non-US holdings, bonds, or trades inside the quarter. Options are listed separately and are not netted against shares.

## Estimated flow

For a continuing position, flow is `(shares now − shares then) × (value now ÷ shares now)`. A new position counts the full current value. A full exit counts the prior value, negative. Unchanged shares are 0. If shares now are 0, the implied price is not used. "Reported value change" is a different number and is labeled "includes price movement".

One-way turnover is `0.5 × Σ|flow| ÷` the average of this quarter's and last quarter's share-book value. It uses implied 13F prices, not market prices or AUM.

## Sectors

Sectors are the issuer's SEC SIC code, not GICS. The cache is `data/sector-cache.json`. "Funds & ETPs" are kept apart because a fund holds many industries. "Unclassified" means no SIC was found. A full exit leaves the current-value percentage but still counts in the flow, which is why Unclassified can be a small share of value and a large flow.

## Names

`shared/issuerNames.ts` shows a curated override (`data/issuer-names.json`, each entry has a source), then the SEC registrant name stored as `entityName` on the SIC cache, then the filing string. A 28–30 character filing string is replaced only when the SEC name starts with it. Two CUSIPs that share an issuer get a class suffix. A ticker is shown only when `data/ticker-map.json` has a confident match from SEC `company_tickers.json`. This copy does not include that map yet, so stock pages show the issuer name without a symbol. The line "Ticker not available for this security" is on About the data.

## Amendments, gaps, and checks

A `13F-HR/A` restatement replaces the original rows for that period. New holdings are added. Confidential treatment means those holdings are absent; they are not estimated. CUSIP changes stay marked for review.

Each stored filing records whether `reportedCount` equals `parsedCount`. The data-health line uses that count. Value totals versus the cover page are not stored, so the page says so instead of inventing a match. Raw XML is not in this repository. `script/verify-filings.ts` checks a temporary manifest: a matching SHA-256 passes, and an edited file fails with both hashes.

## Quarters on file

`FILING_WATCH_RETAINED_QUARTERS` defaults to 8 and is capped at 8. The starter funds each have Q1, Q2, and Q3 2026 (3 quarters on file). A fund with fewer than nine quarter-ends shows only what is stored. The dry-run on 5 Dec 2026 listed 6 further quarters per fund. Those quarters were not fetched in this change. Cover-page value totals are not on the stored filings (`valueNotReported` is 38 of 38). They stay unstored until `script/refresh-cli.ts --rederive-totals` reads the raw filings. A mismatch is never rewritten to match.

## Other desks

Congress disclosures and commentary are separate from 13F. `loadResearch` reads `runtime/congress.json` first and `data/congress.json` when the runtime file is absent. This copy has no stored House reports yet, so the Congress page says no PTR reports are stored and does not invent trades. Ackman's Q1 versus Q2 pair is skipped because the reporting scope differs.

## Values that look like thousands

Duquesne (`druckenmiller`) and Baupost (`klarman`) report share values whose median implied price is under $1 in each stored 2026 filing. Example from the note in the redesign brief: a large share count beside a small reported value. The app does not set `valueScale`. Those funds are marked `$K?`, their dollar figures are left blank on the home leaderboard, and the status sheet names them. A scale of 1000 is not written until the filings are confirmed.

## Refresh

`.github/workflows/refresh.yml` is the scheduled check. Raw EDGAR text is not committed to `main`. Manifests, when a refresh writes them, live in `data/manifests/`. `data/meta.json` records the check time already stored on the filing files (`observed_at`), not a new SEC request.

The 5 Dec 2026 2:07 PM Pacific run fetched the starter filings and House reports, then exited 1 because commentary returned HTTP 403. The workflow treated that exit as a failed step, so the filings were never committed. Exit 1 now still opens the pull request and keeps last-good files for the sources that failed. Exit 2 (HTTP 403 from a filing fetch, or a stored hash that changed) still stops and does not open a pull request. The 2:08 PM Pacific run was a dry run, which is why Check and Open pull request were skipped.
