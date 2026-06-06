import { withRetry } from "@/lib/retry";
import { createLogger } from "@/lib/logger";
import { oceanResponseSchema } from "@/lib/validation";
import type { OceanCompany } from "@/types";

const logger = createLogger("ocean");

const BASE_URL = process.env.OCEAN_API_URL ?? "https://api.ocean.io/v1";
const API_KEY = process.env.OCEAN_API_KEY ?? "";

const isMockMode = !API_KEY || API_KEY.toLowerCase().includes("mock") || API_KEY.toLowerCase().includes("your_") || API_KEY.startsWith("арi_") || API_KEY.trim() === "";

function normalizeDomain(domain: string): string {
  return domain.toLowerCase().replace(/^www\./, "").trim();
}

function deduplicateCompanies(companies: OceanCompany[]): OceanCompany[] {
  const seen = new Set<string>();
  return companies.filter((c) => {
    const key = normalizeDomain(c.domain);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export async function findLookalikes(
  sourceDomain: string,
  maxResults = 5
): Promise<OceanCompany[]> {
  if (isMockMode) {
    logger.warn("OCEAN_API_KEY is missing or in mock mode — returning mock data");
    return getMockCompanies(sourceDomain);
  }

  logger.info("Calling Ocean.io lookalike API", { sourceDomain, maxResults });

  return withRetry(
    async () => {
      const response = await fetch(`${BASE_URL}/lookalikes`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${API_KEY}`,
          "X-API-Key": API_KEY,
        },
        body: JSON.stringify({
          domain: sourceDomain,
          limit: maxResults,
          filters: {
            exclude_domains: [sourceDomain],
          },
        }),
      });

      if (!response.ok) {
        const text = await response.text();
        throw new Error(`Ocean.io API error ${response.status}: ${text}`);
      }

      const json = await response.json();
      logger.debug("Ocean.io raw response", { json });

      const parsed = oceanResponseSchema.safeParse(json);
      if (!parsed.success) {
        logger.warn("Ocean.io response schema mismatch — using raw array", {
          error: parsed.error.message,
        });
      }

      // Accept any of data / companies / results keys
      const raw: unknown[] =
        (json as Record<string, unknown[]>).data ??
        (json as Record<string, unknown[]>).companies ??
        (json as Record<string, unknown[]>).results ??
        [];

      const companies: OceanCompany[] = raw
        .map((item: unknown) => {
          const i = item as Record<string, unknown>;
          return {
            name: String(i.name ?? i.company_name ?? "Unknown"),
            domain: normalizeDomain(String(i.domain ?? i.website ?? "")),
            similarityScore:
              typeof i.similarity_score === "number"
                ? i.similarity_score
                : typeof i.similarityScore === "number"
                ? i.similarityScore
                : undefined,
            industry: String(i.industry ?? ""),
            employeeCount: String(i.employee_count ?? i.employeeCount ?? ""),
            location: String(i.location ?? ""),
            description: String(i.description ?? ""),
          } satisfies OceanCompany;
        })
        .filter((c) => c.domain.includes("."));

      const deduped = deduplicateCompanies(companies).slice(0, maxResults);
      logger.info(`Found ${deduped.length} lookalike companies`, {
        companies: deduped.map((c) => c.domain),
      });
      return deduped;
    },
    { attempts: 3, baseDelayMs: 2000 }
  );
}

// ─── Mock data (used when API key is absent) ──────────────────────────────────

function getMockCompanies(sourceDomain: string): OceanCompany[] {
  logger.warn(`Using MOCK Ocean.io data for ${sourceDomain}`);
  const mocks: Record<string, OceanCompany[]> = {
    "stripe.com": [
      { name: "Braintree", domain: "braintreepayments.com", similarityScore: 0.95, industry: "Fintech", employeeCount: "100-500", location: "San Francisco, CA", description: "Braintree provides global commerce tools." },
      { name: "Adyen", domain: "adyen.com", similarityScore: 0.91, industry: "Fintech", employeeCount: "1000-5000", location: "Amsterdam, Netherlands", description: "Adyen is a Dutch payment company." },
      { name: "Square", domain: "squareup.com", similarityScore: 0.88, industry: "Fintech", employeeCount: "5000+", location: "San Francisco, CA", description: "Square helps merchants accept mobile payments." },
      { name: "Paddle", domain: "paddle.com", similarityScore: 0.84, industry: "Fintech", employeeCount: "100-500", location: "London, UK", description: "Paddle helps SaaS companies sell their software globally." },
    ],
    "default": [
      { name: "Acme Corp", domain: "acmecorp.com", similarityScore: 0.85, industry: "Technology", employeeCount: "10-50", location: "Austin, TX", description: "Acme Corp is a provider of custom corporate solutions." },
      { name: "Beta Inc", domain: "betainc.io", similarityScore: 0.78, industry: "Technology", employeeCount: "50-100", location: "New York, NY", description: "Beta Inc specializes in AI analytics systems." },
      { name: "Gamma Ltd", domain: "gammaltd.co", similarityScore: 0.72, industry: "Technology", employeeCount: "100-250", location: "Chicago, IL", description: "Gamma Ltd offers growth consulting services." },
      { name: "Delta Solutions", domain: "deltasol.com", similarityScore: 0.68, industry: "Technology", employeeCount: "10-50", location: "Seattle, WA", description: "Delta Solutions builds optimized cloud infrastructures." },
    ],
  };
  return mocks[sourceDomain] ?? mocks["default"];
}
