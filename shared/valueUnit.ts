export type Unit = "dollars" | "thousands" | "unverified";
type R = { cusip: string; value: number; shares: number };

function weightedMedian(items: { x: number; w: number }[]): number | null {
  const s = items.filter((i) => Number.isFinite(i.x) && i.w > 0).sort((a, b) => a.x - b.x);
  if (!s.length) return null;
  const total = s.reduce((n, i) => n + i.w, 0);
  let run = 0;
  for (const i of s) { run += i.w; if (run >= total / 2) return i.x; }
  return s[s.length - 1]!.x;
}
/** Value-weighted median of value/shares. Stocks trade at $1-$5,000, so whole dollars give >= 3 and thousands give < 0.6. Between is unverified. */
export function selfUnit(rows: R[]): Unit {
  const ok = rows.filter((r) => r.shares > 0 && r.value > 0);
  if (ok.length < 5) return "unverified";
  const m = weightedMedian(ok.map((r) => ({ x: r.value / r.shares, w: r.value })));
  return m === null ? "unverified" : m >= 3 ? "dollars" : m <= 0.6 ? "thousands" : "unverified";
}
/** Compare with the median dollar price per CUSIP across the funds already stored. Needs >= 10 shared CUSIPs. */
export function peerUnit(rows: R[], peerPrice: Map<string, number>): { unit: Unit; ratio?: number; shared: number } {
  const ratios: number[] = [];
  for (const r of rows) {
    const p = peerPrice.get(r.cusip);
    if (p && r.shares > 0 && r.value > 0) ratios.push(p / (r.value / r.shares));
  }
  if (ratios.length < 10) return { unit: "unverified", shared: ratios.length };
  ratios.sort((a, b) => a - b);
  const med = ratios[Math.floor(ratios.length / 2)]!;
  if (Math.abs(med - 1) <= 0.02) return { unit: "dollars", ratio: med, shared: ratios.length };
  if (Math.abs(med - 1000) <= 20) return { unit: "thousands", ratio: med, shared: ratios.length };
  return { unit: "unverified", ratio: med, shared: ratios.length };
}
/** Both methods must agree when both are available. One clear method is enough. Otherwise reject. */
export function decideUnit(self: Unit, peer: Unit): Unit {
  if (self !== "unverified" && peer !== "unverified") return self === peer ? self : "unverified";
  return peer !== "unverified" ? peer : self;
}

export type Doc = { accession: string; rows: R[]; period?: string };
type PeerSource = Map<string, number> | ((doc: Doc) => Map<string, number>);
const peersFor = (peer: PeerSource, doc: Doc) => (typeof peer === "function" ? peer(doc) : peer);
/** Pool all quarters of one filer. A filer does not switch units between quarters without saying so;
 *  if any single quarter resolves the other way, reject (unverified).
 *  Pass a function when each quarter must be priced against that quarter only. */
export function filerUnit(docs: Doc[], peerPrice: PeerSource): { unit: Unit; perDoc: Record<string, Unit>; reason: string } {
  const perDoc: Record<string, Unit> = {};
  const ratios: number[] = [];
  for (const d of docs) {
    const map = peersFor(peerPrice, d);
    perDoc[d.accession] = decideUnit(selfUnit(d.rows), peerUnitLoose(d.rows, map).unit);
    for (const r of d.rows) {
      const p = map.get(r.cusip);
      if (p && r.shares > 0 && r.value > 0) ratios.push(p / (r.value / r.shares));
    }
  }
  const pooled = docs.flatMap((d) => d.rows);
  const self = selfUnit(pooled);
  const peer = ratioUnit(ratios);
  const unit = decideUnit(self, peer);
  const seen = new Set(Object.values(perDoc).filter((u) => u !== "unverified"));
  if (seen.size > 1) return { unit: "unverified", perDoc, reason: "Quarters disagree on the value unit." };
  if (unit === "unverified") return { unit, perDoc, reason: `Pooled check inconclusive (self=${self}, peer=${peer}).` };
  return { unit, perDoc, reason: `Pooled ${pooled.length} rows; self=${self}, peer=${peer}.` };
}
function ratioUnit(ratios: number[]): Unit {
  if (ratios.length >= 10) {
    const s = [...ratios].sort((a, b) => a - b);
    const med = s[Math.floor(s.length / 2)]!;
    if (Math.abs(med - 1) <= 0.02) return "dollars";
    if (Math.abs(med - 1000) <= 20) return "thousands";
    return "unverified";
  }
  if (ratios.length < 3) return "unverified";
  if (ratios.every((x) => Math.abs(x - 1) <= 0.02)) return "dollars";
  if (ratios.every((x) => Math.abs(x - 1000) <= 20)) return "thousands";
  return "unverified";
}
/** Like peerUnit but accepts >= 3 shared CUSIPs when EVERY ratio is within 2% of 1 (dollars) or of 1000 (thousands). */
export function peerUnitLoose(rows: R[], peerPrice: Map<string, number>): { unit: Unit; shared: number } {
  const ratios: number[] = [];
  for (const r of rows) { const p = peerPrice.get(r.cusip); if (p && r.shares > 0 && r.value > 0) ratios.push(p / (r.value / r.shares)); }
  if (ratios.length >= 10) return peerUnit(rows, peerPrice);
  if (ratios.length < 3) return { unit: "unverified", shared: ratios.length };
  if (ratios.every((x) => Math.abs(x - 1) <= 0.02)) return { unit: "dollars", shared: ratios.length };
  if (ratios.every((x) => Math.abs(x - 1000) <= 20)) return { unit: "thousands", shared: ratios.length };
  return { unit: "unverified", shared: ratios.length };
}
