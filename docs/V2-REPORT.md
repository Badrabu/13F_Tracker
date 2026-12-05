# Filing Watch v2 report

Branch `cursor/v2-data-simple-ui-8956`, from `main` at `ac95203`. Version `2.0.0`. Nothing was deployed and nothing was merged.

## What changed

- `script/refresh-cli.ts` validates stored filings, keeps `observed_at` when the documents are unchanged, and can fetch SEC filings. `--dry-run` makes no requests and writes nothing. Exit 0 on that path. A hash mismatch throws with code 2. A schema failure names the field and does not replace the last-good file.
- `.github/workflows/refresh.yml` matches `shared/schedule.ts`: Monday 16:00 UTC, and 16:00 UTC on the 14th through the 28th of February, May, August and November. It opens a pull request. It does not call Wrangler.
- Home is `#/home` (also `#/` ). The precomputed floor summary for Q3 2026 is five cards. Technology's net flow on that card is the sector map's Technology flow (checked in `script/verify-home.ts`).
- Old hashes redirect: `#/filers/khanna` to `#/congress/khanna`, `#/filers/leopold` to `#/funds/leopold`, `#/changes` to `#/moves`.
- The status pill replaces the repeated data card and the long footer. The footer is the SEC/House line plus `Filing Watch v2.0.0`.
- The first visit is dark. The toggle reads "Switch to light" or "Switch to dark".
- Phone tabs are Home, Moves, Sectors, Funds, and More. The entry chunk is 190,638 bytes gzipped, under the 200 KB budget. The home JSON is about 1.5 KB.
- The Cloudflare build reports 611 files. The largest is `research-default.json` at 16,774,752 bytes, under 20 MiB.

## Dry run (5 Dec 2026, no network)

Each of the 12 starter funds has 3 original quarters on file (2026-03-31, 2026-06-30, 2026-09-30). A backfill would request 6 more quarters per fund. This dry run made 0 requests.

## Not done in this workspace

- The GitHub workflow was not executed. The first run is Actions, Data refresh, Run workflow, with dry run on. Settings, Actions, General, "Allow GitHub Actions to create and approve pull requests" has to be on or the workflow cannot open the pull request.
- `--apply` / a real SEC backfill was not run. Quarters before Q1 2026 are not on disk. The heat map shows the quarters that exist.
- House PTR files were not fetched. `data/congress.json` is absent. The reader path is covered by `script/verify-congress-baked.ts` with a fixture. The page says no PTR reports are stored.
- `data/ticker-map.json` was not built. No ticker is invented. About the data says when a ticker is not available.
- Cover totals are `not_reported` on all 38 stored documents. The pill says that. They are not guessed.
- Lighthouse was not run.
- Whether Workers Builds preview hostnames sit behind the same Cloudflare Access policy as production was not checked. That check is in the Cloudflare dashboard.

## Home, Q3 2026, starter set

Title: Q3 2026 at a glance. Sentence: What 12 funds changed between June 30 and September 30, from their SEC 13F filings.

- Technology, net selling of about $18.3B across 11 funds.
- Most bought: State Street SPDR S&P 500 ETF, about +$2.2B.
- Most sold: Sandisk, about −$5.8B.
- Most active by one-way turnover: Third Point, about 52% of its book. Point72 is next, about 42%.
- 5 of 12 funds added Space Exploration Technologies. 5 of 12 cut Amazon.

Checked time on the stored files: 2026-11-24. Latest filing date in `data/meta.json` is the latest `filed` value already on those files.

## Manual steps before the first real refresh

1. Allow GitHub Actions to create and approve pull requests.
2. Run Data refresh with dry run on, then with dry run off. Use backfill only when you want the older quarters fetched.
3. After merge, open the private site signed out and confirm it is still gated. Check that a preview URL is gated too.
