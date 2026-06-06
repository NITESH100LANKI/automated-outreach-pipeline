import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { enqueueFindCompanies } from "@/lib/queue";
import { startPipelineSchema } from "@/lib/validation";
import { createLogger } from "@/lib/logger";

const logger = createLogger("api:pipeline:start");

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = startPipelineSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid input", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { domain } = parsed.data;

    // Create pipeline run record
    const pipelineRun = await prisma.pipelineRun.create({
      data: { domain, status: "PENDING" },
    });

    logger.info("Pipeline started", { pipelineRunId: pipelineRun.id, domain });

    // Enqueue Stage 1
    await enqueueFindCompanies({ pipelineRunId: pipelineRun.id, domain });

    return NextResponse.json({
      pipelineRunId: pipelineRun.id,
      message: `Pipeline started for ${domain}`,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Internal error";
    logger.error("Failed to start pipeline", { error: message });
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
