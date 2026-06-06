import { createLogger } from "@/lib/logger";

const logger = createLogger("email-template");

interface TemplateContext {
  firstName: string;
  lastName: string;
  title: string;
  companyName: string;
  companyDomain: string;
  sourceDomain: string;
}

// ─── Deterministic subject line variants ──────────────────────────────────────

const SUBJECT_TEMPLATES = [
  "Quick idea for {companyName}",
  "Thought you'd find this relevant, {firstName}",
  "{firstName} — worth a 15-min call?",
  "Collaboration idea for {companyName}",
  "Following up on {companyName}'s growth",
];

function pickTemplate(arr: string[], seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  return arr[Math.abs(hash) % arr.length];
}

function renderTemplate(template: string, ctx: TemplateContext): string {
  return template
    .replace(/\{firstName\}/g, ctx.firstName)
    .replace(/\{lastName\}/g, ctx.lastName)
    .replace(/\{fullName\}/g, `${ctx.firstName} ${ctx.lastName}`)
    .replace(/\{title\}/g, ctx.title)
    .replace(/\{companyName\}/g, ctx.companyName)
    .replace(/\{companyDomain\}/g, ctx.companyDomain)
    .replace(/\{sourceDomain\}/g, ctx.sourceDomain);
}

// ─── HTML body builder ────────────────────────────────────────────────────────

function buildHtmlBody(ctx: TemplateContext): string {
  const { firstName, title, companyName, sourceDomain } = ctx;
  const senderDomain = process.env.BREVO_SENDER_EMAIL?.split("@")[1] ?? sourceDomain;
  const senderName = process.env.BREVO_SENDER_NAME ?? "The Team";

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    body { font-family: Georgia, serif; color: #1a1a1a; line-height: 1.7; max-width: 560px; margin: 0 auto; padding: 32px 16px; }
    p { margin: 0 0 16px; }
    .footer { margin-top: 32px; border-top: 1px solid #e5e7eb; padding-top: 16px; font-size: 13px; color: #6b7280; }
  </style>
</head>
<body>
  <p>Hi ${firstName},</p>

  <p>
    I came across ${companyName} while researching companies similar to ${sourceDomain} and was genuinely impressed 
    by what you're building — especially given your role as ${title}.
  </p>

  <p>
    We help companies like yours accelerate growth through targeted outreach and pipeline automation.
    Based on what I've seen at ${companyName}, I think there's a real opportunity to explore some 
    ideas together that could make a meaningful impact.
  </p>

  <p>
    Would you be open to a quick 15-minute call this week or next? I'm happy to work around your schedule.
  </p>

  <p>Looking forward to connecting.</p>

  <p>Best,<br/>${senderName}<br/><a href="https://${senderDomain}">${senderDomain}</a></p>

  <div class="footer">
    You're receiving this because we identified ${companyName} as a potential fit for our services.
    If this isn't relevant, feel free to disregard.
  </div>
</body>
</html>`;
}

// ─── Plain-text version ───────────────────────────────────────────────────────

function buildPlainText(ctx: TemplateContext): string {
  const { firstName, title, companyName, sourceDomain } = ctx;
  const senderName = process.env.BREVO_SENDER_NAME ?? "The Team";

  return `Hi ${firstName},

I came across ${companyName} while researching companies similar to ${sourceDomain} and was genuinely impressed by what you're building — especially given your role as ${title}.

We help companies like yours accelerate growth through targeted outreach and pipeline automation. Based on what I've seen at ${companyName}, I think there's a real opportunity to explore some ideas together.

Would you be open to a quick 15-minute call this week or next?

Best,
${senderName}`;
}

// ─── Main export ──────────────────────────────────────────────────────────────

export interface GeneratedEmail {
  subject: string;
  htmlBody: string;
  textBody: string;
}

export async function generateEmail(
  contact: {
    firstName: string;
    lastName: string;
    title: string;
    companyName: string;
    companyDomain: string;
  },
  sourceDomain: string
): Promise<GeneratedEmail> {
  const ctx: TemplateContext = {
    firstName: contact.firstName,
    lastName: contact.lastName,
    title: contact.title,
    companyName: contact.companyName || contact.companyDomain,
    companyDomain: contact.companyDomain,
    sourceDomain,
  };

  const seed = `${contact.firstName}${contact.companyDomain}`;
  const subjectTemplate = pickTemplate(SUBJECT_TEMPLATES, seed);
  const subject = renderTemplate(subjectTemplate, ctx);
  const htmlBody = buildHtmlBody(ctx);
  const textBody = buildPlainText(ctx);

  logger.info("Generated email from template", {
    recipient: `${contact.firstName} ${contact.lastName}`,
    company: contact.companyDomain,
    subject,
  });

  // Optional: enhance with Gemini if key is set and is not the mock key
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const isMissing = !apiKey || apiKey === "mock-gemini-key";
  if (!isMissing) {
    try {
      return await enhanceWithGemini(ctx, subject, textBody, htmlBody);
    } catch (err) {
      logger.warn("Gemini enhancement failed — using deterministic template", {
        error: err instanceof Error ? err.message : String(err),
      });
    }
  } else {
    logger.info("GOOGLE_GENERATIVE_AI_API_KEY is missing or mock key — falling back to mock email generation");
  }

  return { subject, htmlBody, textBody };
}

// ─── Optional AI enhancement ──────────────────────────────────────────────────

function cleanJsonResponse(text: string): string {
  let cleaned = text.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.slice(7);
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.slice(3);
  }
  if (cleaned.endsWith("```")) {
    cleaned = cleaned.slice(0, -3);
  }
  return cleaned.trim();
}

async function enhanceWithGemini(
  ctx: TemplateContext,
  fallbackSubject: string,
  fallbackText: string,
  fallbackHtml: string
): Promise<GeneratedEmail> {
  const { GoogleGenerativeAI } = await import("@google/generative-ai");
  const apiKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || "";
  const genAI = new GoogleGenerativeAI(apiKey);

  const prompt = `You are an expert cold-email copywriter. Write a concise, personalized cold-email for the following contact. Keep it under 150 words. Sound human, not robotic.

Contact: ${ctx.firstName} ${ctx.lastName}
Title: ${ctx.title}
Company: ${ctx.companyName} (${ctx.companyDomain})
We found them as a lookalike of: ${ctx.sourceDomain}

Return JSON only, with keys: subject (string), body (string, plain text, no HTML).`;

  const model = genAI.getGenerativeModel({
    model: "gemini-1.5-flash",
    generationConfig: {
      responseMimeType: "application/json",
    },
  });

  const result = await model.generateContent(prompt);
  const responseText = result.response.text();
  const cleanedText = cleanJsonResponse(responseText);

  const raw = JSON.parse(cleanedText || "{}") as {
    subject?: string;
    body?: string;
  };

  const subject = raw.subject ?? fallbackSubject;
  const textBody = raw.body ?? fallbackText;
  const htmlBody = `<html><body style="font-family:Georgia,serif;color:#1a1a1a;max-width:560px;margin:0 auto;padding:32px 16px;line-height:1.7">${textBody.replace(/\n\n/g, "</p><p>").replace(/\n/g, "<br/>")}</body></html>`;

  return { subject, htmlBody, textBody };
}
