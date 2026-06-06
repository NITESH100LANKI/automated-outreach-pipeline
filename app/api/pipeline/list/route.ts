import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:list");

export async function GET(_req: NextRequest) {
  try {
    const runs = await prisma.pipelineRun.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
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

    const summary = runs.map((run) => {
      const allContacts = run.companies.flatMap((c) => c.contacts);
      const allDrafts = allContacts.flatMap((c) => (c.draftEmail ? [c.draftEmail] : []));
      return {
        id: run.id,
        domain: run.domain,
        status: run.status,
        error: run.error,
        createdAt: run.createdAt,
        updatedAt: run.updatedAt,
        companiesFound: run.companies.length,
        contactsFound: allContacts.length,
        emailsResolved: allContacts.filter((c) => c.email && c.emailStatus !== "INVALID").length,
        draftsGenerated: allDrafts.length,
        emailsSent: allDrafts.filter((d) => d.status === "SENT").length,
      };
    });

    return NextResponse.json(summary);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to list pipeline runs", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
