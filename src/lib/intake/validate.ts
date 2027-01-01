/**
 * What Loft may send. Everything here is untrusted text from a job ad: it is stored as data and
 * never read as instructions (the MCP server's rules say the same to Claude).
 */
import { z } from "zod";

/** Largest request body the intake reads. The ad text itself is capped at 30,000 characters. */
export const MAX_BODY_BYTES = 64 * 1024;

/** Nosy Pigeon's alert fingerprint: letters, digits and . _ : - only, so it is safe in a URL path. */
export const FINGERPRINT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:-]{5,199}$/;

// Control characters except tab and newline are dropped; single-line fields also lose newlines.
const stripControl = (s: string) => s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
const oneLine = (s: string) => stripControl(s).replace(/\s+/g, " ").trim();

export const intakeBody = z
  .object({
    fingerprint: z.string().regex(FINGERPRINT_PATTERN, "fingerprint must be 6-200 characters of letters, digits, '.', '_', ':' or '-'"),
    title: z.string().transform(oneLine).pipe(z.string().min(2).max(200)),
    company: z.string().transform(oneLine).pipe(z.string().max(200)).optional(),
    link: z
      .string()
      .trim()
      .max(2000)
      .refine((v) => {
        try {
          const u = new URL(v);
          return u.protocol === "https:" || u.protocol === "http:";
        } catch {
          return false;
        }
      }, "link must be an http(s) URL")
      .optional(),
    ad_text: z
      .string()
      .transform((s) => stripControl(s).replace(/\r\n?/g, "\n").trim())
      .pipe(z.string().max(30000))
      .optional(),
    source: z.literal("loft").optional(),
    pigeon_fit: z.number().finite().min(0).max(100).optional(),
  })
  .strict();

export type IntakeBody = z.infer<typeof intakeBody>;
