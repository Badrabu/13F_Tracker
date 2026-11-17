import { sqliteTable, text } from "drizzle-orm/sqlite-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const workspaces = sqliteTable("workspaces", {
  visitor: text("visitor").primaryKey(),
  payload: text("payload").notNull(),
});
export const insertWorkspaceSchema = createInsertSchema(workspaces);
export type InsertWorkspace = z.infer<typeof insertWorkspaceSchema>;
export type Workspace = typeof workspaces.$inferSelect;
export const investorSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().trim().min(2).max(100),
  firm: z.string().trim().min(2).max(130),
  category: z.enum(["13F", "Congress", "Commentary"]),
  url: z.string().url().refine(s => s.startsWith("https://"), "Use an HTTPS source URL"),
  priority: z.boolean(), paused: z.boolean(), muted: z.boolean(), removed: z.boolean(),
});
export type Investor = z.infer<typeof investorSchema>;
export const settingsSchema = z.object({
  minChange: z.number().min(0).max(10000),
  minWeight: z.number().min(0).max(100),
  includeNew: z.boolean(), includeExits: z.boolean(),
});
export type Settings = z.infer<typeof settingsSchema>;
export const workspaceStateSchema = z.object({
  investors: z.array(investorSchema).max(200),
  settings: settingsSchema,
  saved: z.array(z.string().max(120)).max(2000),
  mutedSecurities: z.array(z.string().max(100)).max(1000),
});
export type WorkspaceState = z.infer<typeof workspaceStateSchema>;
export type Holding = { name: string; class: string; cusip: string; shares: number; value: number; option: string; unit: string };
export type FilingDoc = { accession: string; period: string; filed: string; url: string; amendmentType?: string; reportedCount: number; parsedCount: number; rows: Holding[]; error?: string };
export type FilingSet = { id: string; cik: string; name: string; observed_at: string; docs: FilingDoc[] };
export type Move = {
  id: string; investorId: string; company: string; cusip: string; securityClass: string;
  kind: "New position" | "Full exit" | "Addition" | "Reduction";
  previous: number; current: number; change: number | null;
  weightBefore: number; weightAfter: number; relevance: number;
  pattern: string | null; period: string; previousPeriod: string; filed: string;
  history: { period: string; shares: number }[];
  sources: { label: string; url: string }[];
};
export type Coverage = { investorId: string; status: "Compared" | "Source only"; reason: string; filings: { period: string; filed: string; url: string; amended: boolean }[] };
export type ResearchData = { observedAt: string; period: string; previousPeriod: string; moves: Move[]; coverage: Coverage[]; filingCount: number };
