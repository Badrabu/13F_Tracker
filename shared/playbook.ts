/** Style tags computed from a fund's own numbers. They describe the portfolio, never the person. */
export type Playbook = { id: "concentrated" | "rotator" | "patient"; label: string; why: string };
export type PlaybookInput = { turnover: number; positions: number };

/** turnover is a fraction (0.95 = 95% one-way). Most distinctive tag first. */
export function playbooks({ turnover, positions }: PlaybookInput): Playbook[] {
  const out: Playbook[] = [];
  if (positions > 0 && positions <= 10) out.push({ id: "concentrated", label: "Concentrated", why: `Only ${positions} reported positions` });
  if (turnover >= 0.4) out.push({ id: "rotator", label: "Rotator", why: `${Math.round(turnover * 100)}% of the book turned over this quarter` });
  if (turnover <= 0.05 && positions > 10) out.push({ id: "patient", label: "Patient", why: `Only ${(turnover * 100).toFixed(1)}% of the book turned over this quarter` });
  return out;
}
