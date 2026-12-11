import type { Config } from "../../config";
import type { AdaDb } from "../../db";
import type { Clock } from "../../lib/time";

export type LogFn = (obj: unknown, msg?: string) => void;
export interface Logger {
  info: LogFn;
  warn: LogFn;
  error: LogFn;
}
export const noopLogger: Logger = { info: () => {}, warn: () => {}, error: () => {} };

/** ARCHITECTURE section 6: `deps = { db, config, clock, log }`. */
export interface Deps {
  db: AdaDb;
  config: Config;
  clock: Clock;
  log: Logger;
}
