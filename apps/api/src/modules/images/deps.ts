import type { Logger } from "pino";
import type { Config } from "../../config";
import type { AdaDb } from "../../db";
import type { Clock } from "../../lib/time";

/** Module dependency bag from ARCHITECTURE section 6. */
export interface ModuleDeps {
  db: AdaDb;
  config: Config;
  clock: Clock;
  log: Pick<Logger, "info" | "warn" | "error" | "debug">;
}

const noop = () => undefined;
export const silentLog: ModuleDeps["log"] = { info: noop, warn: noop, error: noop, debug: noop };
