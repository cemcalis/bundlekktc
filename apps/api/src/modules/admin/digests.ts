import { nowIso } from "../../db/util";
import { errors } from "../../lib/errors";
import { buildDigest, type Edition } from "../ai/digest";
import type { AiDeps } from "../ai/types";
import { isElectionMode, logModeration } from "./settings";
import type { AdminDeps } from "./types";

interface Row {
  id: string;
  date: string;
  edition: string;
  state: string;
  title: string;
  script: string;
  items: string;
  whatsapp_text: string;
  published_at: string | null;
  updated_at: string;
}
export interface DigestItem {
  storyShortId: string;
  headline: string;
  line: string;
}
const toDto = (r: Row) => ({
  id: r.id,
  date: r.date,
  edition: r.edition as Edition,
  state: r.state,
  title: r.title,
  script: r.script,
  items: JSON.parse(r.items) as DigestItem[],
  whatsappText: r.whatsapp_text,
  publishedAt: r.published_at,
  updatedAt: r.updated_at,
});

const row = (deps: AdminDeps, id: string): Row => {
  const r = deps.db.sqlite.prepare("SELECT * FROM digests WHERE id = ?").get(id) as Row | undefined;
  if (!r) throw errors.notFound("digest not found");
  return r;
};

export function listDigests(deps: AdminDeps, limit: number) {
  const rows = deps.db.sqlite
    .prepare("SELECT * FROM digests ORDER BY date DESC, edition DESC LIMIT ?")
    .all(limit) as Row[];
  return { items: rows.map(toDto) };
}

export const getDigestById = (deps: AdminDeps, id: string) => toDto(row(deps, id));

export function editDigest(
  deps: AdminDeps,
  id: string,
  patch: {
    title?: string | undefined;
    script?: string | undefined;
    items?: DigestItem[] | undefined;
    whatsappText?: string | undefined;
  },
  actor: string,
) {
  const cur = toDto(row(deps, id));
  if (patch.items) {
    const sqlite = deps.db.sqlite;
    for (const it of patch.items) {
      const s = sqlite
        .prepare("SELECT state, election_political FROM stories WHERE short_id = ?")
        .get(it.storyShortId) as { state: string; election_political: number } | undefined;
      if (s?.state !== "visible") throw errors.validation(`story ${it.storyShortId} is not visible`);
      if (isElectionMode(deps) && s.election_political)
        throw errors.blocked(`story ${it.storyShortId} is election-political (election mode)`);
    }
  }
  const next = { ...cur, ...Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) };
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare(
        "UPDATE digests SET title = ?, script = ?, items = ?, whatsapp_text = ?, updated_at = ? WHERE id = ?",
      )
      .run(
        next.title,
        next.script,
        JSON.stringify(next.items),
        next.whatsappText,
        nowIso(deps.clock.now()),
        id,
      );
    logModeration(deps, {
      actor,
      action: "digest.edit",
      subjectKind: "digest",
      subjectId: id,
      detail: { fields: Object.keys(patch), wasPublished: cur.state === "published" },
    });
  })();
  return getDigestById(deps, id);
}

export function approveDigest(deps: AdminDeps, id: string, actor: string) {
  const cur = toDto(row(deps, id));
  if (cur.state === "published") throw errors.conflict("digest already published");
  if (cur.items.length === 0) throw errors.validation("digest has no items");
  const ts = nowIso(deps.clock.now());
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite
      .prepare("UPDATE digests SET state = 'published', published_at = ?, updated_at = ? WHERE id = ?")
      .run(ts, ts, id);
    logModeration(deps, { actor, action: "digest.approve", subjectKind: "digest", subjectId: id });
  })();
  return getDigestById(deps, id);
}

export function withdrawDigest(deps: AdminDeps, id: string, reason: string, actor: string) {
  const cur = toDto(row(deps, id));
  if (cur.state === "withdrawn") throw errors.conflict("digest already withdrawn");
  const ts = nowIso(deps.clock.now());
  deps.db.sqlite.transaction(() => {
    deps.db.sqlite.prepare("UPDATE digests SET state = 'withdrawn', updated_at = ? WHERE id = ?").run(ts, id);
    logModeration(deps, { actor, action: "digest.withdraw", subjectKind: "digest", subjectId: id, reason });
  })();
  return getDigestById(deps, id);
}

export async function buildDigestNow(
  deps: AdminDeps,
  date: string,
  edition: Edition,
  actor: string,
  ai: Partial<AiDeps> = {},
) {
  const d = await buildDigest(
    { ...deps, log: deps.log as never, isElectionMode, ...ai } as AiDeps,
    date,
    edition,
    { force: false },
  );
  logModeration(deps, {
    actor,
    action: "digest.build",
    subjectKind: "digest",
    subjectId: d.id,
    detail: { date, edition },
  });
  return getDigestById(deps, d.id);
}
