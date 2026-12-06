// Add-investor sentences. Kept verbatim so a failed lookup never shows an HTTP code or a fetch stack.
export const SEC_UNAVAILABLE = "We couldn't reach SEC EDGAR just now. Try again in a minute, or paste the CIK.";
export const SEARCH_TOO_FAST = "Searching too quickly. Pause a moment and try again.";
export const SEARCH_TOO_LONG = "That search is too long. Use up to 120 characters.";
export const QUEUED = "Queued for next data refresh";
export const SCHEDULED = "Scheduled. The next data refresh will load it.";
export const QUEUED_HELP = "Its filings aren't in the site yet. Open Watchlist, Pending funds to load it.";
export const FAIL_LOAD = "This fund could not be loaded. The reason is on the Watchlist.";
export const noMatch = (q: string) => `No 13F filer matches "${q}". Try the fund's legal name or paste its SEC CIK.`;
export const not13f = (name: string, cik: string) => `${name} (CIK ${cik}) hasn't filed a 13F-HR, so there is nothing to follow yet.`;
export const cikMissing = (cik: string) => `SEC has no filer with CIK ${cik}. Check the number.`;
export const overCap = (cap: number) => `You can follow up to ${cap} filers and you're at the limit. Remove one to add another.`;
