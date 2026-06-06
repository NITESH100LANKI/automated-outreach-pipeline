import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { approveEmailsSchema } from "@/lib/validation";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:approve");

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await params;
    const body = await req.json();

    const parsed = approveEmailsSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { emailIds, action } = parsed.data;
    const newStatus = action === "approve" ? "APPROVED" : "REJECTED";

    // Verify these drafts belong to this pipeline run
    const drafts = await prisma.draftEmail.findMany({
      where: {
        id: { in: emailIds },
        contact: {
          company: { pipelineRunId: id },
        },
      },
    });

    if (drafts.length !== emailIds.length) {
      return NextResponse.json(
        { error: "Some email IDs not found or do not belong to this pipeline run" },
        { status: 400 }
      );
    }

    await prisma.draftEmail.updateMany({
      where: { id: { in: emailIds } },
      data: { status: newStatus },
    });

    logger.info(`${action}d ${emailIds.length} emails`, {
      pipelineRunId: id,
      action,
      emailIds,
    });

    return NextResponse.json({
      message: `${emailIds.length} email(s) ${action}d successfully`,
      updatedCount: emailIds.length,
      newStatus,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to approve/reject emails", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
