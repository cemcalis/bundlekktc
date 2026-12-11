import type { FastifyError, FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

export type ErrorCode =
  | "bad_request"
  | "validation_failed"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "gone"
  | "payload_too_large"
  | "unsupported_media_type"
  | "rate_limited"
  | "upstream_error"
  | "unavailable"
  | "blocked_by_policy"
  | "internal";

const STATUS: Record<ErrorCode, number> = {
  bad_request: 400,
  validation_failed: 422,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  gone: 410,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  upstream_error: 502,
  unavailable: 503,
  blocked_by_policy: 451,
  internal: 500,
};

export class AppError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details?: unknown;
  constructor(
    code: ErrorCode,
    message?: string,
    details?: unknown,
    options?: { cause?: unknown; status?: number },
  ) {
    super(message ?? code, options?.cause ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = options?.status ?? STATUS[code];
    this.details = details;
  }
}

const mk = (code: ErrorCode) => (message?: string, details?: unknown) => new AppError(code, message, details);
export const errors = {
  badRequest: mk("bad_request"),
  validation: mk("validation_failed"),
  unauthorized: mk("unauthorized"),
  forbidden: mk("forbidden"),
  notFound: mk("not_found"),
  conflict: mk("conflict"),
  gone: mk("gone"),
  tooLarge: mk("payload_too_large"),
  unsupportedMedia: mk("unsupported_media_type"),
  rateLimited: (message?: string, retryAfterSec?: number) =>
    new AppError("rate_limited", message, retryAfterSec === undefined ? undefined : { retryAfterSec }),
  upstream: mk("upstream_error"),
  unavailable: mk("unavailable"),
  blocked: mk("blocked_by_policy"),
  internal: mk("internal"),
};

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

export function toErrorBody(err: unknown, requestId?: string): { status: number; body: ErrorBody } {
  if (err instanceof AppError) {
    return {
      status: err.status,
      body: {
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      },
    };
  }
  const e = err as FastifyError & { validation?: unknown; statusCode?: number; issues?: unknown };
  if (e && (e.validation || e.code === "FST_ERR_VALIDATION" || Array.isArray(e.issues))) {
    return {
      status: 422,
      body: {
        error: { code: "validation_failed", message: "Geçersiz istek", details: e.validation ?? e.issues },
      },
    };
  }
  const sc = e?.statusCode;
  if (typeof sc === "number" && sc >= 400 && sc < 500) {
    const code: ErrorCode =
      sc === 404
        ? "not_found"
        : sc === 429
          ? "rate_limited"
          : sc === 413
            ? "payload_too_large"
            : sc === 401
              ? "unauthorized"
              : sc === 403
                ? "forbidden"
                : "bad_request";
    return {
      status: sc,
      body: { error: { code, message: e.message || code, ...(requestId ? { details: { requestId } } : {}) } },
    };
  }
  return {
    status: 500,
    body: {
      error: {
        code: "internal",
        message: "Beklenmeyen hata",
        ...(requestId ? { details: { requestId } } : {}),
      },
    },
  };
}

/** Install error + 404 handlers producing { error: { code, message, details } }. */
export function installErrorHandler(app: FastifyInstance): void {
  app.setErrorHandler((err: unknown, req: FastifyRequest, reply: FastifyReply) => {
    const { status, body } = toErrorBody(err, req.id);
    if (status >= 500) req.log.error({ err }, "request failed");
    if (status === 429 && err instanceof AppError) {
      const ra = (err.details as { retryAfterSec?: number } | undefined)?.retryAfterSec;
      if (ra) void reply.header("retry-after", String(ra));
    }
    return reply.status(status).send(body);
  });
  app.setNotFoundHandler((_req, reply) =>
    reply.status(404).send({ error: { code: "not_found", message: "Bulunamadı" } } satisfies ErrorBody),
  );
}
