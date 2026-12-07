import type { FilingDoc, FilingSet } from "./schema";

export type FilingTally = {
  match: number; mismatch: number; rowMatch: number; rowMismatch: number;
  valueMatch: number; valueMismatch: number; valueNotReported: number;
};
export type ValueMismatch = { investorId: string; period: string; accession: string; reported: number; derived: number };

const empty = (): FilingTally => ({ match: 0, mismatch: 0, rowMatch: 0, rowMismatch: 0, valueMatch: 0, valueMismatch: 0, valueNotReported: 0 });

/** Cover total and the sum of reported row values, both in the filing's own units. Within 0.5% is a match. */
export function coverStatus(reported: number | undefined, derived: number): "match" | "mismatch" | "not_reported" {
  if (reported === undefined || !(reported > 0)) return "not_reported";
  return Math.abs(derived - reported) / reported <= 0.005 ? "match" : "mismatch";
}

export function derivedCover(doc: FilingDoc): number {
  const p = doc.parsedValue;
  if (p) return p.shares + p.options + p.other;
  const rows = [...(doc.rows || []), ...(doc.optionRows || [])];
  return rows.reduce((n, r) => n + (Number.isFinite(r.value) ? r.value : 0), 0);
}

/** One definition for data/meta.json and the home filing check. */
export function tallyFilings(sets: Pick<FilingSet, "id" | "docs">[]): { check: FilingTally; valueMismatches: ValueMismatch[] } {
  const check = empty();
  const valueMismatches: ValueMismatch[] = [];
  for (const set of sets) {
    for (const doc of set.docs) {
      const rowOk = !doc.error && doc.reportedCount === doc.parsedCount && doc.parsedCount > 0;
      if (rowOk) { check.match++; check.rowMatch++; }
      else { check.mismatch++; check.rowMismatch++; }
      const derived = derivedCover(doc);
      const status = coverStatus(doc.reportedValueTotal, derived);
      if (status === "match") check.valueMatch++;
      else if (status === "mismatch") {
        check.valueMismatch++;
        valueMismatches.push({ investorId: set.id, period: doc.period, accession: doc.accession, reported: doc.reportedValueTotal || 0, derived });
      } else check.valueNotReported++;
    }
  }
  valueMismatches.sort((a, b) => a.accession.localeCompare(b.accession));
  return { check, valueMismatches };
}
