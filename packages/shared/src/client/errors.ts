import type { ErrorCode } from "../contract/common";

export type ClientErrorCode = ErrorCode | "network_error" | "invalid_response" | "no_device_token";

/** Thrown for any non-2xx response, network failure or schema mismatch. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ClientErrorCode;
  readonly details?: unknown;
  readonly requestId?: string;
  constructor(init: {
    status: number;
    code: ClientErrorCode;
    message: string;
    details?: unknown;
    requestId?: string;
  }) {
    super(init.message);
    this.name = "ApiError";
    this.status = init.status;
    this.code = init.code;
    this.details = init.details;
    this.requestId = init.requestId;
  }
}
