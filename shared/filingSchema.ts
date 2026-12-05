// Strict shape for a parsed 13F before it is stored. A failure is rejected, never repaired.
import { z } from "zod";

const quarterEnd = /^(?:\d{4})-(?:03-31|06-30|09-30|12-31)$/;

export const filingRowSchema = z.object({
  nameOfIssuer: z.string().trim().min(1),
  titleOfClass: z.string().trim().min(1),
  cusip: z.string().regex(/^[0-9A-Za-z]{9}$/),
  value: z.number().int().nonnegative(),
  shares: z.number().int().nonnegative(),
  shareType: z.enum(["SH", "PRN"]),
  putCall: z.enum(["Put", "Call"]).optional(),
});

export const filing13FSchema = z.object({
  cik: z.string().regex(/^\d{10}$/),
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  formType: z.enum(["13F-HR", "13F-HR/A"]),
  periodOfReport: z.string().regex(quarterEnd),
  filedAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  rows: z.array(filingRowSchema),
});

export type Filing13F = z.infer<typeof filing13FSchema>;

export function parseFiling13F(input: unknown): { ok: true; filing: Filing13F } | { ok: false; reason: string } {
  const parsed = filing13FSchema.safeParse(input);
  if (parsed.success) return { ok: true, filing: parsed.data };
  const reason = parsed.error.issues.map((i) => `${i.path.join(".") || "filing"}: ${i.message}`).join("; ");
  return { ok: false, reason };
}

const cusip = z.string().regex(/^[0-9A-Za-z]{9}$/);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** The shape written to data/<id>.json. Strict: unknown keys fail, and the file is not rewritten to force a match. */
export const storedHoldingSchema = z.object({
  cusip,
  name: z.string().min(1),
  class: z.string(),
  value: z.number().finite().nonnegative(),
  shares: z.number().finite().nonnegative(),
  unit: z.enum(["SH", "PRN"]),
  option: z.enum(["", "Put", "Call"]),
}).strict();

export const storedFilingDocSchema = z.object({
  accession: z.string().regex(/^\d{10}-\d{2}-\d{6}$/),
  period: z.string().regex(quarterEnd),
  filed: isoDay,
  amendmentType: z.string(),
  url: z.string().url(),
  rows: z.array(storedHoldingSchema),
  optionRows: z.array(storedHoldingSchema),
  reportedCount: z.number().int().nonnegative(),
  parsedCount: z.number().int().nonnegative(),
  rowCounts: z.object({ shares: z.number().int().nonnegative(), options: z.number().int().nonnegative(), other: z.number().int().nonnegative() }).strict().optional(),
  valueScale: z.union([z.literal(1), z.literal(1000)]).optional(),
  reportedValueTotal: z.number().finite().nonnegative().optional(),
  parsedValue: z.object({ shares: z.number().finite().nonnegative(), options: z.number().finite().nonnegative(), other: z.number().finite().nonnegative() }).strict().optional(),
  valueCheck: z.enum(["match", "mismatch", "not_reported"]).optional(),
  rawSha256: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  error: z.string().optional(),
}).strict().refine((doc) => doc.reportedCount === doc.parsedCount, "reportedCount must equal parsedCount");

export const storedFilingSetSchema = z.object({
  id: z.string().min(1),
  cik: z.string().regex(/^\d{1,10}$/),
  name: z.string().min(1),
  observed_at: z.string().min(1),
  docs: z.array(storedFilingDocSchema),
}).strict();

export function validateStoredFilingSet(value: unknown): { ok: true } | { ok: false; reason: string } {
  const parsed = storedFilingSetSchema.safeParse(value);
  if (parsed.success) return { ok: true };
  const issue = parsed.error.issues[0];
  const where = issue?.path?.length ? issue.path.join(".") : "file";
  return { ok: false, reason: `${where}: ${issue?.message || "invalid"}` };
}
