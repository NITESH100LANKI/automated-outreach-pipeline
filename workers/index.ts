import "dotenv/config";
import { createPipelineWorker } from "./pipeline.worker";
import { createLogger } from "@/lib/logger";

const logger = createLogger("worker-index");

async function main() {
  logger.info("Starting pipeline worker...");
  logger.info(`DRY_RUN=${process.env.DRY_RUN ?? "false"}`);

  const worker = createPipelineWorker();

  logger.info("Worker started. Listening for jobs...");

  // Graceful shutdown
  const shutdown = async (signal: string) => {
    logger.info(`Received ${signal} — shutting down worker gracefully`);
    await worker.close();
    process.exit(0);
  };

  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
}

main().catch((err) => {
  console.error("Worker failed to start:", err);
  process.exit(1);
});
