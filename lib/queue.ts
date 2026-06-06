import { Queue } from "bullmq";
import { redis } from "@/lib/redis";
import type {
  FindCompaniesJobData,
  FindContactsJobData,
  ResolveEmailJobData,
  GenerateEmailJobData,
  SendEmailJobData,
} from "@/types";

export const QUEUE_NAME = "pipeline";

const connection = redis;

export const pipelineQueue = new Queue(QUEUE_NAME, {
  connection: connection as any,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: "exponential",
      delay: 2000,
    },
    removeOnComplete: { count: 100 },
    removeOnFail: { count: 100 },
  },
});

export async function enqueueFindCompanies(data: FindCompaniesJobData) {
  return pipelineQueue.add("find_companies", data, {
    jobId: `find_companies-${data.pipelineRunId}`,
  });
}

export async function enqueueFindContacts(data: FindContactsJobData) {
  return pipelineQueue.add("find_contacts", data, {
    jobId: `find_contacts-${data.pipelineRunId}-${data.companyId}`,
  });
}

export async function enqueueResolveEmail(data: ResolveEmailJobData) {
  return pipelineQueue.add("resolve_email", data, {
    jobId: `resolve_email-${data.contactId}`,
  });
}

export async function enqueueGenerateEmail(data: GenerateEmailJobData) {
  return pipelineQueue.add("generate_email", data, {
    jobId: `generate_email-${data.contactId}`,
  });
}

export async function enqueueSendEmail(data: SendEmailJobData) {
  return pipelineQueue.add("send_email", data, {
    jobId: `send_email-${data.draftEmailId}`,
    attempts: 5,
    backoff: { type: "exponential", delay: 5000 },
  });
}