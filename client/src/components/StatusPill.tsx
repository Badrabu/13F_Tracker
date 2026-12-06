import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiRequest } from "@/lib/queryClient";
import { SNAPSHOT_LINE } from "@shared/labels";
import { FLOW_RULE } from "@shared/delta";
import { nextRun } from "@shared/schedule";
import type { FilingCheck } from "@shared/schema";
import type { ValueNote } from "@shared/home";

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

export function StatusPill({ period, filed, checkedAt, check, fundCount, notes = [] }: {
  period?: string; filed?: string; checkedAt?: string; check?: FilingCheck; fundCount?: number; notes?: ValueNote[];
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLSpanElement>(null);
  const noteQuery = useQuery<{ notes?: ValueNote[] }>({
    queryKey: ["/api/home", period || "", "floor"],
    enabled: !!period,
    staleTime: 120_000,
    queryFn: async () => (await apiRequest("GET", `/api/home?scope=floor${period ? `&period=${encodeURIComponent(period)}` : ""}`)).json(),
  });
  const shown = noteQuery.data?.notes || notes;
  function close() {
    setOpen(false);
    try { localStorage.setItem("seen13f", "1"); } catch { /* ignore */ }
  }
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") close(); }
    function onDown(e: MouseEvent) { if (wrap.current && !wrap.current.contains(e.target as Node)) close(); }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => { document.removeEventListener("keydown", onKey); document.removeEventListener("mousedown", onDown); };
  }, [open]);
  if (!period || !checkedAt) {
    return <span className="status-pill" data-testid="status-pill">Update status not available</span>;
  }
  const mismatch = (check?.rowMismatch || 0) + (check?.valueMismatch || 0) > 0;
  const stale = Date.now() - new Date(checkedAt).getTime() > 14 * 24 * 60 * 60 * 1000;
  const tone = mismatch || shown.length || stale ? "warn" : "ok";
  const count = fundCount ? ` · ${fundCount} funds` : "";
  const label = `${quarterName(period)} · filed by ${shortDate(filed) || "a date that is not available"}${count}${stale ? ` · data checked ${shortDate(checkedAt)}` : ""}`;
  const next = nextRun(new Date());
  const nextLabel = next.toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
  return (
    <span className="status-pill-wrap" ref={wrap}>
      <button type="button" className={`status-pill ${tone}`} data-testid="status-pill" aria-expanded={open} onClick={() => (open ? close() : setOpen(true))}>
        <span className={`status-dot ${tone}`} aria-hidden="true" />
        {label}
      </button>
      {open && (
        <span className="status-popover" role="dialog" data-testid="status-popover" aria-label="About this data">
          <span>{SNAPSHOT_LINE}</span>
          <span>{FLOW_RULE}</span>
          <span>As of {period}. Latest filing {filed || "not available"}. Checked {longDate(checkedAt)}. Next scheduled {nextLabel}.</span>
          <span>{check ? `${check.rowMatch} filings match their row count. ${check.rowMismatch} do not. ${check.valueMatch} match a stored cover total. ${check.valueMismatch} do not match. ${check.valueNotReported} do not have a stored cover total.` : "Row check is not available."}</span>
          {shown.length ? <span>{shown.map((n) => `${n.name} (${n.periods.join(", ")})`).join("; ")} report a median implied price under $1. Dollar figures for those funds are blank. The filings were not rescaled.</span> : <span>No stored filing has a median implied price under $1.</span>}
          <a href="#/sources">About the data</a>
          <button type="button" onClick={close}>Close</button>
        </span>
      )}
    </span>
  );
}
