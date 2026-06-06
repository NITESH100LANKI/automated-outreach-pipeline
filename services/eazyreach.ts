import { withRetry } from "@/lib/retry";
import { createLogger } from "@/lib/logger";
import type { EazyReachResult } from "@/types";

const logger = createLogger("eazyreach");

const BASE_URL = process.env.EAZYREACH_API_URL ?? "https://api.eazyreach.com/v1";
const API_KEY = process.env.EAZYREACH_API_KEY ?? "";

const isMockMode = !API_KEY || API_KEY.toLowerCase().includes("mock") || API_KEY.toLowerCase().includes("your_") || API_KEY.trim() === "";

function normalizeStatus(raw: string | null | undefined): EazyReachResult["verificationStatus"] {
  if (!raw) return "UNKNOWN";
  const lower = raw.toLowerCase();
  if (lower.includes("valid") && !lower.includes("invalid")) return "VALID";
  if (lower.includes("invalid")) return "INVALID";
  if (lower.includes("catch")) return "CATCH_ALL";
  return "UNKNOWN";
}

export async function resolveEmail(params: {
  linkedinUrl?: string;
  firstName: string;
  lastName: string;
  companyDomain: string;
}): Promise<EazyReachResult> {
  const { linkedinUrl, firstName, lastName, companyDomain } = params;

  if (isMockMode) {
    logger.warn(`EAZYREACH_API_KEY is missing or in mock mode — returning mock data for ${firstName} ${lastName}`);
    return getMockEmail(firstName, lastName, companyDomain);
  }

  logger.info("Calling EazyReach email resolution", {
    firstName,
    lastName,
    companyDomain,
    hasLinkedin: !!linkedinUrl,
  });

  return withRetry(
    async () => {
      // EazyReach supports LinkedIn URL lookup or name+domain
      const body = linkedinUrl
        ? { linkedin_url: linkedinUrl, domain: companyDomain }
        : { first_name: firstName, last_name: lastName, domain: companyDomain };

      const response = await fetch(`${BASE_URL}/email-finder`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
          "X-API-Key": API_KEY,
        },
        body: JSON.stringify(body),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`EazyReach API error ${response.status}: ${text}`);
      }

      const json = await response.json() as Record<string, unknown>;
      logger.debug("EazyReach raw response", { json });

      // Normalise across possible response shapes
      const nested = json.data as Record<string, unknown> | undefined;
      const email =
        (typeof json.email === "string" ? json.email : null) ??
        (typeof nested?.email === "string" ? nested.email : null);

      const rawStatus =
        (typeof json.verification_status === "string" ? json.verification_status : null) ??
        (typeof json.verificationStatus === "string" ? json.verificationStatus : null) ??
        (typeof json.status === "string" ? json.status : null) ??
        (typeof nested?.verification_status === "string" ? nested.verification_status : null);

      const confidence =
        typeof json.confidence === "number" ? json.confidence :
        typeof nested?.confidence === "number" ? nested.confidence : undefined;

      const verificationStatus = normalizeStatus(rawStatus);
      const resolvedEmail = email && verificationStatus !== "INVALID" ? email : null;

      logger.info(`Resolved email for ${firstName} ${lastName}`, {
        email: resolvedEmail,
        verificationStatus,
      });

      return { email: resolvedEmail, verificationStatus, confidence };
    },
    { attempts: 3, baseDelayMs: 1500 }
  );
}

// ─── Mock data ────────────────────────────────────────────────────────────────

function getMockEmail(firstName: string, lastName: string, domain: string): EazyReachResult {
  logger.warn(`Using MOCK EazyReach data for ${firstName} ${lastName}@${domain}`);
  // Generate a plausible email using common patterns
  const patterns = [
    `${firstName.toLowerCase()}.${lastName.toLowerCase()}@${domain}`,
    `${firstName.toLowerCase()[0]}${lastName.toLowerCase()}@${domain}`,
    `${firstName.toLowerCase()}@${domain}`,
  ];
  return {
    email: patterns[0],
    verificationStatus: "VALID",
    confidence: 0.92,
  };
}
