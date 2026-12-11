import type { SourceConfig } from "@ada/shared";
import type { Config } from "../../config";
import type { AdaDb } from "../../db";
import { getSetting } from "../admin/settings";
import { DEFAULT_ON_KEY, OPT_OUT_KEY } from "./select";

/**
 * OWNER DEFAULT (2026-12-06, docs/DEVIATIONS.md): the owner wants AI summaries ON by default. Catalog sources keep
 * their stored flags (`snippet+link` / `aiProcessing: none`); this overlay is applied when items are loaded for the
 * AI pipeline, so it can be switched off in one place (settings `ai.defaultOn`, env ADA_AI_DEFAULT_ON) without
 * touching any source row. It never applies to link-only / forbidden sources, to any publisher reservation (TDM,
 * Content-Signal ai-input/ai-train=no, noSnippet, bot challenge), to taken-down sources, or to sources the editor
 * opted out one by one (settings `ai.sourceOptOut`).
 */
export interface OwnerDefaults {
  on: boolean;
  optOut: Set<string>;
}

export function ownerDefaults(deps: { db: AdaDb; config: Pick<Config, "ADA_AI_DEFAULT_ON"> }): OwnerDefaults {
  const on = getSetting<boolean>(deps, DEFAULT_ON_KEY, deps.config.ADA_AI_DEFAULT_ON);
  const optOut = new Set(getSetting<string[]>(deps, OPT_OUT_KEY, []));
  return { on: on === true, optOut };
}

export type DefaultSkip =
  | "default-off"
  | "opted-out"
  | "link-only"
  | "reservation"
  | "no-snippet"
  | "bot-challenged"
  | "taken-down"
  | "not-default-eligible";

/** Why the owner default does NOT turn AI on for this source; null when it applies (or AI is already explicitly on). */
export function ownerDefaultSkip(
  cfg: Pick<SourceConfig, "license">,
  src: { id: string; status: string },
  d: OwnerDefaults,
): DefaultSkip | null {
  const l = cfg.license;
  if (!d.on) return "default-off";
  if (d.optOut.has(src.id)) return "opted-out";
  if (src.status === "taken_down") return "taken-down";
  if (l.reuse === "link-only" || l.reuse === "forbidden") return "link-only";
  if (l.tdmReservation || l.contentSignal.aiInput === false || l.contentSignal.aiTrain === false)
    return "reservation";
  if (l.noSnippet) return "no-snippet";
  if (l.botChallenged) return "bot-challenged";
  if (l.reuse !== "snippet+link" || l.aiProcessing !== "none") return "not-default-eligible";
  return null;
}

/** The license the pipeline should use: the stored one, upgraded to snippet+ai+link/excerpt when the default applies. */
export function withOwnerDefault<L extends SourceConfig["license"]>(
  license: L,
  src: { id: string; status: string },
  d: OwnerDefaults,
): L {
  const skip = ownerDefaultSkip({ license }, src, d);
  if (skip !== null) return license;
  return { ...license, reuse: "snippet+ai+link", aiProcessing: "excerpt" };
}
