import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:status");

export async function GET(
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

    const allContacts = run.companies.flatMap((c) => c.contacts);
    const allDrafts = allContacts.flatMap((c) => (c.draftEmail ? [c.draftEmail] : []));

    return NextResponse.json({
      id: run.id,
      domain: run.domain,
      status: run.status,
      error: run.error,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      stats: {
        companiesFound: run.companies.length,
        contactsFound: allContacts.length,
        emailsResolved: allContacts.filter((c) => c.email && c.emailStatus !== "INVALID").length,
        draftsGenerated: allDrafts.length,
        emailsApproved: allDrafts.filter((d) => d.status === "APPROVED").length,
        emailsSent: allDrafts.filter((d) => d.status === "SENT").length,
        emailsFailed: allDrafts.filter((d) => d.status === "FAILED").length,
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to fetch pipeline status", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
