import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:results");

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
          orderBy: [{ isSourceCompany: "desc" }, { similarityScore: "desc" }],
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

    return NextResponse.json({
      id: run.id,
      domain: run.domain,
      status: run.status,
      error: run.error,
      createdAt: run.createdAt,
      updatedAt: run.updatedAt,
      companies: run.companies.map((company) => ({
        id: company.id,
        name: company.name,
        domain: company.domain,
        similarityScore: company.similarityScore,
        industry: company.industry,
        isSourceCompany: company.isSourceCompany,
        contacts: company.contacts.map((contact) => ({
          id: contact.id,
          firstName: contact.firstName,
          lastName: contact.lastName,
          title: contact.title,
          linkedinUrl: contact.linkedinUrl,
          email: contact.email,
          emailStatus: contact.emailStatus,
          draftEmail: contact.draftEmail
            ? {
                id: contact.draftEmail.id,
                subject: contact.draftEmail.subject,
                body: contact.draftEmail.body,
                status: contact.draftEmail.status,
                brevoMessageId: contact.draftEmail.brevoMessageId,
                sentAt: contact.draftEmail.sentAt,
                error: contact.draftEmail.error,
              }
            : null,
        })),
      })),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to fetch pipeline results", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
