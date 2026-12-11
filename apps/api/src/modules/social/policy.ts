import { defaultIsElectionMode } from "../content/election";
import { canAutopost } from "../content/policy";
import type { LoadedStory, SocialDeps } from "./types";

export interface Verdict {
  ok: boolean;
  reasons: string[];
}

export const isDryRun = (deps: Pick<SocialDeps, "config">): boolean => deps.config.ADA_DRY_RUN_SOCIAL;
export const electionMode = (deps: SocialDeps): boolean => defaultIsElectionMode(deps);

/** CONTENT-POLICY section 10 gate for social/push, plus the election-mode "no politics" rule. */
export function autopostCheck(deps: SocialDeps, s: LoadedStory): Verdict {
  const election = electionMode(deps);
  const base = canAutopost({
    story: {
      state: s.row.state as "visible",
      sensitiveClass: s.row.sensitive_class as never,
      electionPolitical: !!s.row.election_political,
      aiBlocked: !!s.row.ai_blocked,
      lastPublishedAt: s.row.last_published_at,
    },
    sources: s.sources,
    electionMode: election,
    now: new Date(deps.clock.now()),
  });
  const reasons = [...base.reasons];
  if (election && s.category === "siyaset") reasons.push("election-mode:politics");
  return { ok: reasons.length === 0, reasons: [...new Set(reasons)] };
}
