import { createLogger } from "@/lib/logger";

const logger = createLogger("retry");

export interface RetryOptions {
  attempts?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  shouldRetry?: (error: unknown) => boolean;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRateLimitError(error: unknown): boolean {
  if (error instanceof Error) {
    return (
      error.message.includes("429") ||
      error.message.toLowerCase().includes("rate limit") ||
      error.message.toLowerCase().includes("too many requests")
    );
  }
  return false;
}

export async function withRetry<T>(
  fn: () => Promise<T>,
  options: RetryOptions = {}
): Promise<T> {
  const {
    attempts = 3,
    baseDelayMs = 1000,
    maxDelayMs = 30000,
    shouldRetry = () => true,
  } = options;

  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;

      const isLast = attempt === attempts;
      const canRetry = shouldRetry(error);

      if (isLast || !canRetry) {
        throw error;
      }

      // Exponential backoff with jitter; double delay on rate-limit errors
      const baseDelay = isRateLimitError(error) ? baseDelayMs * 4 : baseDelayMs;
      const delay = Math.min(baseDelay * Math.pow(2, attempt - 1), maxDelayMs);
      const jitter = Math.random() * 500;
      const totalDelay = Math.round(delay + jitter);

      logger.warn(`Attempt ${attempt}/${attempts} failed. Retrying in ${totalDelay}ms…`, {
        error: error instanceof Error ? error.message : String(error),
      });

      await sleep(totalDelay);
    }
  }

  throw lastError;
}
