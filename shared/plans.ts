/** What each plan shows people. Keep the prices in step with the Stripe prices you create. */
export const PRICES = {
  month: { amount: "$10", per: "month" },
  year: { amount: "$79", per: "year", note: "about a third less than paying monthly" },
} as const;

/** "soon" features are listed so people know where the product is going. Flip to "live" when they ship. */
export const PLUS_FEATURES: { text: string; status: "live" | "soon" }[] = [
  { text: "Alerts when the funds you follow file", status: "soon" },
  { text: "Your indexes and portfolio saved to your account, on any device", status: "soon" },
  { text: "Import a portfolio from a broker CSV", status: "soon" },
  { text: "A weekly plain-English brief of what changed", status: "soon" },
  { text: "History beyond two quarters and CSV export", status: "soon" },
];
