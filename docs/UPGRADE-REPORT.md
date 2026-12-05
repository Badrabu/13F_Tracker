# Upgrade report

## 1. Branch and what changed

Branch `cursor/top-tier-v1-8956`. One commit, because the shared helpers, the server, and the page were edited together and `npm run verify` only passes on the whole set.

- Phase 1a. The Fine Print Congress sentence is a real template. `script/verify-templates.ts` fails if a `${NAME}` is left in quotes.
- Phase 1b. Dossier buys and sells are oldest on the left, with a named legend, hatched sells, and axis labels from unrounded dollars.
- Phase 1c–1d. Sector tiles use `formatMoneyTriplet`. Each sector shows new, full exit, added, and trimmed flow. Unclassified states both quarters' value share and links to full exits.
- Phase 1e. At 700px and under, the top bar stays at 56px, the caveat is two lines, and Most moved wraps to two columns.
- Phase 1f. One display-name function. Truncated filing strings use the SEC registrant name only when that name starts with the filing string. SpaceX and Seagate are curated overrides with a source URL.
- Phase 1g. The check date comes from `observedAt` (2026-11-24). The refresh button stays on Express and is hidden when storage mode is `cloudflare`. Scope is remembered and kept on Dossier and Name Check. Congress empty copy no longer names the host. Footer shows `Filing Watch v1.19.0 · {sha}`.
- Phase 1h. From 1024px the Moves list is a table (class `move-card` on each row). Cards remain below that. Default sort is absolute estimated flow. CSV includes the raw dollars, both periods, and the filing link.
- Phase 1i. `LoadingState`, `EmptyState`, and `ErrorState` exist and are used on Sector map errors and Compare.
- Phase 2. Sidebar groups, one caveat sentence, glossary tooltips, first-visit theme from the device, then a saved choice.
- Phase 3. Zod schema and a temp-file hash check are in `verify-filings`. Row-count reconciliation is the data-health line. Cover-page value totals are not stored, and the page says so. Amendments were already correct and now have a fixture test.
- Phase 4. Bars, heat (oldest on the left), and quadrant. One-fund filter. CSV of raw dollars. URL `view`, `sector`, and `fund` round-trip.
- Phase 5. Name Check shows holder count, net flow (or "Not available"), and reported value. No ticker.
- Phase 6. Dossier summary sentences are omitted when an input is missing. `#/compare?a=&b=` overlaps the full share books.
- Phase 7. Shared helpers for axis labels, triplets, waterfall, CSV, and a stable category color. Charts keep the existing frame and table toggle, and can download that table as CSV.
- Phase 8. `npm run qa:smoke` and this report.

## 2. Tests

- `npx tsc --noEmit`: pass.
- `npm run build`: pass. Client JS is about 1.33 MB (373 KB gzip). The bundle is still one file.
- `npm run verify`: pass, including the new template and filing checks. 38 complete documents, 12 managers, 10,822 share changes.
- `npm run qa:smoke` against the Express server on port 5000: pass. 14 routes × 375/768/1280 × dark/light. No console errors, one `h1`, no `${…}` / `undefined` / `NaN`, no page overflow, data-health line present. Screenshots are in `qa-artifacts/after/` (gitignored).
- The Worker (`dev:cf`) was not smoked. Lighthouse was not run.

## 3. Screenshots

`qa-artifacts/after/<route>-<width>-<theme>.png`. There is no before set: the working tree was already being edited when captures started. Representative frames: Moves at 375 and 1280, Sector map bars/heat/quadrant, Dan Loeb, Meta `30303M102`, Fine Print, Congress, Compare.

## 4. Lighthouse

Not measured. The client bundle grew because the page gained a table, compare, and glossary, and it was not split. A later pass can `React.lazy` the Sector map, Dossier, and Name Check.

## 5. The seven findings

