import { z } from "zod";

// ─── Input Validation ─────────────────────────────────────────────────────────

export const domainSchema = z
  .string()
  .min(1, "Domain is required")
  .transform((val) => val.toLowerCase().trim().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, ""))
  .refine(
    (val) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z]{2,})+$/.test(val),
    { message: "Please enter a valid domain (e.g. stripe.com)" }
  );

export const startPipelineSchema = z.object({
  domain: domainSchema,
});

export const approveEmailsSchema = z.object({
  emailIds: z.array(z.string().cuid()).min(1, "At least one email ID required"),
  action: z.enum(["approve", "reject"]),
});

// ─── External API Response Schemas ────────────────────────────────────────────

// Ocean.io lookalike response
export const oceanCompanySchema = z.object({
  name: z.string().min(1),
  domain: z.string().min(1),
  similarity_score: z.number().optional(),
  similarityScore: z.number().optional(),
  industry: z.string().optional().nullable(),
  employee_count: z.string().optional().nullable(),
  employeeCount: z.string().optional().nullable(),
  location: z.string().optional().nullable(),
  description: z.string().optional().nullable(),
});

export const oceanResponseSchema = z.object({
  data: z.array(oceanCompanySchema).optional(),
  companies: z.array(oceanCompanySchema).optional(),
  results: z.array(oceanCompanySchema).optional(),
});

// Prospeo contact response
export const prospeoContactSchema = z.object({
  first_name: z.string().optional().default(""),
  last_name: z.string().optional().default(""),
  firstName: z.string().optional().default(""),
  lastName: z.string().optional().default(""),
  full_name: z.string().optional().nullable(),
  fullName: z.string().optional().nullable(),
  job_title: z.string().optional().nullable(),
  title: z.string().optional().nullable(),
  linkedin_url: z.string().url().optional().nullable(),
  linkedinUrl: z.string().url().optional().nullable(),
  company: z.string().optional().nullable(),
  company_domain: z.string().optional().nullable(),
  companyDomain: z.string().optional().nullable(),
});

export const prospeoResponseSchema = z.object({
  data: z.array(prospeoContactSchema).optional(),
  contacts: z.array(prospeoContactSchema).optional(),
  results: z.array(prospeoContactSchema).optional(),
});

// EazyReach email resolution response
export const eazyreachResponseSchema = z.object({
  email: z.string().email().optional().nullable(),
  verification_status: z.string().optional().nullable(),
  verificationStatus: z.string().optional().nullable(),
  confidence: z.number().optional().nullable(),
  status: z.string().optional().nullable(),
  data: z
    .object({
      email: z.string().email().optional().nullable(),
      verification_status: z.string().optional().nullable(),
      confidence: z.number().optional().nullable(),
    })
    .optional()
    .nullable(),
});

// Brevo send response
export const brevoSendResponseSchema = z.object({
  messageId: z.string().optional().nullable(),
  message_id: z.string().optional().nullable(),
});
