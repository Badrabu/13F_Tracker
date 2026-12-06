export const padCik = (cik: string | number) => String(Number(cik)).padStart(10, "0");
export const trackedId = (cik: string | number) => `cik-${padCik(cik)}`;
export const isCikId = (id: string) => /^cik-\d{10}$/.test(id);
