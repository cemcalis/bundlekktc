import { ApiError } from "@ada/shared";

/** Retry transient failures only (network / 5xx); never retry 4xx. */
export function shouldRetry(failureCount: number, error: unknown): boolean {
  if (failureCount >= 2) return false;
  if (error instanceof ApiError) return error.status === 0 || error.status >= 500;
  return true;
}
