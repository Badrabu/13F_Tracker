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

`shared/issuerNames.ts` shows a curated override (`data/issuer-names.json`, each entry has a source), then the SEC registrant name stored as `entityName` on the SIC cache, then the filing string. A 28–30 character filing string is replaced only when the SEC name starts with it. Two CUSIPs that share an issuer get a class suffix. Tickers are not shown: a 13F has no ticker, and several of these issuers have more than one.

## Amendments, gaps, and checks

A `13F-HR/A` restatement replaces the original rows for that period. New holdings are added. Confidential treatment means those holdings are absent; they are not estimated. CUSIP changes stay marked for review.

Each stored filing records whether `reportedCount` equals `parsedCount`. The data-health line uses that count. Value totals versus the cover page are not stored, so the page says so instead of inventing a match. Raw XML is not in this repository. `script/verify-filings.ts` checks a temporary manifest: a matching SHA-256 passes, and an edited file fails with both hashes.

## Quarters on file

`FILING_WATCH_RETAINED_QUARTERS` defaults to 3 and is capped at 8. The starter funds each have Q1, Q2, and Q3 2026. Older quarters are not on disk. Fetching them would contact SEC EDGAR and was not done.

## Other desks

Congress disclosures and commentary are separate from 13F. When they are not in this copy, the page says so and the 13F pages stay available. Ackman's Q1 versus Q2 pair is skipped because the reporting scope differs.
