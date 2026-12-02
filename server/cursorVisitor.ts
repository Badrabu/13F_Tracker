// Cursor private/team hosting signs the viewer. A verified, non-simulated identity
// keys that person's workspace. Simulated local viewers and unsigned requests
// return undefined so the Perplexity X-Visitor-Id gate and loopback QA stay in force.
import type { Request } from "express";
import { getIdentity } from "../cursor/identity";
import { resolveVisitor } from "./identity";

const SAFE = /^[^\x00-\x1f\x7f]{1,200}$/;

export function cursorVisitorKey(identity: { verified: boolean; simulated?: boolean; sub?: string }): string | undefined {
  if (!identity.verified || identity.simulated) return undefined;
  if (!identity.sub || !SAFE.test(identity.sub)) {
    throw Object.assign(new Error("Invalid workspace identity."), { status: 400 });
  }
  return `cursor:${identity.sub}`;
}

export async function requestVisitor(req: Request): Promise<string> {
  const key = cursorVisitorKey(await getIdentity(req));
  if (key) return key;
  return resolveVisitor({
    header: req.get("X-Visitor-Id"),
    remoteAddress: req.socket.remoteAddress,
    hostname: req.hostname,
  });
}
