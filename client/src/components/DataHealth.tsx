import type { ResearchData } from "@shared/schema";

/** Every figure comes from the loaded research payload. Missing pieces say so. */
export function DataHealth({ data }: { data?: ResearchData }) {
  if (!data) return null;
  const filed = data.coverage.flatMap((c) => c.filings.map((f) => f.filed)).filter(Boolean).sort();
  const filedText = filed.length ? (filed[0] === filed[filed.length - 1] ? filed[0] : `${filed[0]} to ${filed[filed.length - 1]}`) : "not on file";
  const check = data.filingCheck;
  const total = check ? check.match + check.mismatch : 0;
  const mismatch = !!check && check.mismatch > 0;
  const urls = data.coverage.flatMap((c) => c.filings.map((f) => f.url)).filter(Boolean);
  return (
    <p className={`data-health${mismatch ? " warn" : ""}`} data-testid="data-health">
      As of {data.period} · Filed {filedText} · Data last checked {data.observedAt.slice(0, 10)} ·{" "}
      {check
        ? `SEC EDGAR filings reconciled: ${check.match} of ${total} match on row count`
        : "Row-count reconciliation is not stored with this response"}
      {mismatch && " · Some filings differ from their own row count. See The Fine Print."}
      {" "}
      <span className="data-health-gap">Value totals versus the filing cover page are not stored with these filings.</span>
      {urls.length > 0 && (
        <details className="data-health-sources">
          <summary>Sources ({urls.length})</summary>
          <ul>
            {urls.slice(0, 40).map((u) => <li key={u}><a href={u} target="_blank" rel="noreferrer">{u}</a></li>)}
          </ul>
        </details>
      )}
    </p>
  );
}
