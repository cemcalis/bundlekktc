import { foldTr } from "@ada/shared";
import { isElectionMode as adminIsElectionMode } from "../admin/settings";
import type { Deps } from "./types";

/** Injected election-mode probe; the admin module's `isElectionMode(deps)` has the same shape. */
export type ElectionModeFn = (deps: Deps) => boolean;

/** Default: `ADA_ELECTION_MODE` env OR `settings['election.mode']` (either true), ARCHITECTURE section 8. */
export const defaultIsElectionMode: ElectionModeFn = (deps) => adminIsElectionMode(deps);

/** Folded stems (word-start match). Party names are matched as whole tokens to avoid noise. */
const ELECTION_STEMS = [
  "secim",
  "sandik",
  "oy kullan",
  "oy pusula",
  "adayi",
  "aday ",
  "adaylik",
  "milletvekili",
  "kampanya",
  "miting",
  "ysk",
  "yuksek secim",
  "anket",
  "referandum",
  "erken secim",
  "yerel yonetim secim",
  "parti ",
  "partisi",
  "parti genel",
  "genel baskan",
  "koalisyon",
  "cumhurbaskanligi secim",
  "election",
  "ballot",
  "candidate",
  "campaign",
  "poll ",
  "polls",
  "referendum",
];
const PARTY_TOKENS = ["ubp", "ctp", "dp", "hp", "ydp", "tdp", "bkp", "hpp", "tkp", "chp", "akp", "mhp"];

/** CONTENT-POLICY section 9: political/election items (party, candidate, campaign, vote). High recall. */
export function isElectionPolitical(title: string, excerpt = ""): boolean {
  const text = ` ${foldTr(`${title} ${excerpt}`)} `;
  if (ELECTION_STEMS.some((s) => text.includes(s))) return true;
  const tokens = new Set(text.split(/[^a-z0-9]+/).filter(Boolean));
  return PARTY_TOKENS.some((t) => tokens.has(t));
}
