# Filing Watch v2 plan

Branch: `cursor/v2-data-simple-ui-8956`, cut from `main` at `ac95203`. The prompt asked for `v2/data-and-simple-ui`. This environment only accepts branches named `cursor/…-8956`, so the pull request uses that name. Nothing is merged or deployed from here.

Baseline before these changes: `npm run check`, `npm run build`, and `npm run verify` passed on `ac95203`. The client bundle reported by the v1.19 upgrade is about 1.33 MB (373 KB gzip). `script/check-budgets.ts` records the size after this branch's build.

## Decisions

- **Raw archive (P1.4).** Raw EDGAR `.txt` files and House PDFs are not committed to `main`. The refresh workflow stores gzip copies on an orphan branch `raw-archive` (`raw/<cik>/<accession>.txt.gz`, `raw/house/<year>/<docid>.pdf`). `main` keeps only `data/manifests/<cik>/<accession>.json` with the sha256 of the uncompressed bytes. The Worker build never reads `.raw-archive` or `raw-archive`.
- **Deploy path (P1.9).** Merging a data pull request into `main` publishes through the existing Cloudflare Workers Builds (`npx wrangler deploy` on `main`, `npx wrangler preview` on other branches). This workflow does not call Wrangler and does not add Cloudflare secrets. Risk that cannot be checked from the repo: whether Workers Builds preview hostnames sit behind the same Cloudflare Access policy as `13f-tracker.badrdeen-mail.workers.dev`. Check that in the Cloudflare dashboard after the first preview.
- **Nav names (P2.5).** Home, Moves, Sectors, Stocks, Funds, Congress, Watchlist, About the data. Old hashes redirect.
- **Ticker mapping (P4.2).** A ticker is stored only when it is in SEC `company_tickers.json` and the existing SEC title-match guard passes. The fails-to-deliver file only chooses which of an issuer's SEC tickers belongs to a CUSIP. No other source.

## Files by phase

- **P1.** `server/ingest.ts`, `server/config.ts`, `server/research.ts`, `shared/filingSchema.ts`, `shared/schema.ts`, `shared/schedule.ts`, `shared/refreshMerge.ts`, `script/refresh-cli.ts`, `script/backfill-history.ts`, `script/build-cloudflare.ts`, `script/verify-stored-data.ts`, `script/verify-idempotent.ts`, `script/verify-schedule.ts`, `script/verify-congress-baked.ts`, `.github/workflows/refresh.yml`, `data/meta.json`, `docs/DATA-NOTES.md`.
- **P2.** `client/src/lib/routes.ts`, `client/src/lib/nav.ts`, `client/src/App.tsx`, `client/src/components/HomeView.tsx`, `client/src/components/StatusPill.tsx`, `client/src/components/Disclosure.tsx`, `client/src/components/ThemeToggle.tsx`, `client/index.html`, `shared/home.ts`, `shared/labels.ts`, `shared/version.ts`, `shared/glossary.ts`, `docs/UI-PATTERNS.md`.
- **P3.** `shared/charts.ts`, `client/src/components/RotationView.tsx`, `client/src/components/charts/index.tsx`, `script/build-cloudflare.ts`, `worker/index.ts`.
- **P4.** `client/src/components/Pages.tsx`, `shared/nameHistory.ts`, `data/ticker-map.json` when a confident map exists, `script/build-sectors.ts`.
- **P5.** `client/src/components/Pages.tsx`, `client/src/components/CompareView.tsx`, `client/src/components/DossiersIndex.tsx`, `shared/dossierSummary.ts`.
- **P6.** `shared/labels.ts`, Moves crowd and options sections in `client/src/App.tsx` and `client/src/components/OptionsView.tsx`.
- **P7.** `client/src/components/MobileNav.tsx`, `client/src/index.css`, `vite.config.ts`, `script/check-budgets.ts`.
- **P8.** `script/qa-smoke-worker.mjs`, `docs/V2-REPORT.md`, `README.md`.

## Risks

- Raising `RETAINED_QUARTERS` to 8 does not invent quarters. Funds keep showing the quarters already on disk until a refresh backfill writes more.
- Citadel's JSON may approach the GitHub 100 MB file limit at eight quarters. The CLI warns above 40 MB and fails above 90 MB.
- Cover-page value totals are absent on the three quarters already stored. They stay `not_reported` until `--rederive-totals` or a refresh reads the raw filing.
- GitHub Actions cannot be executed from this sandbox. The first real run is Actions, Data refresh, Run workflow, with `dry_run` on.

## First refresh (click path)

1. On GitHub, open the repository Settings, then Actions, then General, and turn on "Allow GitHub Actions to create and approve pull requests".
2. Open Actions, then Data refresh, then Run workflow. Leave `dry_run` true. Read the job summary.
3. Run it again with `dry_run` false. If this branch did not apply the backfill, set `backfill` true.
4. Review the `data: refresh …` pull request. Merging it deploys through Workers Builds. Do not add a second deploy step.
