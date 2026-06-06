import { Worker, Job } from "bullmq";
import { createWorkerRedis } from "@/lib/redis";
import { QUEUE_NAME, enqueueFindContacts, enqueueResolveEmail, enqueueGenerateEmail } from "@/lib/queue";
import prisma from "@/lib/prisma";
import { auditLog } from "@/lib/audit";
import { createLogger } from "@/lib/logger";
import { findLookalikes } from "@/services/ocean";
import { findContacts } from "@/services/prospeo";
import { resolveEmail } from "@/services/eazyreach";
import { generateEmail } from "@/services/emailTemplate";
import { sendEmail } from "@/services/brevo";
import type {
  FindCompaniesJobData,
  FindContactsJobData,
  ResolveEmailJobData,
  GenerateEmailJobData,
  SendEmailJobData,
} from "@/types";

const logger = createLogger("worker");

// ─── Stage handlers ───────────────────────────────────────────────────────────

async function handleFindCompanies(data: FindCompaniesJobData): Promise<void> {
  const { pipelineRunId, domain } = data;
  logger.info("Stage 1: Finding lookalike companies", { domain });

  await prisma.pipelineRun.update({
    where: { id: pipelineRunId },
    data: { status: "FINDING_COMPANIES" },
  });

  // Always include the source company itself
  const maxCompanies = parseInt(process.env.MAX_COMPANIES ?? "5");
  const lookalikes = await findLookalikes(domain, maxCompanies - 1);

  await auditLog({
    pipelineRunId,
    stage: "find_companies",
    action: "ocean_lookalikes",
    requestData: { domain, maxResults: maxCompanies - 1 },
    responseData: { count: lookalikes.length, companies: lookalikes },
  });

  // Upsert source company
  const sourceCompany = await prisma.company.upsert({
    where: { pipelineRunId_domain: { pipelineRunId, domain } },
    create: {
      pipelineRunId,
      name: domain.split(".")[0].charAt(0).toUpperCase() + domain.split(".")[0].slice(1),
      domain,
      isSourceCompany: true,
    },
    update: {},
  });

  // Upsert lookalike companies
  const allCompanyIds: string[] = [sourceCompany.id];

  for (const company of lookalikes) {
    const created = await prisma.company.upsert({
      where: { pipelineRunId_domain: { pipelineRunId, domain: company.domain } },
      create: {
        pipelineRunId,
        name: company.name,
        domain: company.domain,
        similarityScore: company.similarityScore,
        industry: company.industry,
        employeeCount: company.employeeCount,
        location: company.location,
        description: company.description,
        isSourceCompany: false,
      },
      update: {
        name: company.name,
        similarityScore: company.similarityScore,
      },
    });
    allCompanyIds.push(created.id);
  }

  logger.info(`Saved ${allCompanyIds.length} companies. Enqueueing contact search jobs.`);

  await prisma.pipelineRun.update({
    where: { id: pipelineRunId },
    data: { status: "FINDING_CONTACTS" },
  });

  // Enqueue Stage 2 for each company
  const companies = await prisma.company.findMany({ where: { id: { in: allCompanyIds } } });
  for (const company of companies) {
    await enqueueFindContacts({
      pipelineRunId,
      companyId: company.id,
      companyDomain: company.domain,
      companyName: company.name,
    });
  }
}

async function handleFindContacts(data: FindContactsJobData): Promise<void> {
  const { pipelineRunId, companyId, companyDomain, companyName } = data;
  logger.info("Stage 2: Finding contacts", { companyDomain });

  const maxContacts = parseInt(process.env.MAX_CONTACTS_PER_COMPANY ?? "3");
  const contacts = await findContacts(companyDomain, maxContacts);

  await auditLog({
    pipelineRunId,
    stage: "find_contacts",
    action: "prospeo_domain_search",
    requestData: { companyDomain, maxContacts },
    responseData: { count: contacts.length },
  });

  const contactIds: string[] = [];

  for (const contact of contacts) {
    try {
      const created = await prisma.contact.upsert({
        where: {
          companyId_linkedinUrl: {
            companyId,
            linkedinUrl: contact.linkedinUrl ?? `mock-${contact.fullName.replace(/\s/g, "-")}-${companyDomain}`,
          },
        },
        create: {
          companyId,
          firstName: contact.firstName,
          lastName: contact.lastName,
          title: contact.title,
          linkedinUrl: contact.linkedinUrl,
        },
        update: {
          firstName: contact.firstName,
          lastName: contact.lastName,
          title: contact.title,
        },
      });
      contactIds.push(created.id);
    } catch {
      // Might fail on unique constraint for email — skip and continue
      logger.warn(`Skipped duplicate contact: ${contact.fullName}`);
    }
  }

  logger.info(`Saved ${contactIds.length} contacts for ${companyName}. Enqueueing email resolution.`);

  // Enqueue Stage 3 for each contact
  for (let i = 0; i < contactIds.length; i++) {
    await enqueueResolveEmail({
      pipelineRunId,
      contactId: contactIds[i],
      linkedinUrl: contacts[i]?.linkedinUrl,
      firstName: contacts[i]?.firstName ?? "",
      lastName: contacts[i]?.lastName ?? "",
      companyDomain,
    });
  }

  // Check if all companies have been contacted — if so, move to resolving
  await maybeAdvanceToEmailResolution(pipelineRunId);
}

