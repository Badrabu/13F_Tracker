# Filing Watch

A private-preview research dashboard built with React, Express and SQLite. The fixed filing snapshot is separate from visitor-specific watchlists, bookmarks and thresholds.

## Run

```sh
npm ci
npm run check
npx tsx script/verify-research.ts
npm run build
npm start
```

The backend listens on port 5000. Deploy `dist/public` while the backend remains running; the HTML's `__PORT_5000__` placeholder is resolved by the private preview host.

## Data and storage

- `data/*.json` contains parsed SEC documents, row-count validation metadata and original source URLs.
- `server/research.ts` incorporates additive and replacement amendments, aggregates non-option SH rows by CUSIP, and computes quarter-to-quarter changes.
- Q1 history is omitted for the Ackman comparison because reporting scope changed.
- `data.db` stores JSON workspaces scoped to the proxy's `X-Visitor-Id`. It is deliberately excluded from version control.
- `shared/seed.ts` defines the initial watchlist and significance thresholds.

## Limitations

This build does not schedule refreshes, send notifications, automatically ingest newly added names or parse congressional transactions. Preview persistence is server-side and survives page reloads and server restarts, but is not a permanent managed-hosting guarantee.

All numeric results describe imported reported shares, not actual trade receipts. Options and principal-amount rows are excluded; corporate actions and confidential reporting are not independently adjusted. “Full exit” refers only to absence of the matched CUSIP from the compared non-option share table.

Source links are included in the interface and the data files. The reporting reference is the [SEC Form 13F FAQ](https://www.sec.gov/divisions/investment/13ffaq).
