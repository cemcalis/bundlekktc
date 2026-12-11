import { writeFileSync } from "node:fs";
import type { SourceConfig } from "@ada/shared";
import { loadSourceFiles } from "../registry";
import { DEFAULT_SOURCES_DIR } from "../service";

/**
 * `pnpm sources:doc [out.md]` renders the catalog (apps/api/data/sources/*.json) as the table in docs/SOURCES.md.
 * Offline: it only reads the JSON, including the `[check ...]` line that `sources:check --write` stores per source.
 */
const perDay = (s: SourceConfig) => /~([\d.]+) items\/day/.exec(s.verified.notes)?.[1] ?? "-";
const host = (u: string) => new URL(u).hostname.replace(/^www\./, "");
const cell = (t: string) => t.replace(/\|/g, "/").replace(/\s+/g, " ").trim();
const why = (s: SourceConfig) => {
  const n = s.verified.notes.replace(/\s*\[check [^\]]*\].*$/s, "");
  return cell(n).slice(0, 110);
};

export function renderSourcesTable(sources: SourceConfig[]): string {
  const rows = [...sources].sort(
    (a, b) =>
      a.region.localeCompare(b.region) ||
      Number(b.enabled) - Number(a.enabled) ||
      a.kind.localeCompare(b.kind) ||
      a.id.localeCompare(b.id),
  );
  const out: string[] = [];
  let region = "";
  for (const s of rows) {
    if (s.region !== region) {
      region = s.region;
      out.push(
        "",
        `### ${region.toUpperCase()}`,
        "",
        "| id | name | host | kind | lang | feeds | /day | state | ToS | reuse | AI |",
        "|---|---|---|---|---|---|---|---|---|---|---|",
      );
    }
    const feeds = `${s.feeds.filter((f) => f.enabled).length}x ${[...new Set(s.feeds.map((f) => f.type))].join("+")}`;
    const state = s.enabled ? "enabled" : `off: ${why(s)}`;
    const ai = s.license.aiProcessing === "none" ? "off" : s.license.aiProcessing;
    out.push(
      `| ${s.id} | ${cell(s.name)} | ${host(s.homepage)} | ${s.kind} | ${s.lang} | ${feeds} | ${perDay(s)} | ${state} | ${s.license.tosReviewed ? "scan" : "no"} | ${s.license.reuse} | ${ai} |`,
    );
  }
  return out.join("\n");
}

export function countSources(sources: SourceConfig[]) {
  const by: Record<string, { total: number; enabled: number }> = {};
  for (const s of sources) {
    const r = by[s.region] ?? { total: 0, enabled: 0 };
    by[s.region] = r;
    r.total++;
    if (s.enabled) r.enabled++;
  }
  return by;
}

const isMain = process.argv[1]?.endsWith("sources-doc.ts");
if (isMain) {
  const { sources } = loadSourceFiles(DEFAULT_SOURCES_DIR);
  const md = renderSourcesTable(sources);
  const out = process.argv[2];
  if (out) writeFileSync(out, `${md}\n`);
  else console.log(md);
  console.error(JSON.stringify(countSources(sources)));
}
