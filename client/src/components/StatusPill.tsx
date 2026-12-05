import { useState } from "react";
import { SNAPSHOT_LINE } from "@shared/labels";
import { nextRun } from "@shared/schedule";
import type { FilingCheck } from "@shared/schema";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function shortDate(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`;
}
function longDate(iso: string | undefined): string {
  if (!iso) return "a date that is not available";
  const d = new Date(iso.slice(0, 10) + "T00:00:00Z");
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}
function quarterName(period: string): string {
  return `Q${Math.ceil(Number(period.slice(5, 7)) / 3)} ${period.slice(0, 4)}`;
}

export function StatusPill({ period, filed, checkedAt, check }: { period?: string; filed?: string; checkedAt?: string; check?: FilingCheck }) {
  const [open, setOpen] = useState(false);
  if (!period || !checkedAt) {
    return <span className="status-pill" data-testid="status-pill">Update status not available</span>;
  }
  const mismatch = (check?.rowMismatch || 0) + (check?.valueMismatch || 0) > 0;
  const checked = new Date(checkedAt);
  const ageDays = Number.isFinite(checked.getTime()) ? (Date.now() - checked.getTime()) / 86400000 : 0;
  const month = new Date().getUTCMonth() + 1;
  const inSeason = [2, 5, 8, 11].includes(month);
  const overdue = !inSeason && ageDays > 14;
  const tone = mismatch || overdue ? "warn" : "ok";
  const label = mismatch ? "Check the data" : overdue ? "Data check overdue" : `${quarterName(period)} · updated ${shortDate(filed)} · checked ${shortDate(checkedAt)}`;
  const next = nextRun(new Date());
  const nextLabel = next.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <span className="status-pill-wrap">
      <button type="button" className={`status-pill ${tone}`} data-testid="status-pill" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {label}
      </button>
      {open && (
        <span className="status-popover" role="dialog" data-testid="status-popover">
          <span>As of {period}. Latest filing {filed || "not available"}. Checked {longDate(checkedAt)}. Next scheduled {nextLabel}.</span>
          <span>{SNAPSHOT_LINE}</span>
          <span>{check ? `${check.rowMatch} filings match their row count. ${check.valueNotReported} filings do not have a stored cover total.` : "Row check is not available."}</span>
          <a href="#/sources">About the data</a>
        </span>
      )}
    </span>
  );
}