async function maybeAdvanceToEmailResolution(pipelineRunId: string): Promise<void> {
  // Update status only if we're still in FINDING_CONTACTS
  const run = await prisma.pipelineRun.findUnique({ where: { id: pipelineRunId } });
  if (run?.status === "FINDING_CONTACTS") {
    await prisma.pipelineRun.update({
      where: { id: pipelineRunId },
      data: { status: "RESOLVING_EMAILS" },
    });
  }
}

async function handleResolveEmail(data: ResolveEmailJobData): Promise<void> {
  const { pipelineRunId, contactId, linkedinUrl, firstName, lastName, companyDomain } = data;
  logger.info("Stage 3: Resolving email", { firstName, lastName, companyDomain });

  const result = await resolveEmail({ linkedinUrl, firstName, lastName, companyDomain });

  await auditLog({
    pipelineRunId,
    stage: "resolve_emails",
    action: "eazyreach_email_finder",
    requestData: { firstName, lastName, companyDomain, linkedinUrl },
    responseData: { email: result.email, status: result.verificationStatus },
  });

  if (result.email) {
    await prisma.contact.update({
      where: { id: contactId },
      data: {
        email: result.email,
        emailStatus: result.verificationStatus,
      },
    });

    // Enqueue Stage 4
    await enqueueGenerateEmail({ pipelineRunId, contactId });
  } else {
    logger.warn("No valid email resolved — skipping contact", {
      firstName,
      lastName,
      companyDomain,
      status: result.verificationStatus,
    });
    // Mark contact with INVALID status
    await prisma.contact.update({
      where: { id: contactId },
      data: { emailStatus: "INVALID" },
    });
  }

  await maybeAdvanceToGeneration(pipelineRunId);
}

async function maybeAdvanceToGeneration(pipelineRunId: string): Promise<void> {
  const run = await prisma.pipelineRun.findUnique({ where: { id: pipelineRunId } });
  if (run?.status === "RESOLVING_EMAILS") {
    await prisma.pipelineRun.update({
      where: { id: pipelineRunId },
      data: { status: "GENERATING_EMAILS" },
    });
  }
}

async function handleGenerateEmail(data: GenerateEmailJobData): Promise<void> {
  const { pipelineRunId, contactId } = data;

  const contact = await prisma.contact.findUnique({
    where: { id: contactId },
    include: { company: { include: { pipelineRun: true } } },
  });

  if (!contact || !contact.email) {
    logger.warn("Contact not found or missing email — skipping generation", { contactId });
    return;
  }

  logger.info("Stage 4: Generating email", {
    contact: `${contact.firstName} ${contact.lastName}`,
    company: contact.company.domain,
  });

  const sourceDomain = contact.company.pipelineRun.domain;
  const generated = await generateEmail(
    {
      firstName: contact.firstName,
      lastName: contact.lastName,
      title: contact.title,
      companyName: contact.company.name,
      companyDomain: contact.company.domain,
    },
    sourceDomain
  );

  await auditLog({
    pipelineRunId,
    stage: "generate_emails",
    action: "template_generation",
    requestData: { contactId, sourceDomain },
    responseData: { subject: generated.subject },
  });

  await prisma.draftEmail.upsert({
    where: { contactId },
    create: {
      contactId,
      subject: generated.subject,
      body: generated.htmlBody,
      status: "PENDING",
    },
    update: {
      subject: generated.subject,
      body: generated.htmlBody,
      status: "PENDING",
    },
  });

  // Check if all email generation is done
  await maybeAdvanceToAwaitingReview(pipelineRunId);
}

async function maybeAdvanceToAwaitingReview(pipelineRunId: string): Promise<void> {
  const run = await prisma.pipelineRun.findUnique({ where: { id: pipelineRunId } });
  if (!run || run.status === "FAILED" || run.status === "DONE") return;

  // Count contacts with valid emails vs those with draft emails
  const companies = await prisma.company.findMany({
    where: { pipelineRunId },
    include: {
      contacts: {
        where: { emailStatus: { not: "INVALID" }, email: { not: null } },
        include: { draftEmail: true },
      },
    },
  });

  const validContacts = companies.flatMap((c) => c.contacts);
  const contactsWithDrafts = validContacts.filter((c) => c.draftEmail !== null);

  if (validContacts.length > 0 && contactsWithDrafts.length >= validContacts.length) {
    logger.info(`All ${contactsWithDrafts.length} drafts generated — moving to AWAITING_REVIEW`);
    await prisma.pipelineRun.update({
      where: { id: pipelineRunId },
      data: { status: "AWAITING_REVIEW" },
    });
  }
}

