import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { enqueueSendEmail } from "@/lib/queue";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:send");

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;

    const run = await prisma.pipelineRun.findUnique({
      where: { id },
      include: {
        companies: {
          include: {
            contacts: {
              include: { draftEmail: true },
            },
          },
        },
      },
    });

    if (!run) {
      return NextResponse.json({ error: "Pipeline run not found" }, { status: 404 });
    }

    if (run.status !== "AWAITING_REVIEW") {
      return NextResponse.json(
        { error: `Cannot send — pipeline is in status: ${run.status}` },
        { status: 400 }
      );
    }

    const approvedDrafts = run.companies
      .flatMap((c) => c.contacts)
      .flatMap((c) => (c.draftEmail?.status === "APPROVED" ? [c.draftEmail] : []));

    if (approvedDrafts.length === 0) {
      return NextResponse.json(
        { error: "No approved emails to send. Please approve at least one email first." },
        { status: 400 }
      );
    }

    // Update pipeline status
    await prisma.pipelineRun.update({
      where: { id },
      data: { status: "SENDING" },
    });

    // Enqueue send jobs
    for (const draft of approvedDrafts) {
      await enqueueSendEmail({ pipelineRunId: id, draftEmailId: draft.id });
    }

    logger.info(`Enqueued ${approvedDrafts.length} send jobs`, { pipelineRunId: id });

    return NextResponse.json({
      message: `Sending ${approvedDrafts.length} approved email(s)`,
      count: approvedDrafts.length,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to trigger send", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
