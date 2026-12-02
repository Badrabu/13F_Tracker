# Filing Watch regression and fix checklist

## Preserve existing flows
- Changes: open feed, search, investor/category/move filters, sort, pagination, saved-only and reset.
- Evidence: open a change, review dates/history/sources, click original filing, save/unsave and mute.
- At 1200px and wider, switch moves in the selected evidence rail without closing it; close returns focus to the originating control. The Moves, Crowd Check, Dossier and Name Check share the same evidence body as the smaller-screen dialog.
- Watchlist: search, add, priority toggle, pause/resume, mute/unmute, cancel/remove/restore.
- Dossiers: sidebar or More → Dossiers, search My Desk or The Floor, open a filing history and return with the same quarter, scope, search and list position. Browsing is read-only.
- Cross-investor: search, all three overlap modes, open constituent evidence.
- Sources: original links, complete/partial coverage and methodology.
- Preferences: thresholds, new/exit switches, reset/save, security unmute and reload persistence.
- Desktop/tablet: preserve the sidebar. Mobile (up to 700px): Moves, Crowd, Options and Watchlist open their existing pages; More opens Congress Disclosures, The Fine Print and Preferences. Escape restores focus to More. Back/forward retains the selected comparison quarter, and the final control clears the fixed bar.

## Requested fixes and acceptance checks
- Refresh: real SEC request, progress, checked timestamp, partial-failure messaging, keep last-good data.
- New investors: SEC CIK validation, automatic first import, visible error/retry, private custom data isolation.
- Congressional coverage: ingest official PTR records separately; retain owner, trade/disclosure dates, amount ranges, source URLs and extraction gaps.
- Interpretation: retain option rows as context; flag potential corporate/identifier changes without inventing adjustments.
- Backup: export and explicitly confirm restore; preserve existing database rows and backwards-compatible schema.
- Monitoring: prepare refresh workflow; request missing schedule time before activating a durable automation.
- Permanent storage: connect managed database before migrating; do not equate backup or a sandbox restart with permanent hosting.
- Access: retest deployed signed preview and opaque iframe. Report outer-site human/auth barriers separately.
