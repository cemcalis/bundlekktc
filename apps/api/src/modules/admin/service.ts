/** Public service surface of the admin module (ARCHITECTURE section 6). Other modules import from here. */

export { actorOf, checkAdminAuth, requireAdmin } from "./auth";
export { registerJobStatus } from "./ops";
export {
  deleteSetting,
  ELECTION_BANNER_KEY,
  ELECTION_KEY,
  electionBanner,
  electionStatus,
  getSetting,
  installLiveElectionMode,
  isElectionMode,
  logModeration,
  setSetting,
} from "./settings";
export type { TakedownReport } from "./takedown";
export { applyTakedown } from "./takedown";
export type { AdminDeps } from "./types";
