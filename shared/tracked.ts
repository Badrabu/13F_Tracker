import { z } from "zod";
export const MAX_TRACKED = 120; // same as FOLLOW_CAP

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const trackedEntrySchema = z.object({
  cik: z.string().regex(/^\d{10}$/),
  id: z.string().regex(/^cik-\d{10}$/),
  name: z.string().min(1).max(130),
  addedAt: day,
  source: z.string().max(80),
}).strict().refine((e) => e.id === `cik-${e.cik}`, "id must be cik-<cik>");
export type TrackedEntry = z.infer<typeof trackedEntrySchema>;

export const trackedFileSchema = z.object({
  schemaVersion: z.literal(1),
  filers: z.array(trackedEntrySchema).max(MAX_TRACKED),
}).strict().refine((f) => new Set(f.filers.map((x) => x.cik)).size === f.filers.length, "duplicate cik");

/** data/requests/*.json, e.g. {"ciks":["0001541617"],"requestedAt":"2026-12-06"} */
export const requestsFileSchema = z.object({
  ciks: z.array(z.string().regex(/^\d{1,10}$/)).min(1).max(MAX_TRACKED),
  requestedAt: day,
}).strict();

export const statusEntrySchema = z.object({
  cik: z.string().regex(/^\d{10}$/),
  state: z.enum(["ready", "failed", "insufficient"]),
  reason: z.string().max(400),
  since: day,
  quarters: z.number().int().min(0).max(8),
  unit: z.enum(["dollars", "thousands", "unverified", "n/a"]),
}).strict();
export type StatusEntry = z.infer<typeof statusEntrySchema>;
export const statusFileSchema = z.object({ schemaVersion: z.literal(1), filers: z.array(statusEntrySchema) }).strict();

/** What the browser reads from /api/tracked. */
export type TrackedView = { id: string; cik: string; name: string; state: "ready" | "scheduled" | "failed" | "insufficient"; reason: string };
