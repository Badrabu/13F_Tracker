// EDGAR lookup for "Add investor". SEC calls go through shared/secFetch (redirect: "manual").
import { SEC_UNAVAILABLE, SEARCH_TOO_LONG, noMatch, not13f, cikMissing } from "@shared/copy";
import { parseCik, resolveLocal, type Candidate } from "@shared/filerResolve";
import { SecError, secFetch } from "@shared/secFetch";

export type SecMatch = { cik: string; entity: string; latest13F: { period: string; filed: string; form: string } | null };
export type SecSearchBody = { query: string; kind: "cik" | "text"; results: Candidate[]; notes: string[] };

const hosts = new Set(["efts.sec.gov", "data.sec.gov", "www.sec.gov"]);
async function secJson(url: string): Promise<any> {
  const u = new URL(url);
  if (u.protocol !== "https:" || !hosts.has(u.hostname)) throw new SecError("upstream", "Unsupported source host");
  const r = await secFetch(url);
  return r.json();
}

function asMatch(c: Candidate): SecMatch {
  return {
    cik: String(Number(c.cik)),
    entity: c.name,
    latest13F: c.latest13F?.filed ? { period: c.latest13F.period || "", filed: c.latest13F.filed, form: "13F-HR" } : null,
  };
}

async function describe(cik: string): Promise<Candidate | "missing" | "not13f"> {
  try {
    const s = await secJson(`https://data.sec.gov/submissions/CIK${cik}.json`);
    const recent = s?.filings?.recent || {};
    let latest: Candidate["latest13F"];
    (recent.form || []).forEach((f: string, i: number) => {
      if (/^13F-HR(\/A)?$/.test(f) && (!latest || recent.filingDate[i] > latest.filed)) latest = { form: f, period: recent.reportDate[i], filed: recent.filingDate[i] } as Candidate["latest13F"];
    });
    if (!latest) return "not13f";
    return { cik, name: String(s.name || `CIK ${cik}`), matchedOn: "cik", state: "ok", latest13F: latest };
  } catch (e) {
    if (e instanceof SecError && e.code === "not_found") return "missing";
    throw e;
  }
}

const cache = new Map<string, { at: number; value: SecSearchBody }>();

export async function searchFilers(raw: string): Promise<SecSearchBody> {
  const q = raw.trim().replace(/\s+/g, " ");
  if (q.length > 120) return { query: q, kind: "text", results: [], notes: [SEARCH_TOO_LONG] };
  const cik = parseCik(q);
  const key = (cik || q).toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 6 * 3600e3) return hit.value;
  const notes: string[] = [];
  let results = resolveLocal(q);
  if (cik && !results.some((r) => r.latest13F)) {
    const checked = await describe(cik);
    if (checked === "missing") notes.push(cikMissing(cik));
    else if (checked === "not13f") notes.push(not13f(`CIK ${cik}`, cik));
    else results = [checked, ...results.filter((r) => r.cik !== checked.cik)];
  } else if (!cik && results.length < 3 && q.length >= 2) {
    try {
      const res = await secJson(`https://efts.sec.gov/LATEST/search-index?keysTyped=${encodeURIComponent(q)}`);
      const hits = (res?.hits?.hits || []).slice(0, 5);
      for (const h of hits) {
        const id = String(h._id || "").replace(/\D/g, "").padStart(10, "0");
        if (!/^\d{10}$/.test(id) || results.some((r) => r.cik === id)) continue;
        const checked = await describe(id);
        if (checked !== "missing" && checked !== "not13f") results.push({ ...checked, matchedOn: "edgar" });
      }
    } catch (e) {
      if (results.length === 0) throw e;
      notes.push(SEC_UNAVAILABLE);
    }
  }
  if (!results.length && !notes.length) notes.push(noMatch(q));
  const body: SecSearchBody = { query: q, kind: cik ? "cik" : "text", results: results.slice(0, 8), notes };
  if (cache.size > 300) cache.clear();
  cache.set(key, { at: Date.now(), value: body });
  return body;
}

/** Older callers expect { results: SecMatch[] }. */
export async function searchSec(raw: string): Promise<SecMatch[]> {
  const body = await searchFilers(raw);
  return body.results.filter((r) => r.state === "ok").map(asMatch);
}

export function secSearchError(e: unknown): { status: number; body: { error: { code: string; message: string } } } {
  const message = e instanceof SecError ? SEC_UNAVAILABLE : SEC_UNAVAILABLE;
  return { status: 503, body: { error: { code: "sec_unavailable", message } } };
}
