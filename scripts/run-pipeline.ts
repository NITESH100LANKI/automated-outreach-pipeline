#!/usr/bin/env tsx
/**
 * CLI Runner — runs the full pipeline end-to-end in the terminal.
 *
 * Usage:
 *   npx tsx scripts/run-pipeline.ts stripe.com
 *   npx tsx scripts/run-pipeline.ts stripe.com --dry-run
 *   npx tsx scripts/run-pipeline.ts stripe.com --skip-review
 */

import "dotenv/config";
import readline from "readline";
import { PrismaClient } from "@prisma/client";
import { findLookalikes } from "../services/ocean";
import { findContacts } from "../services/prospeo";
import { resolveEmail } from "../services/eazyreach";
import { generateEmail } from "../services/emailTemplate";
import { sendEmail } from "../services/brevo";

// ─── Colour helpers ───────────────────────────────────────────────────────────
const c = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  blue: "\x1b[34m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  red: "\x1b[31m",
  magenta: "\x1b[35m",
  white: "\x1b[37m",
};
const B = (s: string) => `${c.bold}${s}${c.reset}`;
const DIM = (s: string) => `${c.dim}${s}${c.reset}`;
const ok = (s: string) => `${c.green}✓${c.reset} ${s}`;
const warn = (s: string) => `${c.yellow}⚠${c.reset} ${s}`;
const err = (s: string) => `${c.red}✗${c.reset} ${s}`;
const info = (s: string) => `${c.blue}→${c.reset} ${s}`;
const step = (n: number, s: string) => `\n${c.cyan}${c.bold}[Stage ${n}]${c.reset} ${c.bold}${s}${c.reset}`;

function hr() { console.log(c.dim + "─".repeat(60) + c.reset); }
function header(title: string) {
  console.log("\n" + c.blue + c.bold + "=".repeat(60) + c.reset);
  console.log(c.blue + c.bold + `  ${title}` + c.reset);
  console.log(c.blue + c.bold + "=".repeat(60) + c.reset);
}

async function prompt(question: string): Promise<string> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) => {
    rl.question(question, (answer) => { rl.close(); resolve(answer.trim()); });
  });
}

// ─── Domain normalizer ────────────────────────────────────────────────────────
function normalizeDomain(raw: string): string {
  return raw.toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/$/, "").trim();
}

