// Shared TypeScript types for the outreach pipeline

export type PipelineStatus =
  | "PENDING"
  | "FINDING_COMPANIES"
  | "FINDING_CONTACTS"
  | "RESOLVING_EMAILS"
  | "GENERATING_EMAILS"
  | "AWAITING_REVIEW"
  | "SENDING"
  | "DONE"
  | "FAILED";

export type EmailStatus =
  | "PENDING"
  | "APPROVED"
  | "REJECTED"
  | "SENT"
  | "FAILED";

export type EmailVerificationStatus =
  | "VALID"
  | "INVALID"
  | "CATCH_ALL"
  | "UNKNOWN";

export type PipelineStage =
  | "find_companies"
  | "find_contacts"
  | "resolve_emails"
  | "generate_emails"
  | "send_emails";

// ─── Ocean.io ─────────────────────────────────────────────────────────────────

export interface OceanCompany {
  name: string;
  domain: string;
  similarityScore?: number;
  industry?: string;
  employeeCount?: string;
  location?: string;
  description?: string;
}

// ─── Prospeo ──────────────────────────────────────────────────────────────────

export interface ProspeoContact {
  firstName: string;
  lastName: string;
  fullName: string;
  title: string;
  linkedinUrl?: string;
  companyName: string;
  companyDomain: string;
}

// ─── EazyReach ───────────────────────────────────────────────────────────────

export interface EazyReachResult {
  email: string | null;
  verificationStatus: EmailVerificationStatus;
  confidence?: number;
}

// ─── Email Template ───────────────────────────────────────────────────────────

export interface EmailDraft {
  subject: string;
  body: string;
  recipientName: string;
  recipientEmail: string;
  recipientTitle: string;
  recipientCompany: string;
}

// ─── Brevo ────────────────────────────────────────────────────────────────────

export interface BrevoSendResult {
  messageId: string;
  success: boolean;
  error?: string;
}

// ─── Pipeline Run ─────────────────────────────────────────────────────────────

export interface PipelineRunSummary {
  id: string;
  domain: string;
  status: PipelineStatus;
  companiesFound: number;
  contactsFound: number;
  emailsResolved: number;
  draftsGenerated: number;
  emailsSent: number;
  createdAt: string;
  updatedAt: string;
  error?: string | null;
}

export interface PipelineRunDetail extends PipelineRunSummary {
  companies: CompanyWithContacts[];
}

export interface CompanyWithContacts {
  id: string;
  name: string;
  domain: string;
  similarityScore?: number | null;
  industry?: string | null;
  contacts: ContactWithDraft[];
}

export interface ContactWithDraft {
  id: string;
  firstName: string;
  lastName: string;
  title: string;
  linkedinUrl?: string | null;
  email?: string | null;
  emailStatus?: string | null;
  draftEmail?: DraftEmailRecord | null;
}

export interface DraftEmailRecord {
  id: string;
  subject: string;
  body: string;
  status: EmailStatus;
  brevoMessageId?: string | null;
  sentAt?: string | null;
  error?: string | null;
}

// ─── API Request/Response ─────────────────────────────────────────────────────

export interface StartPipelineRequest {
  domain: string;
}

export interface StartPipelineResponse {
  pipelineRunId: string;
  message: string;
}

export interface ApproveEmailsRequest {
  emailIds: string[];
  action: "approve" | "reject";
}

export interface ApiError {
  error: string;
  details?: string;
}

// ─── Job Payloads ─────────────────────────────────────────────────────────────

export interface FindCompaniesJobData {
  pipelineRunId: string;
  domain: string;
}

export interface FindContactsJobData {
  pipelineRunId: string;
  companyId: string;
  companyDomain: string;
  companyName: string;
}

export interface ResolveEmailJobData {
  pipelineRunId: string;
  contactId: string;
  linkedinUrl?: string;
  firstName: string;
  lastName: string;
  companyDomain: string;
}

export interface GenerateEmailJobData {
  pipelineRunId: string;
  contactId: string;
}

export interface SendEmailJobData {
  pipelineRunId: string;
  draftEmailId: string;
}
