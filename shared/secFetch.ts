// One SEC fetch for Node and the Worker. Redirects are manual on both.
// Workers reject the error redirect mode unless a compatibility flag is on, and that flag is not used here.
const UA = "FilingWatch research contact badrdeen.mail@gmail.com";
export class SecError extends Error {
  constructor(public code: "redirect" | "rate_limited" | "upstream" | "timeout" | "not_found", msg: string, public status?: number) {
    super(msg);
  }
}
let last = 0;
const GAP = 140;
export async function secFetch(url: string, init: RequestInit = {}, tries = 3): Promise<Response> {
  for (let i = 0; i < tries; i++) {
    const wait = last + GAP - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    try {
      const r = await fetch(url, {
        ...init,
        redirect: "manual",
        headers: { "User-Agent": UA, Accept: "application/json, text/html;q=.8", ...init.headers },
        signal: AbortSignal.timeout(8000),
      });
      if (r.status >= 300 && r.status < 400) throw new SecError("redirect", `SEC redirected ${url}`, r.status);
      if (r.status === 404) throw new SecError("not_found", "SEC has no record for that request", 404);
      if (r.status === 429 || r.status >= 500) {
        if (i < tries - 1) { await new Promise((x) => setTimeout(x, [500, 1500, 4000][i])); continue; }
        throw new SecError(r.status === 429 ? "rate_limited" : "upstream", `SEC answered ${r.status}`, r.status);
      }
      return r;
    } catch (e) {
      if (e instanceof SecError) throw e;
      if (i === tries - 1) throw new SecError((e as Error).name === "TimeoutError" ? "timeout" : "upstream", (e as Error).message);
    }
  }
  throw new SecError("upstream", "unreachable");
}