async function handleSendEmail(data: SendEmailJobData): Promise<void> {
  const { pipelineRunId, draftEmailId } = data;

  const draft = await prisma.draftEmail.findUnique({
    where: { id: draftEmailId },
    include: { contact: true },
  });

  if (!draft || draft.status !== "APPROVED") {
    logger.warn("Draft not found or not approved — skipping", { draftEmailId });
    return;
  }

  if (!draft.contact.email) {
    logger.warn("Contact has no email — skipping send", { draftEmailId });
    await prisma.draftEmail.update({
      where: { id: draftEmailId },
      data: { status: "FAILED", error: "Contact has no resolved email" },
    });
    return;
  }

  logger.info("Stage 5: Sending email", {
    to: draft.contact.email,
    subject: draft.subject,
  });

  try {
    const result = await sendEmail({
      toEmail: draft.contact.email,
      toName: `${draft.contact.firstName} ${draft.contact.lastName}`,
      subject: draft.subject,
      htmlContent: draft.body,
    });

    await auditLog({
      pipelineRunId,
      stage: "send_emails",
      action: "brevo_send",
      requestData: { draftEmailId, toEmail: draft.contact.email },
      responseData: { messageId: result.messageId },
    });

    await prisma.draftEmail.update({
      where: { id: draftEmailId },
      data: {
        status: "SENT",
        brevoMessageId: result.messageId,
        sentAt: new Date(),
        error: null,
      },
    });

    logger.info("Email sent", { messageId: result.messageId });
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    logger.error("Failed to send email", { draftEmailId, error: errMsg });

    await auditLog({
      pipelineRunId,
      stage: "send_emails",
      action: "brevo_send",
      requestData: { draftEmailId, toEmail: draft.contact.email },
      error: errMsg,
    });

    await prisma.draftEmail.update({
      where: { id: draftEmailId },
      data: { status: "FAILED", error: errMsg },
    });

    throw error; // Let BullMQ retry
  }

  // Check if all approved emails are sent
  await maybeFinishPipeline(pipelineRunId);
}

async function maybeFinishPipeline(pipelineRunId: string): Promise<void> {
  const run = await prisma.pipelineRun.findUnique({ where: { id: pipelineRunId } });
  if (!run || run.status === "FAILED") return;

  const companies = await prisma.company.findMany({
    where: { pipelineRunId },
    include: { contacts: { include: { draftEmail: true } } },
  });

  const allDrafts = companies.flatMap((c) => c.contacts.flatMap((ct) => ct.draftEmail ?? []));
  const approvedDrafts = allDrafts.filter((d) => d.status === "APPROVED" || d.status === "SENT" || d.status === "FAILED");
  const sentOrFailed = allDrafts.filter((d) => d.status === "SENT" || d.status === "FAILED");

  if (approvedDrafts.length > 0 && sentOrFailed.length >= approvedDrafts.length) {
    logger.info("All approved emails processed — pipeline DONE");
    await prisma.pipelineRun.update({
      where: { id: pipelineRunId },
      data: { status: "DONE" },
    });
  }
}

// ─── Worker setup ─────────────────────────────────────────────────────────────

export function createPipelineWorker(): Worker {
  const connection = createWorkerRedis();

  const worker = new Worker(
    QUEUE_NAME,
    async (job: Job) => {
      logger.info(`Processing job: ${job.name}`, { jobId: job.id });

      switch (job.name) {
        case "find_companies":
          await handleFindCompanies(job.data as FindCompaniesJobData);
          break;
        case "find_contacts":
          await handleFindContacts(job.data as FindContactsJobData);
          break;
        case "resolve_email":
          await handleResolveEmail(job.data as ResolveEmailJobData);
          break;
        case "generate_email":
          await handleGenerateEmail(job.data as GenerateEmailJobData);
          break;
        case "send_email":
          await handleSendEmail(job.data as SendEmailJobData);
          break;
        default:
          logger.warn(`Unknown job name: ${job.name}`);
      }
    },
    {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      connection: connection as any,
      concurrency: 3,
      limiter: { max: 10, duration: 1000 }, // 10 jobs/sec max
    }
  );

  worker.on("completed", (job) => {
    logger.info(`Job completed: ${job.name}`, { jobId: job.id });
  });

  worker.on("failed", (job, err) => {
    logger.error(`Job failed: ${job?.name}`, {
      jobId: job?.id,
      error: err.message,
      attemptsMade: job?.attemptsMade,
    });

    // If final attempt failed, mark pipeline as failed
    if (job?.data?.pipelineRunId && job.attemptsMade >= (job.opts.attempts ?? 3)) {
      prisma.pipelineRun
        .update({
          where: { id: job.data.pipelineRunId as string },
          data: { status: "FAILED", error: err.message },
        })
        .catch((e) => logger.error("Failed to mark pipeline as FAILED", { error: e.message }));
    }
  });

  worker.on("error", (err) => {
    logger.error("Worker error", { error: err.message });
  });

  return worker;
}
