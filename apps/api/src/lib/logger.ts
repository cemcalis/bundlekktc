import { randomUUID } from "node:crypto";
import pino, { type Logger, type LoggerOptions } from "pino";

export function loggerOptions(opts: { level?: string; pretty?: boolean; name?: string } = {}): LoggerOptions {
  const o: LoggerOptions = {
    level: opts.level ?? process.env.LOG_LEVEL ?? "info",
    name: opts.name ?? "ada-api",
    redact: {
      paths: ["req.headers.authorization", "req.headers.cookie", "*.token", "*.password"],
      censor: "[redacted]",
    },
  };
  if (opts.pretty) o.transport = { target: "pino-pretty" };
  return o;
}
export function createLogger(opts: Parameters<typeof loggerOptions>[0] = {}): Logger {
  return pino(loggerOptions(opts));
}
/** Request id: honors a sane incoming x-request-id, else generates one. For Fastify `genReqId`. */
export function genRequestId(req: { headers: Record<string, string | string[] | undefined> }): string {
  const h = req.headers["x-request-id"];
  const v = Array.isArray(h) ? h[0] : h;
  return v && /^[\w.-]{6,64}$/.test(v) ? v : randomUUID();
}
export const requestIdHeader = "x-request-id";
