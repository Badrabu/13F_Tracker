// Hash routes keep views bookmarkable on static hosting (the preview and pplx.app serve one index.html).
// #/changes  #/cross-investor  #/options  #/watchlist  #/sources  #/preferences  #/filers/:id
export const VIEW_SLUGS: Record<string, string> = {
  Changes: "changes",
  "Cross-investor": "cross-investor",
  Options: "options",
  Watchlist: "watchlist",
  Sources: "sources",
  Preferences: "preferences",
};
const safeDecode = (s: string) => { try { return decodeURIComponent(s); } catch { return s; } };
export function parseRoute(hash: string): { view: string; filer?: string } {
  const parts = hash.replace(/^#\/?/, "").split("?")[0].split("/").filter(Boolean).map(safeDecode);
  if (parts[0] === "filers" && parts[1]) return { view: "Changes", filer: parts[1] };
  const view = Object.keys(VIEW_SLUGS).find((v) => VIEW_SLUGS[v] === parts[0]);
  return { view: view || "Changes" };
}
export const routeHash = (view: string, filer?: string) =>
  view === "Changes" && filer && filer !== "all" ? `#/filers/${encodeURIComponent(filer)}` : `#/${VIEW_SLUGS[view] || "changes"}`;