| Finding | Result |
| --- | --- |
| `${CONGRESS_NAME}` in the Fine Print | Fixed. The sentence renders "Congress Disclosures". `verify-templates` guards it. |
| Buys vs sells legend, order, units | Fixed. Oldest quarter on the left. Legend "▲ Estimated buys" and "▼ Estimated sells" (hatched). Unit line states implied 13F prices. |
| Sector totals that did not subtract | Fixed. Buys, sells, and net are formatted from unrounded dollars. A footnote appears when the one-decimal figures disagree by more than 0.05. |
| Unclassified flow vs a small value share | Fixed. The row shows the four-part split and both quarters' value share. "Why is this large?" opens full exits. |
| Phone header and clipped Most moved tiles | Fixed. Sticky bar is 56px. Tiles wrap, names clamp to two lines, and the full name is the accessible name. Smoke found no page overflow at 375. |
| Truncated issuer names | Fixed. Taiwan Semiconductor, ASML, STMicroelectronics, Alphabet classes, SpaceX, and Seagate each have one display name. |
| Source date, scope, Congress copy, version, Most moved, Options nav, outlier chips | Fixed as in section 1. The Moves table is the desktop list. |

## 6. Data trust

- Raw XML is not in the repo. The hash check runs on a temporary manifest in `verify-filings`: a match passes, and editing the file fails with both SHA-256 digests. Production files are not hashed because they are not stored here.
- The zod schema rejects a bad CIK, accession, form, quarter-end, share type, and negative value.
- Reconciliation shown in the product is the stored row-count check (`reportedCount` vs `parsedCount`). Value versus the cover page is not in the stored filings, so it is not displayed as a match.
- Restatement replaces the original period. New holdings are added. Existing numbers were not changed. Ackman Q1 vs Q2 stays skipped.
- History depth: each of the 12 starter funds has 3 original quarters (2026-03-31, 2026-06-30, 2026-09-30). An 8-column heat map needs 9 quarters. `npx tsx script/backfill-history.ts` prints that and does not write. `--apply` exits 2.

## 7. Done differently

- The rounding footnote uses 0.05, not 0.1. One-decimal rounding of buys, sells, and the difference never exceeds about 0.1, so a threshold of 0.1 would not fire when the page shows a tenth that does not subtract. 0.05 catches a visible 0.1 gap (for example $2.0B − $0.0B versus $1.9B).
- Flow colors already passed contrast and hue checks, so the palette was not replaced.
- A ticker is omitted. These issuers often have more than one, and a 13F does not carry one.
- Dossier and Name Check now keep `?scope=floor`. `qa-item16` expects the dossier hash to include it. The tape's expected company strings in `verify-tape` and `qa-item13` are the normalized names. The mobile tape assertion now expects wrapping, not a sideways scroll.
- `verify-sectors` allows `entityName` on a SIC cache entry. `verify-research` ignores `issuer-names.json` so it is not counted as a 13th filer.
- Compare overlap uses every current share-book position, not only the top 10.
- PNG export of a chart was not added. CSV of the chart table was.

## 8. Left for a decision

- Backfill older quarters (`script/backfill-history.ts --apply`) would contact SEC EDGAR. It was not run.
- Storing raw XML, either in git or in Supabase Storage, so the hash check can run on the real filings.
- Whether to fetch and store cover-page `tableValueTotal` for a value reconciliation.
- Splitting the client bundle and running Lighthouse on the Worker build.
- Smoking `npm run dev:cf` the same way as Express.

## 9. Deploy, then confirm the site is private

Do this yourself. This change was not deployed.

1. `git checkout cursor/top-tier-v1-8956 && npm ci && npm run check && npm run build && npm run verify`
2. Deploy the Worker with the project's existing Wrangler command. Do not change Access or the site's visibility.
3. Open https://13f-tracker.badrdeen-mail.workers.dev/ in a private window while signed out. It should not load the app.
4. Signed in, check The Fine Print (the Congress sentence names Congress Disclosures), the Sector map tiles, a Dossier, and Name Check `#/names/30303M102`.
