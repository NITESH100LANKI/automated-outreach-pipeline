import { withRetry } from "@/lib/retry";
import { createLogger } from "@/lib/logger";
import type { BrevoSendResult } from "@/types";

const logger = createLogger("brevo");

const BREVO_API_URL = "https://api.brevo.com/v3/smtp/email";
const API_KEY = process.env.BREVO_API_KEY ?? "";
const SENDER_EMAIL = process.env.BREVO_SENDER_EMAIL ?? "outreach@example.com";
const SENDER_NAME = process.env.BREVO_SENDER_NAME ?? "Outreach Pipeline";
const DRY_RUN = process.env.DRY_RUN === "true";

function isValidEmail(email: string): boolean {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email);
}

export async function sendEmail(params: {
  toEmail: string;
  toName: string;
  subject: string;
  htmlContent: string;
  textContent?: string;
}): Promise<BrevoSendResult> {
  const { toEmail, toName, subject, htmlContent, textContent } = params;

  // ── Sender Validation ──────────────────────────────────────────────────────
  if (!isValidEmail(SENDER_EMAIL)) {
    logger.error("Invalid sender email configuration", { SENDER_EMAIL });
    throw new Error(`Invalid sender email address: "${SENDER_EMAIL}". Please configure BREVO_SENDER_EMAIL correctly in your .env`);
  }
  if (!SENDER_NAME.trim()) {
    logger.error("Empty sender name configuration");
    throw new Error("Sender name is empty. Please configure BREVO_SENDER_NAME correctly in your .env");
  }
  if (!isValidEmail(toEmail)) {
    logger.error("Invalid recipient email address", { toEmail });
    throw new Error(`Invalid recipient email address: "${toEmail}".`);
  }


  // ── Dry-run mode ────────────────────────────────────────────────────────────
  if (DRY_RUN) {
    logger.info("[DRY RUN] Would send email", {
      to: `${toName} <${toEmail}>`,
      subject,
    });
    return {
      messageId: `dry-run-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      success: true,
    };
  }

  if (!API_KEY) {
    throw new Error("BREVO_API_KEY is not set. Set DRY_RUN=true for demo mode.");
  }

  logger.info("Sending email via Brevo", {
    to: `${toName} <${toEmail}>`,
    subject,
  });

  return withRetry(
    async () => {
      const payload = {
        sender: { name: SENDER_NAME, email: SENDER_EMAIL },
        to: [{ email: toEmail, name: toName }],
        subject,
        htmlContent,
        ...(textContent ? { textContent } : {}),
        headers: {
          "X-Source": "outreach-pipeline",
        },
      };

      const response = await fetch(BREVO_API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json",
          "api-key": API_KEY,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const text = await response.text();
        if (response.status === 429) {
          throw new Error(`429 Too Many Requests: ${text}`);
        }
        throw new Error(`Brevo API error ${response.status}: ${text}`);
      }

      const json = await response.json() as Record<string, unknown>;
      const messageId =
        (typeof json.messageId === "string" ? json.messageId : null) ??
        (typeof json.message_id === "string" ? json.message_id : null) ??
        `brevo-${Date.now()}`;

      logger.info("Email sent successfully", { messageId, to: toEmail });
      return { messageId, success: true };
    },
    {
      attempts: 4,
      baseDelayMs: 3000,
      maxDelayMs: 60000,
    }
  );
}
