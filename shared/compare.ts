// Compare two share books. Weights are percentages of each fund's own share book (they sum to 100).
// Overlap is Σ min(weight A, weight B) over shared CUSIPs. Identical books overlap 100; disjoint books overlap 0.

export type BookPosition = { cusip: string; name: string; weight: number; action?: string };
export type SectorWeight = { id: string; name: string; weight: number };

export type OverlapResult = {
  overlapPct: number;
  shared: number;
  jaccard: number;
  onlyA: BookPosition[];
  onlyB: BookPosition[];
  sharedRows: { cusip: string; name: string; weightA: number; weightB: number; difference: number; actionA?: string; actionB?: string }[];
};

export function portfolioOverlap(a: BookPosition[], b: BookPosition[]): OverlapResult {
  const mb = new Map(b.map((x) => [x.cusip, x]));
  const ma = new Map(a.map((x) => [x.cusip, x]));
  let overlap = 0;
  const sharedRows: OverlapResult["sharedRows"] = [];
  for (const x of a) {
    const y = mb.get(x.cusip);
    if (!y) continue;
    overlap += Math.min(x.weight, y.weight);
    sharedRows.push({
      cusip: x.cusip, name: x.name || y.name, weightA: x.weight, weightB: y.weight,
      difference: x.weight - y.weight, actionA: x.action, actionB: y.action,
    });
  }
  sharedRows.sort((p, q) => Math.max(q.weightA, q.weightB) - Math.max(p.weightA, p.weightB));
  const setA = new Set(a.map((x) => x.cusip));
  const setB = new Set(b.map((x) => x.cusip));
  const inter = [...setA].filter((c) => setB.has(c)).length;
  const union = new Set([...setA, ...setB]).size;
  return {
    overlapPct: overlap,
    shared: inter,
    jaccard: union ? inter / union : 0,
    onlyA: a.filter((x) => !setB.has(x.cusip)),
    onlyB: b.filter((x) => !ma.has(x.cusip)),
    sharedRows,
  };
}

export function sectorGaps(a: SectorWeight[], b: SectorWeight[]): { id: string; name: string; weightA: number; weightB: number; gap: number }[] {
  const ids = new Set([...a.map((s) => s.id), ...b.map((s) => s.id)]);
  const ma = new Map(a.map((s) => [s.id, s]));
  const mb = new Map(b.map((s) => [s.id, s]));
  return [...ids].map((id) => {
    const x = ma.get(id), y = mb.get(id);
    const weightA = x?.weight ?? 0, weightB = y?.weight ?? 0;
    return { id, name: x?.name || y?.name || id, weightA, weightB, gap: weightA - weightB };
  }).sort((p, q) => Math.abs(q.gap) - Math.abs(p.gap));
}
