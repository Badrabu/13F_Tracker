// Workspace identity rules (server/identity.ts) and error-message hygiene. Usage: npx tsx script/verify-auth.ts
import assert from "node:assert/strict";
import { resolveVisitor, LOCAL_VISITOR } from "../server/identity";
import { cursorVisitorKey } from "../server/cursorVisitor";

const status = (fn: () => unknown) => { try { fn(); } catch (e: any) { return e.status; } return 0; };
const remote = { remoteAddress: "203.0.113.9", hostname: "f13watch.pplx.app" };
const loop = { remoteAddress: "127.0.0.1", hostname: "127.0.0.1" };

// Gate mode (default): the Perplexity gate supplies X-Visitor-Id
assert.equal(resolveVisitor({ ...remote, header: "visitor-abc_123" }, "gate"), "visitor-abc_123");
assert.equal(status(() => resolveVisitor({ ...remote }, "gate")), 400, "missing header from a remote peer is refused");
assert.equal(status(() => resolveVisitor({ ...remote, header: "x".repeat(201) }, "gate")), 400, "over-long ids are refused, not truncated");
assert.equal(resolveVisitor({ ...remote, header: "a b" }, "gate"), "a b", "spaces allowed (gate format is not ours to constrain)");
assert.equal(status(() => resolveVisitor({ ...remote, header: "a\u007fb" }, "gate")), 400, "DEL refused");
assert.equal(status(() => resolveVisitor({ ...remote, header: "a\nb" }, "gate")), 400, "control chars refused");
// Spoofed Host: a remote peer claiming Host: localhost no longer gets the shared local workspace
assert.equal(status(() => resolveVisitor({ remoteAddress: "203.0.113.9", hostname: "localhost" }, "gate")), 400);
// Loopback peer AND local Host -> local QA workspace
assert.equal(resolveVisitor({ ...loop }, "gate"), LOCAL_VISITOR);
assert.equal(resolveVisitor({ remoteAddress: "::ffff:127.0.0.1", hostname: "localhost" }, "gate"), LOCAL_VISITOR);
assert.equal(status(() => resolveVisitor({ remoteAddress: "127.0.0.1", hostname: "evil.test" }, "gate")), 400);

// Direct mode: server reachable without the gate -> visitor headers are untrusted and refused
assert.equal(status(() => resolveVisitor({ ...remote, header: "visitor-abc" }, "direct")), 401);
assert.equal(status(() => resolveVisitor({ ...remote }, "direct")), 401);
assert.equal(status(() => resolveVisitor({ ...loop, header: "visitor-abc" }, "direct")), 401);
assert.equal(resolveVisitor({ ...loop }, "direct"), LOCAL_VISITOR);

// Env switch
process.env.FILING_WATCH_IDENTITY = "direct";
assert.equal(status(() => resolveVisitor({ ...remote, header: "v" })), 401);
delete process.env.FILING_WATCH_IDENTITY;
assert.equal(resolveVisitor({ ...remote, header: "v" }), "v");

// Cursor hosting: only a verified, non-simulated viewer becomes a workspace key.
assert.equal(cursorVisitorKey({ verified: false }), undefined, "unsigned request keeps the existing visitor rules");
assert.equal(cursorVisitorKey({ verified: true, simulated: true, sub: "user:dev" }), undefined, "simulated local viewer is not a workspace key");
assert.equal(cursorVisitorKey({ verified: true, simulated: false, sub: "user:42" }), "cursor:user:42");
assert.equal(status(() => cursorVisitorKey({ verified: true, simulated: false, sub: "a\nb" })), 400, "control characters in a signed id are refused");
assert.equal(status(() => cursorVisitorKey({ verified: true, simulated: false, sub: "" })), 400, "empty signed id is refused");

console.log("verify-auth: PASS (gate header, validation, spoofed Host, loopback QA, direct mode refuses headers, env switch, cursor viewer key)");
