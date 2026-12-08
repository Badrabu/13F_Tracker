/** Small scale helpers shared by the SVG charts (no chart library needed). */
export const niceStep = (span: number, target = 3): number => {
  const raw = span / target || 1;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / p;
  return (f < 1.5 ? 1 : f < 3.5 ? 2 : f < 7.5 ? 5 : 10) * p;
};
export const ticksTo = (max: number, target = 3): number[] => {
  const s = niceStep(max, target), out: number[] = [];
  for (let v = s; v <= max * 1.0001; v += s) out.push(v);
  return out;
};
/** Signed log: keeps small values visible next to huge ones without hiding the sign. */
export const symlog = (x: number, c: number): number => Math.sign(x) * Math.log1p(Math.abs(x) / c);
export const quantile = (xs: number[], q: number): number => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
};
/** Push labels apart so none overlap, keeping their order. Returns positions in the input order. */
export function spread(pos: number[], gap: number, lo: number, hi: number): number[] {
  const idx = pos.map((_, i) => i).sort((a, b) => pos[a]! - pos[b]!);
  const y = idx.map((i) => pos[i]!);
  for (let i = 0; i < y.length; i++) y[i] = Math.max(i ? y[i - 1]! + gap : lo, y[i]!);
  if (y.length && y[y.length - 1]! > hi) {
    y[y.length - 1] = hi;
    for (let i = y.length - 2; i >= 0; i--) y[i] = Math.min(y[i]!, y[i + 1]! - gap);
  }
  const out = new Array<number>(pos.length);
  idx.forEach((orig, k) => { out[orig] = y[k]!; });
  return out;
}
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
