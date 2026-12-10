// The tracked-fund list. Identity (id, CIK, SEC name) comes from the stored filing
// files. `style` is a short editorial label and can be changed without touching dollars.

export type RegistryFund = { id: string; cik: string; name: string; style: string };
export type RegistryFile = { asOf: string; note: string; funds: RegistryFund[] };

/** Funds in `reg` that do not have a stored filing for `period`. */
export function registryGaps(reg: RegistryFile, period: string, hasQuarter: (id: string) => boolean): string[] {
  return reg.funds.filter((fund) => !hasQuarter(fund.id)).map((fund) => fund.id);
}
