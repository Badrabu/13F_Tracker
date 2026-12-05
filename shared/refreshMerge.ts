// Idempotent filing-set writes. observed_at moves only when the documents change.
import type { FilingDoc, FilingSet, Holding } from "./schema";

const byText = (a: string, b: string) => a.localeCompare(b);

function sortHoldings(rows: Holding[]): Holding[] {
  return [...rows].sort((a, b) => byText(a.cusip, b.cusip) || byText(a.class, b.class) || byText(a.option, b.option) || byText(a.name, b.name));
}

function sortDoc(doc: FilingDoc): FilingDoc {
  return {
    ...doc,
    rows: sortHoldings(doc.rows),
    optionRows: doc.optionRows ? sortHoldings(doc.optionRows) : doc.optionRows,
  };
}

/** Stable key order for a byte-identical second write. */
export function stableFilingSet(set: FilingSet): FilingSet {
  const docs = [...set.docs].map(sortDoc).sort((a, b) => byText(a.filed, b.filed) || byText(a.accession, b.accession));
  return { id: set.id, cik: set.cik, name: set.name, observed_at: set.observed_at, docs };
}

function body(set: FilingSet): string {
  const stable = stableFilingSet(set);
  return JSON.stringify({ ...stable, observed_at: "" });
}

/** Keep the previous observed_at when the documents are unchanged. */
export function mergeObserved(previous: FilingSet | null, next: FilingSet, now: string): FilingSet {
  const stable = stableFilingSet(next);
  if (!previous) return { ...stable, observed_at: now };
  return { ...stable, observed_at: body(previous) === body(stable) ? previous.observed_at : now };
}
