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
