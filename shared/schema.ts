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
  id: z.string().min(1).max(80).regex(/^[a-zA-Z0-9_-]+$/),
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
  includeReview: z.boolean().optional(),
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
// Row breakdown of a parsed information table. Every reported row lands in exactly one bucket.
export type RowCounts = { shares: number; options: number; other: number };
// holdings.value is as reported by the SEC: whole dollars for filings filed on or after 2023-01-03,
// thousands of dollars before that. valueScale converts to dollars (1 or 1000).
export type FilingDoc = {
  accession: string; period: string; filed: string; url: string; amendmentType?: string;
  reportedCount: number; parsedCount: number; rows: Holding[]; optionRows?: Holding[];
  rowCounts?: RowCounts; valueScale?: 1 | 1000; error?: string;
  /** Cover-page table value total, in the filing's own units. Absent when the cover omitted it. */
  reportedValueTotal?: number;
  /** Sum of parsed row values in those same units. `other` is principal-amount rows, which are counted and not stored as holdings. */
  parsedValue?: { shares: number; options: number; other: number };
  /** Exact equality after unit scaling. Never rewritten to force a match. */
  valueCheck?: "match" | "mismatch" | "not_reported";
  /** sha256 of the uncompressed raw filing, once it has been archived. */
  rawSha256?: string;
};
export type FilingSet = { id: string; cik: string; name: string; observed_at: string; docs: FilingDoc[] };
export type Move = {
  id: string; investorId: string; company: string; cusip: string; securityClass: string;
  kind: "New position" | "Full exit" | "Addition" | "Reduction";
  previous: number; current: number; change: number | null;
  weightBefore: number; weightAfter: number; relevance: number;
  pattern: string | null; period: string; previousPeriod: string; filed: string;
  history: { period: string; shares: number }[];
  sources: { label: string; url: string; rows?: RowCounts; valueScale?: 1 | 1000 }[];
  /** Estimated trading flow at the implied 13F price. Absent on rows built before this field. */
  flow?: number;
  reviewReasons?:string[];
  optionContext?:string;
  label?:string;
  exposure?:{ previous:Exposure; current:Exposure };
};
export type Exposure = { shares:number; calls:number; puts:number; net:number };
export type OptionMove = {
  id:string; investorId:string; company:string; cusip:string; type:"Call"|"Put";
  label:string; previous:number; current:number; valueBefore:number; valueAfter:number;
  sharesBefore:number; sharesAfter:number; period:string; previousPeriod:string; filed:string; url:string;
};
export type OptionBook = { investorId:string; period:string; previousPeriod:string; lines:number; callLines:number; putLines:number; callValue:number; putValue:number; highVolume:boolean; note:string; moves:OptionMove[]; truncated:number };
// facts: dates, amounts, tickers from the filing. flags: computed from congress.json. commentary: maintainer/agent opinion, shown separately.
export type Readout = { id:string; investorId:string; reportId:string; filed:string; url:string; headline:string; details:string[]; flags:string[]; commentary:string; scanned?:boolean };
export type ReadoutSummary = { investorId:string; headline:string; text:string; commentary?:string; window:string };
export const READOUT_DISCLOSURE = "Short read written by the app maintainer/agent from the filing; not an official summary or advice.";
export type ReadoutData = { updatedAt:string; disclosure:string; items:Readout[]; summaries:ReadoutSummary[] };
// lastImport: when the stored copy was last fetched from SEC. importError: the latest import attempt failed (last good data kept).
export type Coverage = { investorId: string; status: "Compared" | "Source only" | "Awaiting filing" | "Not retained" | "Cold" | "Import failed"; comparedThrough?: string; latestPeriod?: string; reason: string; lastImport?: string; importError?: string; filings: { period: string; filed: string; url: string; amended: boolean; rows?: RowCounts; valueScale?: 1 | 1000 }[] };
export type CongressTrade = { id:string;investorId:string;asset:string;ticker:string;owner:string;direction:string;tradeDate:string;filed:string;amount:string;url:string;reportId:string;details:string };
export type CongressReport = {investorId:string;reportId:string;filed:string;url:string;status:"Parsed"|"Needs review";rows:number;reason?:string};
export type CongressData = {checkedAt:string;trades:CongressTrade[];reports:CongressReport[];error?:string;parserVersion?:number};
export type RefreshState = {running:boolean;startedAt?:string;finishedAt?:string;current:string;completed:number;total:number;results:{id:string;status:"Updated"|"Unchanged"|"Error";message:string}[]};
export type CommentaryData = {checkedAt:string;items:{id:string;title:string;published:string;url:string}[];error?:string};
export type FilingCheck = {
  match: number; mismatch: number;
  rowMatch: number; rowMismatch: number;
  valueMatch: number; valueMismatch: number; valueNotReported: number;
};
export type ResearchData = { observedAt: string; period: string; previousPeriod: string; periods?: string[]; defaultPeriod?: string; moves: Move[]; coverage: Coverage[]; filingCount: number; filingCheck?: FilingCheck; congress?:CongressData;commentary?:CommentaryData;options?:OptionBook[];readouts?:ReadoutData };
// v1.12 Dossier and Name Check payloads (read-only views over stored 13F holdings).
export type DossierHolding = { cusip: string; company: string; securityClass: string; shares: number; value: number; weight: number; rank: number; previousShares: number; previousWeight: number; previousRank?: number };
export type DossierQuarter = { period: string; filed: string; url: string; positions: number; totalValue: number; optionLines: number; amended: boolean };
export type DossierChange = import("./dossier-metrics").DossierChange;
export type DossierConcentration = import("./dossier-metrics").DossierConcentration;
export type DossierTurnover = import("./dossier-metrics").DossierTurnover;
export type DossierSectorMix = import("./dossier-metrics").DossierSectorMix;
export type DossierPairSummary = import("./dossier-metrics").DossierPairSummary;
export type DossierData = {
  id: string; name: string; cik: string; period: string; compared: boolean; shownPeriod?: string; previousPeriod?: string;
  filed?: string; url?: string; positions: number; totalValue: number; top: DossierHolding[]; quarters: DossierQuarter[];
  filings: Coverage["filings"]; error?: string;
  /** Present when this quarter is compared with the prior one. Absent on a skipped pair (for example Ackman Q1). */
  changes?: DossierChange[]; held?: DossierChange[];
  pair?: DossierPairSummary;
  history?: DossierPairSummary[];
  concentration?: DossierConcentration;
  turnover?: DossierTurnover;
  /** Prior quarter's position count and share-book value, when a prior book is on file. */
  positionsBefore?: number;
  valueBefore?: number;
  /** Every current share-book position, for compare. Weights are percentages of this book. */
  book?: { cusip: string; company: string; weight: number }[];
  sectors?: DossierSectorMix[];
  sectorCoverage?: { percent: number; classified: number; total: number };
  /** Shown quarter's median implied price is under $1. Dollar figures stay stored and are blanked in the UI. */
  valueNote?: boolean;
};
export type NameCheckRow = { investorId: string; compared: boolean; period: string; previousPeriod?: string; shares: number; previousShares: number; value: number; previousValue: number; weight: number; previousWeight: number; rank?: number; calls: number; previousCalls: number; puts: number; previousPuts: number; callValue: number; putValue: number; history: { period: string; shares: number; value: number }[]; /** Implied-13F-price flow for this pair. Null when the filer isn't compared this quarter. */ flow: number | null; /** Reported value change. Null when not compared. Includes price movement. */ valueChange: number | null; filed: string; url: string };
export type NameSector = { id: string; name: string; source: "fund-vehicle" | "override" | "sic" | "unclassified"; sic?: string; sicDescription?: string; note?: string };
export type NameCheckData = { cusip: string; company: string; securityClass: string; period: string; sector: NameSector; rows: NameCheckRow[]; related: { cusip: string; company: string; securityClass: string; funds: number }[] };
