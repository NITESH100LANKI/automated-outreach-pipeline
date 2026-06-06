import prisma from "@/lib/prisma";
import { createLogger } from "@/lib/logger";
import { Prisma } from "@prisma/client";

const logger = createLogger("audit");

interface AuditLogData {
  pipelineRunId: string;
  stage: string;
  action: string;
  requestData?: Record<string, unknown>;
  responseData?: Record<string, unknown>;
  error?: string;
  durationMs?: number;
}

export async function auditLog(data: AuditLogData): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        pipelineRunId: data.pipelineRunId,
        stage: data.stage,
        action: data.action,
        requestData: (data.requestData as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        responseData: (data.responseData as Prisma.InputJsonValue) ?? Prisma.JsonNull,
        error: data.error,
        durationMs: data.durationMs,
      },
    });
  } catch (err) {
    // Never let audit logging crash the pipeline
    logger.error("Failed to write audit log", {
      error: err instanceof Error ? err.message : String(err),
      ...data,
    });
  }
}

/** Wraps an async call and automatically logs the request, response, duration, and any error */
export async function auditedCall<T>(
  opts: {
    pipelineRunId: string;
    stage: string;
    action: string;
    requestData?: Record<string, unknown>;
  },
  fn: () => Promise<T>
): Promise<T> {
  const start = Date.now();
  try {
    const result = await fn();
    await auditLog({
      ...opts,
      responseData: { result: result as unknown as Record<string, unknown> },
      durationMs: Date.now() - start,
    });
    return result;
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    await auditLog({
      ...opts,
      error: errMsg,
      durationMs: Date.now() - start,
    });
    throw error;
  }
}
