import { useState } from "react";
import { QUEUED, SCHEDULED, FAIL_LOAD } from "@shared/copy";
import { requestsJson, type PendingRow } from "@shared/pending";

export function PendingFunds({ rows }: { rows: PendingRow[] }) {
  const [copied, setCopied] = useState(false);
  if (!rows.length) return null;
  const queued = rows.filter((r) => r.state === "queued");
  const cikLine = queued.map((r) => r.cik).join(",");
  const download = () => {
    const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    const blob = new Blob([JSON.stringify(requestsJson(queued, new Date().toISOString().slice(0, 10)), null, 2) + "\n"], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `filing-watch-requests-${day}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <section id="pending-funds" data-testid="pending-funds">
      <h2>Pending funds</h2>
      <p>These funds are on your watchlist. Their filings are not in the site yet. Copy the list and run the data refresh (see About the data). The site updates after that refresh is merged.</p>
      <ul>
        {rows.map((r) => (
          <li key={r.id} data-testid={`pending-${r.cik}`}>
            <strong>{r.name}</strong> · CIK {r.cik} · {r.state === "queued" ? QUEUED : r.state === "scheduled" ? SCHEDULED : r.reason || FAIL_LOAD}
          </li>
        ))}
      </ul>
      {queued.length > 0 && (
        <p>
          <button type="button" data-testid="copy-ciks" onClick={() => navigator.clipboard.writeText(cikLine).then(() => setCopied(true))}>{copied ? "Copied" : "Copy CIKs"}</button>
          <button type="button" data-testid="download-requests" onClick={download}>Download requests JSON</button>
        </p>
      )}
    </section>
  );
}

export function FundNotLoaded({ status, name, reason, onPending }: { status: "Queued" | "Scheduled" | "Failed"; name: string; reason: string; onPending: () => void }) {
  const title = status === "Failed" ? `${name} could not be loaded` : `${name} has no filings in the site yet`;
  const body = status === "Failed" ? (reason || FAIL_LOAD) : status === "Scheduled" ? SCHEDULED : "This fund is on your watchlist, and its filings are not in the site yet. Open Pending funds to copy the CIK for the next data refresh.";
  return (
    <section data-testid="fund-not-loaded">
      <h2>{title}</h2>
      <p>{body}</p>
      <button type="button" onClick={onPending}>Open Pending funds</button>
    </section>
  );
}
