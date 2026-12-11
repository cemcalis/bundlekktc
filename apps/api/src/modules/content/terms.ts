import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { foldTr } from "@ada/shared";

export interface ContestedTerm {
  term: string;
  category?: string;
  note?: string;
}

let cached: string[] | null = null;
const CANDIDATES = [
  fileURLToPath(new URL("../../../data/policy/contested-terms.json", import.meta.url)),
  resolve(process.cwd(), "data/policy/contested-terms.json"),
  resolve(process.cwd(), "apps/api/data/policy/contested-terms.json"),
];
const DEFAULT_PATH = CANDIDATES.find((p) => existsSync(p)) ?? CANDIDATES[0] ?? "";

/** Folded contested terms from the editor-maintained glossary (draft until reviewed). */
export function loadContestedTerms(path = DEFAULT_PATH): string[] {
  if (path === DEFAULT_PATH && cached) return cached;
  let terms: string[] = [];
  try {
    const j = JSON.parse(readFileSync(path, "utf8")) as { terms?: ContestedTerm[] };
    terms = (j.terms ?? []).map((t) => foldTr(t.term)).filter(Boolean);
  } catch {
    terms = [];
  }
  if (path === DEFAULT_PATH) cached = terms;
  return terms;
}
