// Workspace identity. Filing Watch has no accounts: each workspace is keyed by the X-Visitor-Id
// header, which the Perplexity preview/publish gate injects for the signed-in viewer.
// That header is only trustworthy behind the gate. Set FILING_WATCH_IDENTITY=direct when this
// Express server is reachable without the gate: visitor headers are then refused, and only
// loopback requests from this machine (local QA) are served. See README "Workspace identity".
export type IdentityMode = "gate" | "direct";
export const identityMode = (): IdentityMode => (process.env.FILING_WATCH_IDENTITY === "direct" ? "direct" : "gate");
export const LOCAL_VISITOR = "local-qa";
const LOOPBACK = new Set(["127.0.0.1", "::1", "::ffff:127.0.0.1"]);
const VALID = /^[^\x00-\x1f\x7f]{1,200}$/; // no control characters; longer ids are refused rather than truncated
export type IdentityInput = { header?: string | null; remoteAddress?: string | null; hostname?: string | null };
const fail = (status: number, message: string) => Object.assign(new Error(message), { status });
export function resolveVisitor({ header, remoteAddress, hostname }: IdentityInput, mode: IdentityMode = identityMode()): string {
  // Loopback means the TCP peer is this machine; the Host header alone is client-controlled.
  const local = !!remoteAddress && LOOPBACK.has(remoteAddress) && (hostname === "127.0.0.1" || hostname === "localhost");
  if (mode === "direct") {
    if (header) throw fail(401, "Visitor headers are not accepted on a directly exposed server.");
    if (local) return LOCAL_VISITOR;
    throw fail(401, "This server only serves requests through the private preview.");
  }
  if (header) {
    if (!VALID.test(header)) throw fail(400, "Invalid workspace identity.");
    return header;
  }
  if (local) return LOCAL_VISITOR;
  throw fail(400, "Browser workspace identity unavailable. Open this app in its private preview.");
}