// ─── Main ─────────────────────────────────────────────────────────────────────
async function main() {
  const args = process.argv.slice(2);
  const domainArg = args.find((a) => !a.startsWith("--"));
  const dryRun = args.includes("--dry-run") || process.env.DRY_RUN === "true";
  const skipReview = args.includes("--skip-review");
  const maxCompanies = parseInt(process.env.MAX_COMPANIES ?? "4");
  const maxContacts = parseInt(process.env.MAX_CONTACTS_PER_COMPANY ?? "3");

  if (dryRun) process.env.DRY_RUN = "true";

  header("🚀 Automated Cold-Outreach Pipeline");

  let domain = domainArg ? normalizeDomain(domainArg) : "";
  if (!domain) {
    domain = normalizeDomain(await prompt(`${B("Enter company domain:")} `));
  }

  if (!domain || !domain.includes(".")) {
    console.log(err("Invalid domain. Example: stripe.com"));
    process.exit(1);
  }

  console.log(`\n${info(`Target domain: ${B(domain)}`)}`);
  if (dryRun) console.log(warn("DRY RUN mode — emails will NOT be sent"));
  console.log();

  const prisma = new PrismaClient({ log: [] });

  // Create pipeline run record
  const run = await prisma.pipelineRun.create({
    data: { domain, status: "PENDING" },
  });
  console.log(DIM(`Pipeline run ID: ${run.id}`));

  // ── Stage 1: Find lookalike companies ──────────────────────────────────────
  console.log(step(1, "Finding lookalike companies (Ocean.io)…"));
  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "FINDING_COMPANIES" } });

  const lookalikes = await findLookalikes(domain, maxCompanies - 1);

  // Save to DB
  const sourceCompany = await prisma.company.create({
    data: { pipelineRunId: run.id, name: domain.split(".")[0], domain, isSourceCompany: true },
  });
  const dbCompanies = [sourceCompany];
  for (const co of lookalikes) {
    const c2 = await prisma.company.create({
      data: { pipelineRunId: run.id, name: co.name, domain: co.domain, similarityScore: co.similarityScore, industry: co.industry },
    });
    dbCompanies.push(c2);
  }

  console.log(ok(`Found ${dbCompanies.length} companies:`));
  dbCompanies.forEach((co) => console.log(`   ${co.isSourceCompany ? "📍" : "🏢"} ${co.name} ${DIM("(" + co.domain + ")")}`));

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "FINDING_CONTACTS" } });

  // ── Stage 2: Find contacts ─────────────────────────────────────────────────
  console.log(step(2, "Finding decision-makers (Prospeo)…"));

  type DBContact = { id: string; firstName: string; lastName: string; title: string; linkedinUrl: string | null; companyId: string; companyName: string; companyDomain: string };
  const allContacts: DBContact[] = [];

  for (const co of dbCompanies) {
    const contacts = await findContacts(co.domain, maxContacts);
    console.log(`   ${ok(`${co.domain}: ${contacts.length} contact(s)`)}`);
    for (const ct of contacts) {
      try {
        const saved = await prisma.contact.create({
          data: {
            companyId: co.id,
            firstName: ct.firstName,
            lastName: ct.lastName,
            title: ct.title,
            linkedinUrl: ct.linkedinUrl ?? `mock-${ct.fullName.replace(/\s+/g, "-")}-${co.domain}`,
          },
        });
        allContacts.push({ ...saved, companyName: co.name, companyDomain: co.domain });
        console.log(`      👤 ${ct.fullName} — ${DIM(ct.title)}`);
      } catch { /* skip duplicate */ }
    }
  }

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "RESOLVING_EMAILS" } });

  // ── Stage 3: Resolve emails ────────────────────────────────────────────────
  console.log(step(3, "Resolving verified emails (EazyReach)…"));

  type ContactWithEmail = DBContact & { email: string };
  const contactsWithEmails: ContactWithEmail[] = [];

  for (const ct of allContacts) {
    const result = await resolveEmail({
      linkedinUrl: ct.linkedinUrl ?? undefined,
      firstName: ct.firstName,
      lastName: ct.lastName,
      companyDomain: ct.companyDomain,
    });
    if (result.email) {
      await prisma.contact.update({ where: { id: ct.id }, data: { email: result.email, emailStatus: result.verificationStatus } });
      contactsWithEmails.push({ ...ct, email: result.email });
      console.log(`   ${ok(`${ct.firstName} ${ct.lastName}: ${result.email}`)} ${DIM("(" + result.verificationStatus + ")")}`);
    } else {
      await prisma.contact.update({ where: { id: ct.id }, data: { emailStatus: "INVALID" } });
      console.log(`   ${warn(`${ct.firstName} ${ct.lastName}: no email resolved`)}`);
    }
  }

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "GENERATING_EMAILS" } });

  // ── Stage 4: Generate emails ───────────────────────────────────────────────
  console.log(step(4, "Generating personalized email drafts…"));

  type Draft = { contactId: string; contactName: string; email: string; company: string; subject: string; htmlBody: string; textBody: string };
  const drafts: Draft[] = [];

  for (const ct of contactsWithEmails) {
    const generated = await generateEmail(
      { firstName: ct.firstName, lastName: ct.lastName, title: ct.title, companyName: ct.companyName, companyDomain: ct.companyDomain },
      domain
    );
    const saved = await prisma.draftEmail.create({
      data: { contactId: ct.id, subject: generated.subject, body: generated.htmlBody, status: "PENDING" },
    });
    drafts.push({
      contactId: saved.id, contactName: `${ct.firstName} ${ct.lastName}`,
      email: ct.email, company: ct.companyName,
      subject: generated.subject, htmlBody: generated.htmlBody, textBody: generated.textBody,
    });
    console.log(`   ✉️  ${ct.firstName} ${ct.lastName} → ${DIM('"' + generated.subject + '"')}`);
  }

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "AWAITING_REVIEW" } });

  // ── Safety checkpoint: Review & Approval ───────────────────────────────────
  console.log("\n");
  hr();
  console.log(`${c.yellow}${c.bold}  ⚠  SAFETY CHECKPOINT — Review before sending${c.reset}`);
  hr();

  console.log(`\nFound ${B(String(drafts.length))} draft email(s) ready to review:\n`);

  drafts.forEach((d, i) => {
    console.log(`  ${B(String(i + 1))}. To: ${B(d.contactName)} <${d.email}>`);
    console.log(`     Company: ${d.company}`);
    console.log(`     Subject: ${c.cyan}"${d.subject}"${c.reset}`);
    console.log(`     Body preview: ${DIM(d.textBody.split("\n").slice(2, 4).join(" ").substring(0, 100) + "…")}`);
    console.log();
  });

  let toSend: Draft[] = [];

  if (skipReview) {
    console.log(warn("--skip-review flag set. Approving all emails automatically."));
    toSend = drafts;
  } else if (drafts.length > 0) {
    const answer = await prompt(`${B("Send all emails?")} ${DIM("[y/N/1,2,3…]")} `);
    const lower = answer.toLowerCase();
    if (lower === "y" || lower === "yes") {
      toSend = drafts;
    } else if (lower === "n" || lower === "" || lower === "no") {
      console.log(warn("No emails selected. Exiting without sending."));
      await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "DONE" } });
      await prisma.$disconnect();
      return;
    } else {
      const indices = lower.split(",").map((x) => parseInt(x.trim()) - 1).filter((i) => i >= 0 && i < drafts.length);
      toSend = indices.map((i) => drafts[i]);
      console.log(info(`Selected ${toSend.length} email(s) to send.`));
    }
  }

  // Approve selected in DB
  for (const d of toSend) {
    await prisma.draftEmail.update({ where: { id: d.contactId }, data: { status: "APPROVED" } });
  }
  const rejected = drafts.filter((d) => !toSend.includes(d));
  for (const d of rejected) {
    await prisma.draftEmail.update({ where: { id: d.contactId }, data: { status: "REJECTED" } });
  }

  // ── Stage 5: Send emails ───────────────────────────────────────────────────
  console.log(step(5, dryRun ? "Sending emails (DRY RUN)…" : "Sending emails via Brevo…"));

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "SENDING" } });

  let sentCount = 0;
  let failCount = 0;

  for (const d of toSend) {
    try {
      const result = await sendEmail({
        toEmail: d.email,
        toName: d.contactName,
        subject: d.subject,
        htmlContent: d.htmlBody,
        textContent: d.textBody,
      });
      await prisma.draftEmail.update({
        where: { id: d.contactId },
        data: { status: "SENT", brevoMessageId: result.messageId, sentAt: new Date() },
      });
      console.log(`   ${ok(`Sent to ${d.contactName} <${d.email}>`)}`);
      sentCount++;
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await prisma.draftEmail.update({ where: { id: d.contactId }, data: { status: "FAILED", error: msg } });
      console.log(`   ${err(`Failed for ${d.contactName}: ${msg}`)}`);
      failCount++;
    }
  }

  await prisma.pipelineRun.update({ where: { id: run.id }, data: { status: "DONE" } });

  // ── Summary ────────────────────────────────────────────────────────────────
  header("🎉 Pipeline Complete");
  console.log(`  Domain:      ${B(domain)}`);
  console.log(`  Companies:   ${dbCompanies.length}`);
  console.log(`  Contacts:    ${allContacts.length}`);
  console.log(`  Emails:      ${contactsWithEmails.length} resolved`);
  console.log(`  Drafts:      ${drafts.length} generated`);
  console.log(`  ${c.green}Sent:        ${sentCount}${c.reset}`);
  if (failCount > 0) console.log(`  ${c.red}Failed:      ${failCount}${c.reset}`);
  if (dryRun) console.log(`\n  ${c.yellow}⚠ DRY RUN — no real emails were dispatched${c.reset}`);
  console.log(`\n  Run ID: ${DIM(run.id)}`);
  console.log();

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error("\n" + err("Fatal error: " + (e instanceof Error ? e.message : String(e))));
  process.exit(1);
});
