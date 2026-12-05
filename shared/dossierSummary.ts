// Deterministic "what changed" sentences for one Dossier. No model, no intent words.
// A sentence whose inputs are missing is omitted. Each sentence names the numbers it used.

export const BANNED_SUMMARY_WORDS = ["bullish", "bearish", "conviction", "believes", "bet", "signal"] as const;

export type SummarySentence = { text: string; evidence: Record<string, string | number> };

export type SummaryInput = {
  fund: string;
  quarter: string;
  positions?: number;
  value?: number;
  positionsBefore?: number;
  valueBefore?: number;
  opened?: number;
  exited?: number;
  largestBuy?: { name: string; flow: number };
  largestSale?: { name: string; flow: number };
  top10?: number;
  top10Before?: number;
  largestPosition?: { name: string; weight: number };
  turnoverPct?: number;
  sectorShift?: { sector: string; flow: number };
  sectorCoverage?: number;
  outlier?: { name: string; weight: number };
};

const money = (n: number) => {
  const sign = n > 0 ? "+" : n < 0 ? "\u2212" : "";
  const a = Math.abs(n);
  const body = a >= 1e9 ? `$${(a / 1e9).toFixed(1)}B` : a >= 1e6 ? `$${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `$${(a / 1e3).toFixed(0)}K` : `$${Math.round(a)}`;
  return `${sign}${body}`;
};

export function dossierSummary(input: SummaryInput): SummarySentence[] {
  const out: SummarySentence[] = [];
  if (input.fund && input.quarter && input.positions != null && input.value != null && input.positionsBefore != null && input.valueBefore != null) {
    out.push({
      text: `In ${input.quarter}, ${input.fund} reported ${input.positions} stock positions worth ${money(input.value)} (previous quarter: ${input.positionsBefore} positions, ${money(input.valueBefore)}; the change includes price movement).`,
      evidence: { positions: input.positions, value: input.value, positionsBefore: input.positionsBefore, valueBefore: input.valueBefore },
    });
  }
  if (input.opened != null && input.exited != null && input.largestBuy && input.largestSale) {
    out.push({
      text: `It opened ${input.opened} new positions and sold out of ${input.exited}. The largest estimated purchase was ${input.largestBuy.name} (${money(input.largestBuy.flow)}); the largest estimated sale was ${input.largestSale.name} (${money(input.largestSale.flow)}).`,
      evidence: { opened: input.opened, exited: input.exited, buy: input.largestBuy.flow, sale: input.largestSale.flow },
    });
  }
  if (input.top10 != null && input.top10Before != null && input.largestPosition) {
    out.push({
      text: `The top 10 holdings were ${input.top10.toFixed(1)}% of the share book (previous quarter: ${input.top10Before.toFixed(1)}%). The largest position, ${input.largestPosition.name}, was ${input.largestPosition.weight.toFixed(1)}%.`,
      evidence: { top10: input.top10, top10Before: input.top10Before, weight: input.largestPosition.weight },
    });
  }
  if (input.turnoverPct != null && Number.isFinite(input.turnoverPct)) {
    out.push({
      text: `Estimated one-way turnover was ${input.turnoverPct.toFixed(1)}%.`,
      evidence: { turnoverPct: input.turnoverPct },
    });
  }
  if (input.sectorShift && (input.sectorCoverage ?? 0) >= 60) {
    const dir = input.sectorShift.flow >= 0 ? "buying" : "selling";
    out.push({
      text: `The biggest sector shift was ${input.sectorShift.sector}: net ${dir} of ${money(input.sectorShift.flow)}.`,
      evidence: { sector: input.sectorShift.sector, flow: input.sectorShift.flow, coverage: input.sectorCoverage ?? 0 },
    });
  }
  if (input.outlier) {
    out.push({
      text: `${input.outlier.name} is now ${input.outlier.weight.toFixed(1)}% of the book.`,
      evidence: { name: input.outlier.name, weight: input.outlier.weight },
    });
  }
  return out;
}

export function summaryHasBannedWord(sentences: SummarySentence[]): string | undefined {
  const blob = sentences.map((s) => s.text).join(" ").toLowerCase();
  return BANNED_SUMMARY_WORDS.find((w) => new RegExp(`\\b${w}\\b`).test(blob));
}
