import { withRetry } from "@/lib/retry";
import { createLogger } from "@/lib/logger";
import type { ProspeoContact } from "@/types";

const logger = createLogger("prospeo");

const BASE_URL = process.env.PROSPEO_API_URL ?? "https://api.prospeo.io/v1";
const API_KEY = process.env.PROSPEO_API_KEY ?? "";

const isMockMode = !API_KEY || API_KEY.toLowerCase().includes("mock") || API_KEY.toLowerCase().includes("your_") || API_KEY.trim() === "";

const SENIOR_TITLES = [
  "ceo", "chief executive", "cto", "chief technology", "coo", "chief operating",
  "cfo", "chief financial", "cmo", "chief marketing", "founder", "co-founder",
  "cofounder", "president", "vp ", "vice president", "head of", "director of",
  "managing director", "general manager", "partner", "principal",
];

function isSeniorRole(title: string): boolean {
  const lower = title.toLowerCase();
  return SENIOR_TITLES.some((t) => lower.includes(t));
}

function normalizeName(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim();
}

function parseContact(item: Record<string, unknown>, companyDomain: string): ProspeoContact | null {
  const firstName = normalizeName(item.first_name ?? item.firstName ?? "");
  const lastName = normalizeName(item.last_name ?? item.lastName ?? "");
  const fullName = normalizeName(item.full_name ?? item.fullName ?? `${firstName} ${lastName}`);
  const title = normalizeName(item.job_title ?? item.title ?? item.position ?? "");
  const linkedinUrl = typeof item.linkedin_url === "string"
    ? item.linkedin_url
    : typeof item.linkedinUrl === "string"
    ? item.linkedinUrl
    : undefined;

  if (!title || !isSeniorRole(title)) return null;
  if (!firstName && !lastName && !fullName) return null;

  return {
    firstName: firstName || fullName.split(" ")[0] || "",
    lastName: lastName || fullName.split(" ").slice(1).join(" ") || "",
    fullName: fullName || `${firstName} ${lastName}`.trim(),
    title,
    linkedinUrl: linkedinUrl ?? undefined,
    companyName: normalizeName(item.company ?? item.company_name ?? item.companyName ?? ""),
    companyDomain,
  };
}

function deduplicateContacts(contacts: ProspeoContact[]): ProspeoContact[] {
  const seen = new Set<string>();
  return contacts.filter((c) => {
    const key = `${c.fullName.toLowerCase()}::${c.companyDomain}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function findContacts(
  companyDomain: string,
  maxResults = 3
): Promise<ProspeoContact[]> {
  if (isMockMode) {
    logger.warn(`PROSPEO_API_KEY is missing or in mock mode — returning mock data for ${companyDomain}`);
    return getMockContacts(companyDomain).slice(0, maxResults);
  }

  logger.info("Calling Prospeo domain-search API", { companyDomain });

  return withRetry(
    async () => {
      // Prospeo's domain search endpoint
      const response = await fetch(`${BASE_URL}/domain-search`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-KEY": API_KEY,
          Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
          domain: companyDomain,
          limit: 20, // fetch more, then filter by seniority
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Prospeo API error ${response.status}: ${text}`);
      }

      const json = await response.json() as Record<string, unknown>;
      logger.debug("Prospeo raw response", { json });

      const raw: unknown[] =
        (json.data as unknown[]) ??
        (json.contacts as unknown[]) ??
        (json.results as unknown[]) ??
        [];

      const contacts = raw
        .map((item) => parseContact(item as Record<string, unknown>, companyDomain))
        .filter((c): c is ProspeoContact => c !== null);

      const deduped = deduplicateContacts(contacts).slice(0, maxResults);

      logger.info(`Found ${deduped.length} senior contacts for ${companyDomain}`, {
        contacts: deduped.map((c) => `${c.fullName} (${c.title})`),
      });

      return deduped;
    },
    { attempts: 3, baseDelayMs: 2000 }
  );
}

// ─── Mock data ────────────────────────────────────────────────────────────────

function getMockContacts(companyDomain: string): ProspeoContact[] {
  logger.warn(`Using MOCK Prospeo data for ${companyDomain}`);
  return [
    {
      firstName: "Sarah",
      lastName: "Mitchell",
      fullName: "Sarah Mitchell",
      title: "CEO",
      linkedinUrl: `https://linkedin.com/in/sarah-mitchell-${companyDomain.split(".")[0]}`,
      companyName: companyDomain.split(".")[0].charAt(0).toUpperCase() + companyDomain.split(".")[0].slice(1),
      companyDomain,
    },
    {
      firstName: "James",
      lastName: "Chen",
      fullName: "James Chen",
      title: "Head of Growth",
      linkedinUrl: `https://linkedin.com/in/james-chen-${companyDomain.split(".")[0]}`,
      companyName: companyDomain.split(".")[0].charAt(0).toUpperCase() + companyDomain.split(".")[0].slice(1),
      companyDomain,
    },
    {
      firstName: "Priya",
      lastName: "Sharma",
      fullName: "Priya Sharma",
      title: "CTO",
      linkedinUrl: `https://linkedin.com/in/priya-sharma-${companyDomain.split(".")[0]}`,
      companyName: companyDomain.split(".")[0].charAt(0).toUpperCase() + companyDomain.split(".")[0].slice(1),
      companyDomain,
    },
  ];
}
