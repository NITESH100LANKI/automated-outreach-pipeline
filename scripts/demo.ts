#!/usr/bin/env tsx
/**
 * Demo helper — seeds the database with mock data for a dry-run demo.
 * Useful when real API keys aren't configured yet.
 *
 * Usage:
 *   npx tsx scripts/demo.ts
 */

import "dotenv/config";
import { PrismaClient } from "@prisma/client";

async function main() {
  process.env.DRY_RUN = "true";
  const { execSync } = await import("child_process");

  console.log("\n🎬  Outreach Pipeline — Demo Mode");
  console.log("──────────────────────────────────────────────────");
  console.log("This will run a full pipeline with MOCK data.");
  console.log("No real API calls. No real emails sent.\n");

  const prisma = new PrismaClient({ log: [] });
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log("✓ Database connected\n");
  } catch (e) {
    console.error("✗ Cannot connect to database.");
    console.error("  Make sure Docker is running: docker-compose up -d");
    console.error("  Then run: npm run db:migrate\n");
    process.exit(1);
  }
  await prisma.$disconnect();

  console.log("Running demo pipeline for stripe.com…\n");
  execSync("npx tsx scripts/run-pipeline.ts stripe.com --skip-review --dry-run", {
    stdio: "inherit",
    env: { ...process.env, DRY_RUN: "true" },
  });
}

main().catch((e) => {
  console.error("Demo failed:", e instanceof Error ? e.message : e);
  process.exit(1);
});
